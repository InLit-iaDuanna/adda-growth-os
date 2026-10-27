import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { startTestApp, TestClient } from '../packages/testing/src/http';
import { processSimulatorOnce } from '../packages/adapters/src/simulator-worker';
import { rulesPlan, validateSimPlan } from '../packages/domain/src/simulator';
import { processAgentTurnsOnce } from '../packages/adapters/src/agent-turn';
import { randomUUID } from 'node:crypto';

const post = (c: TestClient, path: string, body: unknown = {}) => c.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const store = 'sto_demo_01';

async function fixture(priced = true) {
  const app = await startTestApp({ seedDemo: true }), owner = new TestClient(app.baseUrl);
  await owner.login('owner@demo.adda.local');
  let products: string[] = [];
  if (priced) {
    for (const [name, price] of [['Synthetic Milk Tea', '180.00'], ['Synthetic Lemon Tea', '160.00']]) assert.equal((await post(owner, '/api/assistant/products', { store_id: store, name, price })).response.status, 201);
    products = app.repository.snapshot().products.filter(p => p.storeId === store).map(p => p.id);
  }
  const push = (token: string, path: string, body: unknown) => fetch(app.baseUrl + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, body: await r.json() as any }));
  return { app, owner, products, push, close: async () => { await app.close(); await fs.rm(app.dataDir, { recursive: true, force: true }); } };
}

test('POS push: a token-scoped register pushes orders with items; replays dedupe; bad input and revoked tokens are refused', async () => {
  const f = await fixture(); try {
    const created = await post(f.owner, '/api/pos/connections', { store_id: store, name: 'Front counter' });
    assert.equal(created.response.status, 201, JSON.stringify(created.body));
    const token = created.body.token as string;
    assert.match(token, /^adda_pos_/);
    assert.ok(!JSON.stringify(f.app.repository.snapshot().posConnections).includes(token), 'only the token hash is stored');
    const list = (await f.owner.request('/api/pos/connections?store_id=' + store)).body;
    assert.equal(list.connections[0].tokenHash, undefined, 'the hash is never returned');

    const paidAt = new Date(Date.now() - 60_000).toISOString();
    const order = { external_order_id: 'FC-0001', paid_at: paidAt, amount_minor: 52000, items: [{ product_id: f.products[0], qty: 2, unit_minor: 18000 }, { product_id: f.products[1], qty: 1, unit_minor: 16000 }] };
    const first = await f.push(token, '/api/pos/v1/orders', { orders: [order], complete_through: new Date().toISOString() });
    assert.equal(first.status, 200, JSON.stringify(first.body)); assert.equal(first.body.accepted, 1);
    const replay = await f.push(token, '/api/pos/v1/orders', { orders: [order] });
    assert.equal(replay.body.duplicates, 1, 'the same order twice is stored once');
    const bad = await f.push(token, '/api/pos/v1/orders', { orders: [{ ...order, external_order_id: 'FC-0002', amount_minor: 1 }, { ...order, external_order_id: 'FC-0003', currency: 'USD' }, { ...order, external_order_id: 'FC-0004', items: [{ product_id: 'prod_other_store', qty: 1, unit_minor: 52000 }] }] });
    assert.equal(bad.status, 400);
    assert.deepEqual(bad.body.errors.map((e: any) => e.error_code), ['pos_items_total_mismatch', 'pos_currency_mismatch', 'pos_item_product_unknown']);
    assert.equal((await f.push('adda_pos_not-a-real-token', '/api/pos/v1/orders', { orders: [order] })).status, 401);
    // A correction (paid → void) retires the paid revision everywhere, not only in the metric engine.
    const voidPush = await f.push(token, '/api/pos/v1/orders', { orders: [{ ...order, external_order_id: 'FC-0009', status: 'paid', items: undefined }] });
    assert.equal(voidPush.body.accepted, 1);
    await f.push(token, '/api/pos/v1/orders', { orders: [{ ...order, external_order_id: 'FC-0009', status: 'void', items: undefined }] });
    const revisions = f.app.repository.snapshot().orders.filter(o => o.externalOrderId === 'FC-0009');
    assert.deepEqual(revisions.map(o => [o.status, o.active]), [['paid', false], ['void', true]]);
    assert.equal((await f.push(token, '/api/pos/v1/refunds', { refunds: [{ external_adjustment_id: 'R1', external_order_id: 'FC-0001', occurred_at: new Date().toISOString(), amount_minor: 99999 }] })).status, 400, 'a refund larger than the order is refused');

    const dash = (await f.owner.request('/api/dashboard?store_id=' + store)).body;
    assert.equal(dash.today.orders, 1, 'the voided order does not count'); assert.equal(dash.today.revenueMinor, 52000);
    assert.equal(dash.products[0].qty, 2); assert.ok(dash.productsHaveItems);
    assert.equal(dash.quality, 'verified', 'a live register that vouched for completeness moments ago is complete up to now');
    assert.equal(dash.feed[0].externalOrderId, 'FC-0001');

    const manager = new TestClient(f.app.baseUrl); await manager.login('manager@demo.adda.local');
    assert.equal((await post(manager, '/api/pos/connections', { store_id: store, name: 'x' })).response.status, 403, 'only the owner manages register connections');
    assert.equal((await post(f.owner, `/api/pos/connections/${created.body.connection.id}/revoke`, {})).response.status, 200);
    assert.equal((await f.push(token, '/api/pos/v1/orders', { orders: [{ ...order, external_order_id: 'FC-0005' }] })).status, 401, 'a revoked token stops working');
  } finally { await f.close(); }
});

test('dashboard: with no orders every figure is missing, not zero', async () => {
  const f = await fixture(false); try {
    const dash = (await f.owner.request('/api/dashboard?store_id=' + store)).body;
    assert.equal(dash.hasOrders, false); assert.equal(dash.today.revenueMinor, null); assert.equal(dash.today.orders, null);
    assert.equal(dash.quality, 'missing');
  } finally { await f.close(); }
});

test('simulator: plans from the real menu, back-fills history, streams synthetic orders through POS ingestion; demo stores only', async () => {
  const f = await fixture(); try {
    const plan = rulesPlan([{ id: 'p1', name: 'Tea', priceMinor: 100 }], 'exam_week');
    assert.equal(plan.hourlyOrders.length, 24); assert.ok(plan.hourlyOrders[21] > rulesPlan([{ id: 'p1', name: 'Tea', priceMinor: 100 }], 'weekday').hourlyOrders[21], 'exam week peaks later');
    assert.throws(() => validateSimPlan({ hourly_orders: Array(24).fill(5), baskets: [{ weight: 1, items: [{ product_id: 'unknown', qty: 1 }] }], member_share: 0.3, refund_rate: 0.01, notes: [] }, [{ id: 'p1', name: 'Tea', priceMinor: 100 }]), /simulator_plan_invalid/, 'a plan may only use menu products');

    const start = await post(f.owner, '/api/simulator/start', { store_id: store, scenario: 'weekday', speed: 20, backfill_days: 7, duration_min: 30 });
    assert.equal(start.response.status, 202, JSON.stringify(start.body)); assert.equal(start.body.run.status, 'planning'); assert.equal(start.body.run.engine, 'rules');
    await processSimulatorOnce(f.app.repository, f.app.config);
    let state = f.app.repository.snapshot();
    const run = state.simulatorRuns!.find(r => r.id === start.body.run.id)!;
    assert.equal(run.status, 'running', run.error || '');
    assert.ok(run.ordersCreated > 50, 'a week of history was back-filled: ' + run.ordersCreated);
    const orders = state.orders.filter(o => o.storeId === store);
    assert.ok(orders.every(o => o.synthetic === true && o.source === 'pos_simulator'), 'every simulated order is marked synthetic');
    assert.ok(orders.every(o => o.items!.reduce((s, i) => s + i.qty * i.unitMinor, 0) === o.amountPaidMinor), 'amounts are menu price × quantity');
    assert.ok(orders.every(o => Date.parse(o.paidAt) <= Date.now()), 'no order is in the future');
    assert.ok(state.members.filter(m => m.isSynthetic && m.externalMemberId.startsWith('SIM-M-')).length >= 40);

    const dash = (await f.owner.request('/api/dashboard?store_id=' + store)).body;
    assert.ok(dash.days.filter((d: any) => d.orders > 0).length >= 5, 'the 14-day trend shows the back-filled days');
    assert.equal(dash.simulator.status, 'running');

    // Comparisons are computed by the server so the Agent can quote them instead of doing arithmetic.
    const { buildStoreContext } = await import('../packages/adapters/src/store-context');
    const st = f.app.repository.snapshot();
    const ctx: any = buildStoreContext(st, { userId: 'usr_demo_owner', tenantId: st.tenants[0].id, storeIds: [store], role: 'OWNER', sessionId: 't' }, store, null);
    assert.ok(ctx.compare.last_7_days.orders > 0 && typeof ctx.compare.change_3d.orders === 'string', JSON.stringify(ctx.compare));
    assert.equal(ctx.trend.length, 14);

    // The Agent sees the simulated sales when asked about business.
    const asked = await post(f.owner, '/api/assistant/messages', { store_id: store, text: 'how is business today?', request_key: randomUUID() });
    while (await processAgentTurnsOnce(f.app.repository, f.app.config));
    const answer = (await f.owner.request('/api/assistant/threads/' + asked.body.thread.id)).body.messages.at(-1);
    assert.match(answer.text, /orders/); assert.deepEqual(answer.turn.unverified, [], 'the figures it quotes come from the store data');

    assert.equal((await post(f.owner, '/api/simulator/stop', { store_id: store })).response.status, 200);
    state = f.app.repository.snapshot();
    assert.equal(state.simulatorRuns!.find(r => r.id === run.id)!.status, 'stopped');

    await f.app.repository.mutate(s => { s.tenants[0].mode = 'production'; });
    assert.equal((await post(f.owner, '/api/simulator/start', { store_id: store })).response.status, 403, 'a production store never receives synthetic orders');
  } finally { await f.close(); }
});

test('simulator: needs a priced menu', async () => {
  const f = await fixture(false); try {
    assert.equal((await post(f.owner, '/api/simulator/start', { store_id: store })).response.status, 409);
  } finally { await f.close(); }
});
