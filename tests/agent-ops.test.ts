import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { startTestApp, TestClient } from '../packages/testing/src/http';
import { processAgentTurnsOnce, conversationWindow } from '../packages/adapters/src/agent-turn';
import { routeOps } from '../packages/domain/src/chat';

const post = (c: TestClient, path: string, body: unknown = {}) => c.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const store = 'sto_demo_01';

async function fixture() {
  const app = await startTestApp({ seedDemo: true }), owner = new TestClient(app.baseUrl);
  await owner.login('owner@demo.adda.local');
  for (const [name, price] of [['Synthetic Milk Tea', '180.00'], ['Synthetic Lemon Tea', '160.00']]) assert.equal((await post(owner, '/api/assistant/products', { store_id: store, name, price })).response.status, 201);
  const products = app.repository.snapshot().products.filter(p => p.storeId === store).map(p => p.id);
  /** Sends a message, lets the worker answer it, returns the Agent's turn message. */
  const say = async (client: TestClient, text: string, threadId?: string) => {
    const sent = await post(client, '/api/assistant/messages', { store_id: store, thread_id: threadId, text, request_key: randomUUID() });
    assert.equal(sent.response.status, 201, JSON.stringify(sent.body));
    while (await processAgentTurnsOnce(app.repository, app.config));
    const thread = (await client.request('/api/assistant/threads/' + sent.body.thread.id)).body;
    return { threadId: sent.body.thread.id as string, turn: thread.messages.at(-1) };
  };
  return { app, owner, products, say, close: async () => { await app.close(); await fs.rm(app.dataDir, { recursive: true, force: true }); } };
}

test('offline rules recognise store operations', () => {
  assert.deepEqual(routeOps('录入一个会员：11223'), [{ name: 'member.create', args: { code: '11223' } }]);
  assert.deepEqual(routeOps('add member M-007'), [{ name: 'member.create', args: { code: 'M-007' } }]);
  assert.deepEqual(routeOps('把Synthetic Milk Tea的价格改成190'), [{ name: 'product.price', args: { product_name: 'Synthetic Milk Tea', price: '190' } }]);
  assert.deepEqual(routeOps('把柠檬茶下架'), [{ name: 'product.status', args: { product_name: '柠檬茶', available: false } }]);
  assert.deepEqual(routeOps('开启扫码点单'), [{ name: 'ordering.set', args: { enabled: true } }]);
  assert.deepEqual(routeOps('最近生意怎么样'), []);
});

test('Agent operations: the Agent proposes, only the owner\'s confirmation applies it, and every step is logged', async () => {
  const f = await fixture(); try {
    const { turn, threadId } = await f.say(f.owner, '录入一个会员：11223');
    assert.equal(turn.turn.action, 'operate');
    assert.deepEqual(turn.trace.map((s: any) => s.key), ['input.message', 'agent.context', 'agent.memory', 'agent.think', 'check.reply', 'act.propose']);
    assert.equal(turn.trace.at(-1).status, 'you', 'the last step waits for the owner');
    const p = turn.proposal;
    assert.equal(p.status, 'pending'); assert.deepEqual(p.ops, [{ name: 'member.create', args: { code: '11223', name: null } }]);
    assert.ok(!f.app.repository.snapshot().members.some(m => m.externalMemberId === '11223'), 'nothing changes before confirmation');

    assert.equal((await post(f.owner, `/api/assistant/proposals/${p.id}/confirm`, { expected_hash: 'not-the-card' })).response.status, 409, 'the confirmed card must be the one shown');
    const manager = new TestClient(f.app.baseUrl); await manager.login('manager@demo.adda.local');
    assert.equal((await post(manager, `/api/assistant/proposals/${p.id}/confirm`, { expected_hash: p.hash })).response.status, 403, 'someone else cannot decide for the owner');
    const ok = await post(f.owner, `/api/assistant/proposals/${p.id}/confirm`, { expected_hash: p.hash });
    assert.equal(ok.response.status, 200, JSON.stringify(ok.body)); assert.equal(ok.body.proposal.status, 'confirmed');
    assert.equal((await post(f.owner, `/api/assistant/proposals/${p.id}/confirm`, { expected_hash: p.hash })).response.status, 409, 'a proposal runs once');
    const state = f.app.repository.snapshot();
    const member = state.members.find(m => m.externalMemberId === '11223')!;
    assert.ok(member && member.contact === null && !state.consentEvents.some(c => c.memberId === member.id), 'registration only: no contact, no marketing consent');
    const actions = state.auditEvents.filter(e => e.resourceId === p.id || e.resourceId === member.id).map(e => e.action);
    assert.deepEqual(actions, ['agent.proposal.created', 'member.created', 'agent.proposal.confirmed']);
    assert.equal(state.auditEvents.find(e => e.action === 'member.created')!.metadata.via, 'agent');
    const after = (await f.owner.request('/api/assistant/threads/' + threadId)).body.messages.at(-1);
    assert.equal(after.trace.at(-1).key, 'act.confirm'); assert.equal(after.trace.at(-1).status, 'done');

    // Cancelled: nothing happens. Stale: the store changed after the proposal, so it is not applied.
    const second = (await f.say(f.owner, 'add member 99001', threadId)).turn.proposal;
    assert.equal((await post(f.owner, `/api/assistant/proposals/${second.id}/cancel`)).response.status, 200);
    assert.ok(!f.app.repository.snapshot().members.some(m => m.externalMemberId === '99001'));
    const third = (await f.say(f.owner, 'add member 99002', threadId)).turn.proposal;
    assert.equal((await post(f.owner, '/api/store-ops', { store_id: store, op: 'member.create', args: { code: '99002' } })).response.status, 200);
    const stale = await post(f.owner, `/api/assistant/proposals/${third.id}/confirm`, { expected_hash: third.hash });
    assert.equal(stale.response.status, 409); assert.equal(stale.body.error_code, 'member_code_taken');
    assert.equal(f.app.repository.snapshot().agentProposals!.find(x => x.id === third.id)!.status, 'failed', 'a card that cannot apply is closed');

    // A price change resolves the product by name and shows the old price on the card.
    const price = (await f.say(f.owner, '把Synthetic Milk Tea的价格改成190', threadId)).turn.proposal;
    assert.deepEqual(price.ops[0].args, { product_id: f.products[0], product_name: 'Synthetic Milk Tea', price: 19000, old_price: 18000, currency: 'BDT' });

    // The operation log: owner only, newest first, Agent-proposed changes marked.
    const log = (await f.owner.request('/api/audit?store_id=' + store + '&filter=agent')).body.items;
    assert.ok(log.some((e: any) => e.action === 'member.created' && e.meta.via === 'agent'));
    assert.equal((await manager.request('/api/audit?store_id=' + store)).response.status, 403);
  } finally { await f.close(); }
});

test('Agent operations respect the asker\'s own permissions', async () => {
  const f = await fixture(); try {
    assert.equal((await post(f.owner, '/api/team', { display_name: 'Ana', email: 'analyst@demo.adda.local', role: 'ANALYST', password: 'mint-river-4821-jade' })).response.status, 201);
    const analyst = new TestClient(f.app.baseUrl); await analyst.login('analyst@demo.adda.local', 'mint-river-4821-jade');
    const { turn } = await f.say(analyst, '录入会员 55555');
    assert.equal(turn.proposal, undefined, 'nothing to confirm');
    assert.deepEqual(turn.turn.rejected, [{ name: 'member.create', error: 'op_forbidden' }]);
    assert.equal(turn.trace.at(-1).status, 'fail');
  } finally { await f.close(); }
});

test('memory: the Agent remembers what the owner tells it, the owner sees and can forget it, and it is logged', async () => {
  const f = await fixture(); try {
    const { turn, threadId } = await f.say(f.owner, '记住：我们周一店休');
    assert.ok(turn.trace.some((s: any) => s.key === 'act.memory' && s.detail.added === 1));
    let items = (await f.owner.request('/api/assistant/memory?store_id=' + store)).body.items;
    assert.equal(items.length, 1); assert.equal(items[0].text, '我们周一店休'); assert.equal(items[0].scope, 'store'); assert.equal(items[0].source, 'agent');
    const next = (await f.say(f.owner, '你好', threadId)).turn;
    assert.equal(next.trace.find((s: any) => s.key === 'agent.memory').detail.store, 1, 'the next turn recalls it');
    assert.equal((await post(f.owner, '/api/assistant/memory', { store_id: store, scope: 'person', kind: 'preference', text: 'call me 01712345678' })).response.status, 400, 'no phone numbers in memory');
    assert.equal((await post(f.owner, '/api/assistant/memory', { store_id: store, scope: 'person', kind: 'preference', text: '回复尽量简短' })).response.status, 201);
    const manager = new TestClient(f.app.baseUrl); await manager.login('manager@demo.adda.local');
    const seen = (await manager.request('/api/assistant/memory?store_id=' + store)).body.items;
    assert.deepEqual(seen.map((m: any) => m.scope), ['store'], 'a personal memory is only visible to its person');
    assert.equal((await post(manager, `/api/assistant/memory/${items[0].id}/forget`, { store_id: store })).response.status, 403, 'only the owner edits store memory');
    assert.equal((await post(f.owner, `/api/assistant/memory/${items[0].id}/forget`, { store_id: store })).response.status, 200);
    items = (await f.owner.request('/api/assistant/memory?store_id=' + store)).body.items;
    assert.deepEqual(items.map((m: any) => m.text), ['回复尽量简短']);
    const actions = f.app.repository.snapshot().auditEvents.filter(e => e.action.startsWith('agent.memory')).map(e => e.action);
    assert.deepEqual(actions, ['agent.memory.added', 'agent.memory.added', 'agent.memory.forgotten']);
  } finally { await f.close(); }
});

test('conversation window: recent turns verbatim, older ones as one-line gists', () => {
  const thread = { id: 'th', tenantId: 't', storeId: 's', title: 'x', createdBy: 'u', taskId: null, createdAt: '2026-10-28T00:00:00.000Z', updatedAt: '2026-10-28T00:00:00.000Z' };
  const chatMessages = Array.from({ length: 30 }, (_, i) => ({ id: 'm' + i, threadId: 'th', tenantId: 't', role: i % 2 ? 'agent' : 'user', kind: i % 2 ? 'turn' : 'text', text: `message ${i} ` + 'x'.repeat(300), createdBy: 'u', createdAt: new Date(Date.parse('2026-10-28T00:00:00Z') + i * 1000).toISOString() }));
  const w = conversationWindow({ chatMessages, agentProposals: [] } as any, thread as any, '2026-10-29T00:00:00.000Z');
  assert.equal(w.recent.length, 12); assert.equal(w.earlier.length, 18);
  assert.match(w.earlier[0], /^10-28 00:00 owner: message 0 x+$/); assert.ok(w.earlier[0].length < 180, 'gists are short');
  assert.equal(w.recent[0].text.startsWith('message 18'), true);
});

test('conversations can be renamed and deleted; deleting hides them but keeps decisions traceable', async () => {
  const f = await fixture(); try {
    const { threadId, turn } = await f.say(f.owner, 'add member 77777');
    assert.equal((await post(f.owner, `/api/assistant/threads/${threadId}/rename`, { title: '会员录入' })).response.status, 200);
    assert.equal((await f.owner.request('/api/assistant/threads?store_id=' + store)).body.items[0].title, '会员录入');
    const manager = new TestClient(f.app.baseUrl); await manager.login('manager@demo.adda.local');
    assert.equal((await post(manager, `/api/assistant/threads/${threadId}/delete`)).response.status, 403, 'not someone else\'s conversation');
    assert.equal((await post(f.owner, `/api/assistant/threads/${threadId}/delete`)).response.status, 200);
    assert.equal((await f.owner.request('/api/assistant/threads?store_id=' + store)).body.items.length, 0);
    assert.equal((await f.owner.request('/api/assistant/threads/' + threadId)).response.status, 404);
    const state = f.app.repository.snapshot();
    assert.equal(state.agentProposals!.find(p => p.id === turn.proposal.id)!.status, 'cancelled', 'an open proposal in a deleted conversation is cancelled');
    assert.ok(state.auditEvents.some(e => e.action === 'chat.thread.deleted' && e.resourceId === threadId));
    assert.ok(state.chatMessages!.some(m => m.threadId === threadId), 'messages stay for the audit trail');
  } finally { await f.close(); }
});

test('customer QR ordering: a request until the till takes payment, then an order like any other', async () => {
  const f = await fixture(); try {
    const pub = (path: string, body?: unknown) => fetch(f.app.baseUrl + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}).then(async r => ({ status: r.status, body: await r.json() as any }));
    const slug = f.app.repository.snapshot().stores.find(s => s.id === store)!.slug;
    assert.equal((await fetch(f.app.baseUrl + `/s/${slug}/order`)).status, 200);
    const order = { slug, items: [{ product_id: f.products[0], qty: 2, unit_minor: 1 }], pickup_name: '小林', note: '少冰', request_key: randomUUID() };
    assert.equal((await pub('/api/public/orders', order)).body.error_code, 'ordering_closed', 'off until the owner turns it on');
    assert.equal((await pub('/api/public/menu?slug=' + slug)).body.menu.length, 0);
    assert.equal((await post(f.owner, '/api/store-ops', { store_id: store, op: 'ordering.set', args: { enabled: true, note: '到柜台付款' } })).response.status, 200);
    const menu = (await pub('/api/public/menu?slug=' + slug)).body;
    assert.equal(menu.open, true); assert.equal(menu.menu.length, 2); assert.equal(menu.note, '到柜台付款');

    const placed = await pub('/api/public/orders', order);
    assert.equal(placed.status, 201, JSON.stringify(placed.body));
    assert.equal(placed.body.order.code, 'A001'); assert.equal(placed.body.order.totalMinor, 36000, 'priced by the server'); assert.equal(placed.body.order.status, 'pending');
    assert.equal((await pub('/api/public/orders', order)).body.order.id, placed.body.order.id, 'a retry is the same order');
    assert.equal((await pub('/api/public/orders', { ...order, request_key: randomUUID(), note: 'call 01712345678' })).status, 400, 'no phone numbers');
    assert.equal((await pub(`/api/public/orders/${placed.body.order.id}?token=wrong-token-123456`)).status, 404);
    const id = placed.body.order.id, token = placed.body.token;
    assert.equal((await f.owner.request('/api/dashboard?store_id=' + store)).body.hasOrders, false, 'an unpaid request is not a sale');

    const cashier = new TestClient(f.app.baseUrl); await cashier.login('cashier@demo.adda.local');
    const reg = (await cashier.request('/api/pos/register?store_id=' + store)).body;
    assert.equal(reg.ordering, true); assert.equal(reg.queue.length, 1); assert.equal(reg.queue[0].pickupName, '小林');
    assert.equal((await post(cashier, `/api/pos/queue/${id}/ready`, { store_id: store })).response.status, 409, 'paid before it is made');
    const settled = await post(cashier, `/api/pos/queue/${id}/settle`, { store_id: store });
    assert.equal(settled.response.status, 200, JSON.stringify(settled.body));
    const dash = (await f.owner.request('/api/dashboard?store_id=' + store)).body;
    assert.equal(dash.today.orders, 1); assert.equal(dash.today.revenueMinor, 36000);
    assert.match(dash.feed[0].externalOrderId, /^C-\d{8}-A001$/);
    assert.equal((await pub(`/api/public/orders/${id}?token=${token}`)).body.order.status, 'paid');
    for (const step of ['ready', 'done']) assert.equal((await post(cashier, `/api/pos/queue/${id}/${step}`, { store_id: store })).response.status, 200);
    assert.equal((await pub(`/api/public/orders/${id}?token=${token}`)).body.order.status, 'done');
    assert.equal((await cashier.request('/api/pos/register?store_id=' + store)).body.queue.length, 0);

    const ordering = (await f.owner.request('/api/ordering?store_id=' + store)).body;
    assert.match(ordering.url, new RegExp(`/s/${slug}/order$`)); assert.match(ordering.qr, /^<svg[^>]+viewBox/); assert.ok(!ordering.qr.includes('style='));
  } finally { await f.close(); }
});
