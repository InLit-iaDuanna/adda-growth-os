import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { startTestApp, TestClient } from '../packages/testing/src/http';
import { checkDraftText, processWorkTasksOnce } from '../packages/adapters/src/task-agent';
import { validateModelUrl } from '../packages/adapters/src/compatible-model';

const post = (c: TestClient, path: string, body: unknown = {}) => c.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const store = 'sto_demo_01';
test('audit 2026-10-28: number and offer checks also read Bengali digits and wording', () => {
  assert.throws(() => checkDraftText('৫০% ছাড় আজ', []), /unapproved_(number|offer)_in_content/);
  assert.throws(() => checkDraftText('মাত্র ২০০ টাকা', ['100.00']), /unapproved_number_in_content/);
  assert.throws(() => checkDraftText('আজ ফ্রি চা', []), /unapproved_offer_in_content/);
  assert.doesNotThrow(() => checkDraftText('দাম ১০০ টাকা', ['100.00']), 'an approved price written in Bengali digits is still the approved price');
});

test('audit 2026-10-28: hosted servers refuse loopback model addresses; local/test may use them explicitly', async () => {
  await assert.rejects(validateModelUrl('http://127.0.0.1:9/v1', true, false), /model_url_invalid/);
  assert.equal(await validateModelUrl('http://127.0.0.1:9/v1', true, true), 'http://127.0.0.1:9/v1');
});

async function owner() {
  const app = await startTestApp({ seedDemo: true }), client = new TestClient(app.baseUrl);
  await client.login('owner@demo.adda.local');
  return { app, client, close: async () => { await app.close(); await fs.rm(app.dataDir, { recursive: true, force: true }); } };
}

test('audit 2026-10-28: the daily report list shows the latest report\'s priorities, not the oldest ones', async () => {
  const f = await owner(); try {
    for (let i = 0; i < 3; i += 1) {
      const r = await post(f.client, '/api/reports/daily', { store_id: store });
      assert.equal(r.response.status, 201);
      for (const task of r.body.tasks) assert.equal((await post(f.client, `/api/control-tasks/${task.id}/complete`, { evidence: 'checked ' + i })).response.status, 200);
    }
    const latest = await post(f.client, '/api/reports/daily', { store_id: store });
    const list = (await f.client.request('/api/reports/daily?store_id=' + store)).body;
    assert.deepEqual(list.tasks.map((t: any) => t.id).sort(), latest.body.tasks.map((t: any) => t.id).sort());
    assert.ok(list.tasks.every((t: any) => t.status !== 'done'));
  } finally { await f.close(); }
});

test('audit 2026-10-28: uploading a brand guide keeps the store profile\'s brand name and cites both revisions', async () => {
  const f = await owner(); try {
    assert.equal((await post(f.client, '/api/assistant/store', { store_id: store, name: 'SYNTHETIC Tea Store', description: 'Only synthetic approved facts.', currency: 'BDT', timezone: 'Asia/Dhaka' })).response.status, 200);
    const doc = await post(f.client, '/api/brand/documents', { store_id: store, source_type: 'markdown', source_label: 'Brand guide', content: '# Voice\nWarm, short sentences.' });
    assert.equal(doc.response.status, 201, JSON.stringify(doc.body));
    const revisionId = doc.body.revision?.id || doc.body.revision_id || doc.body.item?.revisionId;
    if (revisionId) assert.ok([200, 201].includes((await post(f.client, `/api/brand/revisions/${revisionId}/approve`, {})).response.status));
    const created = await post(f.client, '/api/work-tasks', { store_id: store, goal: 'Short post for a tea break', kind: 'copy', languages: ['en'], request_key: randomUUID() });
    const task = created.body.item;
    assert.equal((await post(f.client, `/api/work-tasks/${task.id}/generate`, { request_key: randomUUID(), version: task.version })).response.status, 202);
    await processWorkTasksOnce(f.app.repository, f.app.config);
    const ready = (await f.client.request('/api/work-tasks/' + task.id)).body.item;
    assert.equal(ready.status, 'ready', ready.error);
    assert.ok(!ready.revision.packageData.needs_input.includes('brand_name'), JSON.stringify(ready.revision.packageData.needs_input));
    if (revisionId) assert.ok(ready.revision.packageData.sources.length >= 2, 'both contributing revisions are cited');
  } finally { await f.close(); }
});
