import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { startTestApp, TestClient } from '../packages/testing/src/http';
import { processWorkTasksOnce, validateTaskDraft } from '../packages/adapters/src/task-agent';
import { callCompatibleModel, sealModelKey, selectModelAddresses, validateModelUrl } from '../packages/adapters/src/compatible-model';
import { JsonRepository } from '../packages/db/src/repository';
import { parseDecimalMoney } from '../packages/domain/src/work-tasks';

const post = (c: TestClient, path: string, body: unknown = {}) => c.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const store = 'sto_demo_01';
async function fixture() {
  const app = await startTestApp({ seedDemo: true }), owner = new TestClient(app.baseUrl);
  await owner.login('owner@demo.adda.local');
  const saved = await post(owner, '/api/assistant/store', { store_id: store, name: 'SYNTHETIC Tea Store', description: 'Only synthetic approved facts.', currency: 'BDT', timezone: 'Asia/Dhaka' });
  assert.equal(saved.response.status, 200);
  const p = await post(owner, '/api/assistant/products', { store_id: store, name: 'Synthetic Tea', price: '100.00' });
  assert.equal(p.response.status, 201);
  const create = async (patch: Record<string, any> = {}) => {
    const response = await post(owner, '/api/work-tasks', { store_id: store, goal: '学生下午茶，轻松的英文文案', kind: 'copy', languages: ['en'], product_ids: [p.body.id], request_key: randomUUID(), ...patch });
    assert.equal(response.response.status, 201, JSON.stringify(response.body)); return response.body.item;
  };
  const get = async (id: string) => (await owner.request('/api/work-tasks/' + id)).body.item;
  const generate = async (task: any, instruction = '') => {
    const r = await post(owner, `/api/work-tasks/${task.id}/generate`, { request_key: randomUUID(), version: task.version, instruction });
    assert.equal(r.response.status, 202);
    await processWorkTasksOnce(app.repository, app.config);
    return get(task.id);
  };
  const confirm = async (t: any) => post(owner, `/api/work-tasks/${t.id}/confirm`, { expected_hash: t.revision.contentHash });
  return { app, owner, create, get, generate, confirm, productId: p.body.id, close: async () => { await app.close(); await fs.rm(app.dataDir, { recursive: true, force: true }); } };
}

test('assistant: task creation is atomic/idempotent and carries its own campaign, products and recoverable source', async () => {
  const f = await fixture(); try {
    const key = randomUUID(), a = await f.create({ request_key: key }), replay = await f.create({ request_key: key });
    assert.equal(a.id, replay.id); assert.equal(a.sourceUrl, replay.sourceUrl);
    const b = await f.create({ goal: '考试周休息文案' });
    assert.notEqual(a.campaignId, b.campaignId); assert.notEqual(a.sourceUrl, b.sourceUrl);
    const conflict = await post(f.owner, '/api/work-tasks', { store_id: store, request_key: key, goal: 'different' });
    assert.equal(conflict.response.status, 409);
    const repo = new JsonRepository(f.app.config.dataFile, 'test'); await repo.ensure();
    assert.equal(repo.snapshot().workTasks?.find(t => t.id === a.id)?.sourceLinkId, a.sourceLinkId);
    assert.ok(!JSON.stringify(repo.snapshot().sourceLinks).includes(a.sourceUrl.split('/').pop()));
  } finally { await f.close(); }
});
test('assistant: English text -> confirm -> real Markdown -> manual receipt, with no assets or Bangla', async () => {
  const f = await fixture(); try {
    let t = await f.generate(await f.create());
    assert.equal(t.status, 'ready', t.error); assert.deepEqual(t.revision.packageData.languages, ['en']);
    assert.equal(t.revision.packageData.shot_list.length, 0); assert.deepEqual(t.revision.packageData.needs_input, []);
    assert.equal((await f.confirm(t)).response.status, 200); t = await f.get(t.id);
    assert.equal(t.approvalValid, true); assert.equal(t.approval.language, 'en');
    assert.equal((await fetch(f.app.baseUrl + t.sourceUrl)).status, 200);
    const exported = await post(f.owner, `/api/work-tasks/${t.id}/export`);
    assert.equal(exported.response.status, 200); assert.match(exported.body, /## en/); assert.match(exported.body, /BDT 100\.00/); assert.match(exported.body, /顾客入口/);
    assert.match(exported.response.headers.get('content-disposition')!, /attachment/);
    t = await f.get(t.id); assert.equal(t.publications[0].status, 'manual_ready');
    const published = await post(f.owner, `/api/work-tasks/${t.id}/publish`, { intent_id: t.publications[0].id, evidence_url: 'https://example.test/synthetic-post' });
    assert.equal(published.body.item.publications[0].status, 'operator_attested');
    assert.equal(published.body.item.publications[0].receipts[0].evidenceType, 'operator_attested');
  } finally { await f.close(); }
});
test('assistant: editing revokes approval, archives the exact approved payload and rejects stale editor hashes', async () => {
  const f = await fixture(); try {
    let t = await f.generate(await f.create()); await f.confirm(t); t = await f.get(t.id);
    const original = structuredClone(t.revision.packageData), edited = structuredClone(original); edited.variants[0].caption += ' Come with a friend.';
    const r = await post(f.owner, `/api/work-tasks/${t.id}/edit`, { expected_hash: t.revision.contentHash, package_data: edited });
    assert.equal(r.response.status, 200); assert.equal(r.body.item.approvalValid, false);
    assert.equal((await post(f.owner, `/api/work-tasks/${t.id}/export`)).response.status, 404);
    assert.equal((await fetch(f.app.baseUrl + t.sourceUrl)).status, 409);
    assert.equal((await post(f.owner, `/api/work-tasks/${t.id}/edit`, { expected_hash: t.revision.contentHash, package_data: edited })).response.status, 409);
    assert.deepEqual(f.app.repository.snapshot().contentHistory?.find(h => h.reason === 'approved')?.revision.packageData, original);
  } finally { await f.close(); }
});
test('assistant: price and brand changes invalidate content; no-op saves preserve valid approval', async () => {
  const f = await fixture(); try {
    let t = await f.generate(await f.create()); await f.confirm(t);
    await post(f.owner, '/api/assistant/products', { store_id: store, product_id: f.productId, name: 'Synthetic Tea', price: '100.00' });
    assert.equal((await f.get(t.id)).approvalValid, true);
    await post(f.owner, '/api/assistant/store', { store_id: store, name: 'SYNTHETIC Tea Store', description: 'Only synthetic approved facts.', currency: 'BDT', timezone: 'Asia/Dhaka' });
    assert.equal((await f.get(t.id)).approvalValid, true);
    await post(f.owner, '/api/assistant/products', { store_id: store, product_id: f.productId, name: 'Synthetic Tea', price: '120.25' });
    t = await f.get(t.id); assert.equal(t.factsChanged, true); assert.equal(t.approvalValid, false);
    assert.equal((await post(f.owner, `/api/work-tasks/${t.id}/export`)).response.status, 409);
    t = await f.generate(t); assert.match(t.revision.packageData.variants[0].caption, /120\.25/); await f.confirm(t);
    await post(f.owner, '/api/assistant/store', { store_id: store, name: 'SYNTHETIC Tea Store', description: 'Changed approved description.', currency: 'BDT', timezone: 'Asia/Dhaka' });
    assert.equal((await f.get(t.id)).approvalValid, false);
  } finally { await f.close(); }
});
test('assistant: selected Bangla cannot be removed to bypass review, including through the legacy edit API', async () => {
  const f = await fixture(); try {
    const t = await f.generate(await f.create({ languages: ['en', 'bn'] }));
    assert.equal((await f.confirm(t)).body.error_code, 'bn_review_required');
    const data = structuredClone(t.revision.packageData); data.languages = ['en']; data.variants = data.variants.filter((v: any) => v.locale === 'en');
    const edit = await f.owner.request('/api/content/' + t.revision.id, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expected_hash: t.revision.contentHash, package_data: data }) });
    assert.equal(edit.body.error_code, 'content_language_or_format_changed');
    await post(f.owner, '/api/content/' + t.revision.id + '/review-bn', { decision: 'reviewed', expected_hash: t.revision.contentHash });
    assert.equal((await f.confirm(await f.get(t.id))).response.status, 200);
  } finally { await f.close(); }
});
test('assistant: queued generation is deduplicated, task input changes fence old work and keep the same identity', async () => {
  const f = await fixture(); try {
    const t = await f.create(), key = randomUUID();
    const body = { request_key: key, version: t.version };
    await post(f.owner, `/api/work-tasks/${t.id}/generate`, body); await post(f.owner, `/api/work-tasks/${t.id}/generate`, body);
    assert.equal((await f.get(t.id)).version, 2);
    const patched = await f.owner.request('/api/work-tasks/' + t.id, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ version: 2, goal: '考试周复习休息' }) });
    assert.equal(patched.response.status, 200);
    const changed = await f.generate(patched.body.item); assert.equal(changed.id, t.id); assert.equal(changed.sourceUrl, t.sourceUrl);
    assert.match(changed.revision.packageData.variants[0].title, /study break/);
    await f.app.repository.mutate(s => { const task = s.workTasks!.find(x => x.id === t.id)!; task.status = 'running'; task.lease = 'synthetic-dead-lease'; task.deadline = new Date(0).toISOString(); });
    await processWorkTasksOnce(f.app.repository, f.app.config);
    assert.equal((await f.get(t.id)).error, 'generation_interrupted');
  } finally { await f.close(); }
});
test('assistant: permissions, CSRF, foreign stores/products and object scope are checked server-side', async () => {
  const f = await fixture(); try {
    const t = await f.create(), cashier = new TestClient(f.app.baseUrl); await cashier.login('cashier@demo.adda.local');
    assert.equal((await post(cashier, '/api/work-tasks', { store_id: store, goal: 'test', request_key: randomUUID() })).response.status, 403);
    assert.equal((await cashier.request('/api/assistant/model')).response.status, 403);
    const other = await f.app.repository.createStore({ tenantId: 'other-tenant', slug: 'other-store', name: 'Synthetic foreign store', timezone: 'Asia/Dhaka', currency: 'BDT', status: 'active' });
    assert.equal((await f.owner.request(`/api/work-tasks/${t.id}?store_id=${other.id}`)).response.status, 404);
    const oldCsrf = f.owner.csrf; f.owner.csrf = ''; assert.equal((await post(f.owner, `/api/work-tasks/${t.id}/generate`)).response.status, 403); f.owner.csrf = oldCsrf;
    assert.equal((await post(f.owner, '/api/work-tasks', { store_id: store, goal: 'test', request_key: randomUUID(), product_ids: ['foreign-product'] })).response.status, 400);
    await f.app.repository.mutate(s => { s.memberships.find(m => m.userId === t.createdBy)!.revokedAt = new Date().toISOString(); s.workTasks!.find(x => x.id === t.id)!.status = 'queued'; });
    await processWorkTasksOnce(f.app.repository, f.app.config); assert.equal(f.app.repository.snapshot().workTasks![0].error, 'task_permission_revoked');
  } finally { await f.close(); }
});
test('assistant: simple POS preview uses integer money and the original import/dedupe/refund metric engine', async () => {
  const f = await fixture(); try {
    const csv = 'order_id,paid_at,amount\nsynthetic-a,2026-10-01T08:00:00+06:00,180.25\nsynthetic-b,2026-10-01T09:00:00+06:00,250.50';
    const p = await post(f.owner, '/api/assistant/orders/preview', { store_id: store, content: csv });
    assert.equal(p.response.status, 201); assert.equal(p.body.totalMinor, 43075); assert.equal(f.app.repository.snapshot().orders.length, 0);
    assert.equal((await post(f.owner, '/api/imports/' + p.body.importId + '/commit')).response.status, 200);
    const duplicate = await post(f.owner, '/api/assistant/orders/preview', { store_id: store, content: csv });
    await post(f.owner, '/api/imports/' + duplicate.body.importId + '/commit');
    const metrics = await f.owner.request('/api/metrics?store_id=' + store);
    assert.equal(metrics.body.summary.net_revenue_minor, 43075); assert.equal(metrics.body.summary.qualified_order_count, 2);
    assert.equal((await post(f.owner, '/api/assistant/orders/preview', { store_id: store, content: csv.replace('180.25', '-1') })).response.status, 422);
    assert.equal(parseDecimalMoney('18.90'), 1890); assert.throws(() => parseDecimalMoney('1.001'));
  } finally { await f.close(); }
});
test('assistant: missing facts still save a draft, and analysis distinguishes unavailable orders from zero', async () => {
  const f = await fixture(); try {
    const t = await f.generate(await f.create({ kind: 'analysis', product_ids: [], goal: '分析营收是否下降' }));
    assert.equal(t.status, 'ready', t.error); assert.match(t.revision.packageData.variants[0].caption, /No imported orders/);
    assert.doesNotMatch(t.revision.packageData.variants[0].caption, /receipts: 0/);
    const empty = await f.generate(await f.create({ product_ids: [] }));
    assert.ok(empty.revision.packageData.needs_input.includes('approved_product'));
    assert.equal((await f.confirm(empty)).body.error_code, 'content_needs_input');
  } finally { await f.close(); }
});

test('assistant: model price formatting preserves value while changed prices and raw minor units are rejected', async () => {
  const f = await fixture();
  try {
    const task = await f.generate(await f.create());
    const data = structuredClone(task.revision.packageData);
    for (const price of ['100.00', '100', '100.0']) {
      data.variants[0].caption = `Synthetic Tea · BDT ${price}.`;
      assert.doesNotThrow(() => validateTaskDraft(data, ['100.00']));
    }
    for (const price of ['10000', '100.01', '99']) {
      data.variants[0].caption = `Synthetic Tea · BDT ${price}.`;
      assert.throws(() => validateTaskDraft(data, ['100.00']), (e: any) => e.code === 'unapproved_number_in_content');
    }
  } finally { await f.close(); }
});

test('assistant: compatible model saves encrypted credentials, includes goals and revision context, and never falls back on failure', async () => {
  const f = await fixture(); const requests: any[] = []; let fail = false, price = '100';
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const body = JSON.parse(raw); requests.push(body);
    if (fail) { res.writeHead(401); res.end('synthetic-key-keep-private'); return; }
    const probe = body.messages[1].content.includes('connection test');
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(probe ? { ok: true } : { variants: [{ locale: 'en', title: 'A break for students', caption: `Synthetic Tea · BDT ${price}. Take a friendly break.`, cta: 'Visit the store' }], operator_notes_zh: '使用已批准事实的合成模型合同测试。' }) } }] }));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
    const r = await post(f.owner, '/api/assistant/model', { store_id: store, mode: 'compatible', baseUrl, model: 'synthetic-model', apiKey: 'synthetic-key-keep-private', tokenField: 'max_completion_tokens', maxTokens: 1536, timeoutMs: 1000 });
    assert.equal(r.response.status, 200); assert.equal(r.body.keyConfigured, true); assert.ok(!JSON.stringify(r.body).includes('synthetic-key-keep-private'));
    assert.ok(!(await fs.readFile(f.app.config.dataFile, 'utf8')).includes('synthetic-key-keep-private'));
    assert.equal((await post(f.owner, '/api/assistant/model/test', { store_id: store })).response.status, 200);
    let t = await f.generate(await f.create()); assert.equal(t.status, 'ready', t.error); assert.match(t.provider, /^compatible:/);
    t = await f.generate(t, '更简短'); assert.equal(t.status, 'ready');
    const prompt = JSON.parse(requests.at(-1).messages[1].content); assert.equal(prompt.task.latest_instruction, '更简短'); assert.ok(prompt.previous_draft); assert.equal(requests.at(-1).max_completion_tokens, 1536); assert.equal(requests.at(-1).tools, undefined);
    price = '10000'; t = await f.generate(t); assert.equal(t.status, 'failed'); assert.equal(t.error, 'unapproved_number_in_content');
    fail = true; t = await f.generate(t); assert.equal(t.status, 'failed'); assert.equal(t.error, 'model_auth_failed');
    assert.equal((await f.get(t.id)).id, t.id); assert.ok(!JSON.stringify(t).includes('synthetic-key-keep-private'));
    assert.equal((await post(f.owner, `/api/work-tasks/${t.id}/export`)).response.status, 409);
  } finally { server.closeAllConnections(); await new Promise<void>(r => server.close(() => r())); await f.close(); }
});

test('assistant: model DNS selects only allowed connection candidates and rejects private-only destinations', async () => {
  const publicAddress = { address: '93.184.215.14', family: 4 };
  assert.deepEqual(selectModelAddresses('model.example', [{ address: '::ffff:0:5db8:d70e', family: 6 }, publicAddress, { address: '127.0.0.1', family: 4 }]), [publicAddress]);
  assert.deepEqual(selectModelAddresses('localhost', [{ address: '::1', family: 6 }], 503, true), [{ address: '::1', family: 6 }]);
  assert.throws(() => selectModelAddresses('localhost', [{ address: '::1', family: 6 }]), (e: any) => e.code === 'model_private_address_blocked', 'loopback needs an explicit opt-in');
  for (const address of ['127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1']) {
    assert.throws(() => selectModelAddresses('model.example', [{ address, family: address.includes(':') ? 6 : 4 }]), (e: any) => e.code === 'model_private_address_blocked');
  }
  assert.throws(() => selectModelAddresses('model.example', []), (e: any) => e.code === 'model_private_address_blocked');
  await assert.rejects(validateModelUrl('https://10.0.0.1/v1'), (e: any) => e.code === 'model_private_address_blocked');
});

test('assistant: model redirects, truncated responses, invalid JSON and timeouts stay explicit failures', async () => {
  const server = http.createServer((req, res) => {
    if (req.url?.startsWith('/redirect')) { res.writeHead(302, { location: 'http://127.0.0.1/private' }); res.end(); }
    else if (req.url?.startsWith('/timeout')) { /* deliberately wait for client cancellation */ }
    else { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ choices: [{ finish_reason: req.url?.startsWith('/truncated') ? 'length' : 'stop', message: { content: 'not json' } }] })); }
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    for (const [path, expected] of [['redirect','model_redirect_blocked'],['truncated','model_output_incomplete'],['invalid','model_json_invalid'],['timeout','model_timeout']]) {
      await assert.rejects(callCompatibleModel({ tenantId: 'synthetic', storeId: 'store', mode: 'compatible', baseUrl: `${base}/${path}`, encryptedKey: sealModelKey('synthetic', 'secret', 'synthetic:store'), model: 'synthetic', maxTokens: 128, timeoutMs: 40, tokenField: 'max_tokens' }, 'secret', 'Return JSON.', true), (e: any) => e.code === expected);
    }
  } finally { server.closeAllConnections(); await new Promise<void>(r => server.close(() => r())); }
});

test('assistant: blank local bootstrap is durable, random-password and has no synthetic business records', async () => {
  const dir = await fs.mkdtemp(path.join(process.cwd(), '.tmp-local-bootstrap-'));
  const dataFile = path.join(dir, 'local.json'), secret = 'synthetic-local-test-secret-more-than-32-characters';
  const env = { ...process.env, APP_MODE: 'local', HOST: '127.0.0.1', ADDA_DATA_FILE: dataFile, DATABASE_URL: '', SESSION_SECRET: secret, ALLOW_TEST_OUTBOX: 'false', LIVE_EXTERNAL_WRITES: 'false' };
  try {
    const run = () => spawnSync(process.execPath, ['dist/scripts/bootstrap-local.js'], { env, encoding: 'utf8' });
    assert.equal(run().status, 0);
    const first = JSON.parse(await fs.readFile(dataFile + '.owner.txt', 'utf8'));
    assert.notEqual(first.password, 'demo-only-password'); assert.ok(first.password.length >= 24);
    const repository = new JsonRepository(dataFile, 'local'); await repository.ensure();
    assert.equal(repository.snapshot().tenants[0].mode, 'local');
    for (const key of ['orders', 'products', 'brandRevisions', 'campaigns'] as const) assert.equal(repository.snapshot()[key].length, 0);
    const original = await fs.readFile(dataFile, 'utf8'); assert.equal(run().status, 0); assert.equal(await fs.readFile(dataFile, 'utf8'), original);
    const app = await startTestApp({ mode: 'local', dataFile, config: { sessionSecret: secret } });
    try {
      const owner = new TestClient(app.baseUrl); assert.equal((await owner.login(first.email, first.password)).response.status, 200);
      const health = await owner.request('/api/healthz'); assert.equal(health.body.demo, false);
      const t = await post(owner, '/api/work-tasks', { store_id: app.repository.snapshot().stores[0].id, kind: 'auto', goal: '分析营收下降', request_key: randomUUID() });
      assert.equal(t.body.item.kind, 'analysis');
      assert.equal((await post(owner, `/api/work-tasks/${t.body.item.id}/generate`, { version: t.body.item.version, request_key: randomUUID() })).response.status, 202);
      await processWorkTasksOnce(app.repository, app.config);
      const saved = (await owner.request('/api/work-tasks/' + t.body.item.id)).body.item;
      assert.equal(saved.status, 'ready'); assert.equal(saved.metricEvidence.netRevenueMinor, null); assert.deepEqual(saved.revision.packageData.sources, []);
    } finally { await app.close(); }
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('assistant: CSV preview rejects existing-order conflicts and cannot survive a store unit change', async () => {
  const f = await fixture(); try {
    const csv = 'order_id,paid_at,amount\nsynthetic-binding,2026-10-01T08:00:00+06:00,180.25';
    const p = await post(f.owner, '/api/assistant/orders/preview', { store_id: store, content: csv });
    const changed = await post(f.owner, '/api/assistant/store', { store_id: store, name: 'SYNTHETIC Tea Store', description: 'Only synthetic approved facts.', currency: 'CNY', timezone: 'Asia/Shanghai' });
    assert.equal(changed.response.status, 200);
    const blocked = await post(f.owner, '/api/imports/' + p.body.importId + '/commit'); assert.equal(blocked.body.error_code, 'import_store_scope_changed');
    assert.equal(f.app.repository.snapshot().orders.length, 0);
    const fresh = await post(f.owner, '/api/assistant/orders/preview', { store_id: store, content: csv }); await post(f.owner, '/api/imports/' + fresh.body.importId + '/commit');
    const conflict = await post(f.owner, '/api/assistant/orders/preview', { store_id: store, content: csv.replace('180.25', '190.25') });
    assert.equal(conflict.response.status, 422); assert.ok(conflict.body.rows[0].errors.includes('order_conflict_use_advanced_correction'));
    assert.equal(f.app.repository.snapshot().orders.length, 1);
  } finally { await f.close(); }
});

test('assistant: two workers claim once; facts changed during a live call discard its result', async () => {
  const f = await fixture(); let calls = 0, release: (() => void) | undefined;
  const entered = new Promise<void>(resolve => { release = resolve; });
  let respond: (() => void) | undefined;
  const server = http.createServer(async (req, res) => {
    for await (const _ of req) { /* consume synthetic request */ }
    calls += 1; release!(); await new Promise<void>(resolve => { respond = resolve; });
    res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ variants: [{ locale: 'en', title: 'A break', caption: 'Synthetic Tea · BDT 100.00.', cta: 'Visit' }] }) } }] }));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await post(f.owner, '/api/assistant/model', { store_id: store, mode: 'compatible', baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, model: 'synthetic-model' });
    const t = await f.create(); await post(f.owner, `/api/work-tasks/${t.id}/generate`, { version: t.version, request_key: randomUUID() });
    const a = processWorkTasksOnce(f.app.repository, f.app.config); await entered;
    const peer = new JsonRepository(f.app.config.dataFile, 'test'); await peer.load(); assert.equal(await processWorkTasksOnce(peer, f.app.config), 0);
    await post(f.owner, '/api/assistant/products', { store_id: store, product_id: f.productId, name: 'Synthetic Tea', price: '120.00' });
    respond!(); await a;
    const result = await f.get(t.id); assert.equal(calls, 1); assert.equal(result.status, 'failed'); assert.equal(result.error, 'facts_changed_during_generation'); assert.equal(result.revision, null);
  } finally { respond?.(); server.closeAllConnections(); await new Promise<void>(r => server.close(() => r())); await f.close(); }
});

test('assistant: analysis freezes program-calculated metrics and prevents editing them through either API', async () => {
  const f = await fixture(); try {
    const csv = 'order_id,paid_at,amount\nsynthetic-metric,2026-10-01T08:00:00+06:00,180.25';
    const p = await post(f.owner, '/api/assistant/orders/preview', { store_id: store, content: csv }); await post(f.owner, '/api/imports/' + p.body.importId + '/commit');
    const t = await f.generate(await f.create({ kind: 'auto', goal: '分析营收下降', product_ids: [] }));
    assert.equal(t.kind, 'analysis'); assert.equal(t.metricEvidence.netRevenueMinor, 18025); assert.equal(t.metricEvidence.orderCount, 1);
    assert.ok(t.metricEvidence.sourceRefs.includes(p.body.importId));
    const data = structuredClone(t.revision.packageData); data.variants[0].caption = 'Made up revenue: 999.00';
    const rejected = await post(f.owner, `/api/work-tasks/${t.id}/edit`, { expected_hash: t.revision.contentHash, package_data: data });
    assert.equal(rejected.body.error_code, 'analysis_summary_locked');
    const legacy = await f.owner.request('/api/content/' + t.revision.id, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expected_hash: t.revision.contentHash, package_data: data }) });
    assert.equal(legacy.body.error_code, 'analysis_summary_locked');
  } finally { await f.close(); }
});
