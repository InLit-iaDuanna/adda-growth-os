import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { startTestApp, TestClient } from '../packages/testing/src/http';

const post = (c: TestClient, path: string, body: unknown = {}) => c.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const store = 'sto_demo_01';

async function fixture() {
  const app = await startTestApp({ seedDemo: true }), owner = new TestClient(app.baseUrl);
  await owner.login('owner@demo.adda.local');
  for (const [name, price] of [['Synthetic Milk Tea', '180.00'], ['Synthetic Lemon Tea', '160.00']]) assert.equal((await post(owner, '/api/assistant/products', { store_id: store, name, price })).response.status, 201);
  const products = app.repository.snapshot().products.filter(p => p.storeId === store).map(p => p.id);
  return { app, owner, products, close: async () => { await app.close(); await fs.rm(app.dataDir, { recursive: true, force: true }); } };
}

test('cashier H5: checkout prices come from approved prices; a double tap is one order; refunds net it out', async () => {
  const f = await fixture(); try {
    const cashier = new TestClient(f.app.baseUrl); await cashier.login('cashier@demo.adda.local');
    const menu = (await cashier.request('/api/pos/register?store_id=' + store)).body;
    assert.equal(menu.menu.length, 2);
    const key = randomUUID();
    const cart = { store_id: store, request_key: key, items: [{ product_id: f.products[0], qty: 2, unit_minor: 1 }, { product_id: f.products[1], qty: 1 }] };
    const first = await post(cashier, '/api/pos/checkout', cart);
    assert.equal(first.response.status, 201, JSON.stringify(first.body));
    assert.equal(first.body.order.amountMinor, 52000, 'the client cannot set the price');
    const again = await post(cashier, '/api/pos/checkout', cart);
    assert.equal(again.response.status, 200); assert.equal(again.body.order.id, first.body.order.id, 'the same request key is the same order');
    assert.equal((await post(cashier, '/api/pos/checkout', { ...cart, request_key: randomUUID(), items: [{ product_id: 'not-on-menu', qty: 1 }] })).response.status, 400);
    const dash = (await f.owner.request('/api/dashboard?store_id=' + store)).body;
    assert.equal(dash.today.orders, 1); assert.equal(dash.today.revenueMinor, 52000);
    assert.equal(dash.quality, 'verified', 'the till vouches for completeness while it is open');
    const refunded = await post(cashier, '/api/pos/register/refund', { store_id: store, order_id: first.body.order.id });
    assert.equal(refunded.response.status, 200);
    assert.ok(refunded.body.register.recent[0].refunded);
    assert.equal((await f.owner.request('/api/dashboard?store_id=' + store)).body.today.orders, 0, 'a fully refunded order no longer counts');
    const reviewer = new TestClient(f.app.baseUrl); await reviewer.login('reviewer@demo.adda.local');
    assert.equal((await post(reviewer, '/api/pos/checkout', { ...cart, request_key: randomUUID() })).response.status, 403, 'only till roles check out');
    assert.equal(menu.members, null, 'a cashier gets no member list; members are entered by code');
    // A second cashier cannot refund the first cashier's order; a manager can.
    const other = await post(f.owner, '/api/pos/checkout', { ...cart, request_key: randomUUID() });
    assert.equal((await post(cashier, '/api/pos/register/refund', { store_id: store, order_id: other.body.order.id })).response.status, 403);
    const manager = new TestClient(f.app.baseUrl); await manager.login('manager@demo.adda.local');
    assert.equal((await post(manager, '/api/pos/register/refund', { store_id: store, order_id: other.body.order.id })).response.status, 200);
  } finally { await f.close(); }
});

test('store management: the owner adds staff, assigns roles, resets passwords and disables accounts; owners stay protected', async () => {
  const f = await fixture(); try {
    const list = (await f.owner.request('/api/team')).body;
    assert.equal(list.items.length, 4); assert.ok(list.items.find((x: any) => x.is_self && x.role === 'OWNER'));
    assert.ok(!JSON.stringify(list).includes('passwordHash'));
    assert.equal((await post(f.owner, '/api/team', { email: 'new@demo.adda.local', display_name: 'New Cashier', role: 'CASHIER', password: 'short' })).response.status, 400, 'weak passwords are refused');
    assert.equal((await post(f.owner, '/api/team', { email: 'new@demo.adda.local', display_name: 'New Cashier', role: 'OWNER', password: 'a-long-enough-pass' })).response.status, 400, 'owners cannot be created here');
    const created = await post(f.owner, '/api/team', { email: 'new@demo.adda.local', display_name: 'New Cashier', role: 'CASHIER', password: 'a-long-enough-pass' });
    assert.equal(created.response.status, 201, JSON.stringify(created.body));
    const id = created.body.item.user_id;
    const staff = new TestClient(f.app.baseUrl); await staff.login('new@demo.adda.local', 'a-long-enough-pass');
    assert.equal((await staff.request('/api/pos/register?store_id=' + store)).response.status, 200);
    assert.equal((await staff.request('/api/team')).response.status, 403, 'only the owner manages the team');

    assert.equal((await post(f.owner, `/api/team/${id}/role`, { role: 'STORE_MANAGER' })).response.status, 200);
    assert.equal((await staff.request('/api/me')).response.status, 401, 'a role change signs the person out');
    await staff.login('new@demo.adda.local', 'a-long-enough-pass');
    assert.equal((await staff.request('/api/me')).body.role, 'STORE_MANAGER');

    assert.equal((await post(f.owner, `/api/team/${id}/password`, { password: 'another-long-pass' })).response.status, 200);
    assert.equal((await staff.request('/api/me')).response.status, 401, 'a password reset ends existing sessions');
    assert.equal((await post(f.owner, `/api/team/${id}/status`, { status: 'disabled' })).response.status, 200);
    const login = await post(new TestClient(f.app.baseUrl), '/api/auth/login', { email: 'new@demo.adda.local', password: 'another-long-pass' });
    assert.equal(login.response.status, 401, 'a disabled account cannot sign in');

    const ownerId = list.items.find((x: any) => x.is_self).user_id;
    assert.equal((await post(f.owner, `/api/team/${ownerId}/status`, { status: 'disabled' })).response.status, 409, 'nobody disables themself');
    const audit = f.app.repository.snapshot().auditEvents.filter(e => e.action.startsWith('team.'));
    assert.ok(audit.length >= 4); assert.ok(!JSON.stringify(audit).includes('long-pass'), 'passwords never reach the audit log');

    assert.equal((await post(f.owner, '/api/team/me/password', { current_password: 'wrong', new_password: 'owner-new-password' })).response.status, 403);
  } finally { await f.close(); }
});
