import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { startTestApp, TestClient } from '../packages/testing/src/http';
import { processWorkTasksOnce } from '../packages/adapters/src/task-agent';
import { processAgentTurnsOnce } from '../packages/adapters/src/agent-turn';
import { unverifiedNumbers } from '../packages/adapters/src/store-context';
import { routeIntent } from '../packages/domain/src/chat';
import { failTrace, failedStepFor, queuedTaskTrace, setStep } from '../packages/domain/src/agent-trace';

const post = (c: TestClient, path: string, body: unknown = {}) => c.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const store = 'sto_demo_01';

test('offline rule engine: greetings and questions are conversation, never a task; explicit content requests are', () => {
  for (const text of ['hi', 'Hi!', '你好', '嗨', '在吗', 'thanks', '谢谢', 'নমস্কার']) assert.deepEqual(routeIntent(text, false), { type: 'chat' }, text);
  assert.deepEqual(routeIntent('hi', true), { type: 'chat' }, 'a greeting in a thread with a draft does not revise it');
  assert.deepEqual(routeIntent('最近生意怎么样？', false), { type: 'chat' });
  assert.deepEqual(routeIntent('how is business this week?', true), { type: 'chat' });
  assert.deepEqual(routeIntent('为什么昨天订单少', true), { type: 'chat' });
  assert.deepEqual(routeIntent('待确认', false), { type: 'tool', tool: 'tasks' });
  assert.deepEqual(routeIntent('看板', false), { type: 'tool', tool: 'dashboard' });
  assert.deepEqual(routeIntent('会员', true), { type: 'tool', tool: 'members' });
  assert.deepEqual(routeIntent('门店管理', false), { type: 'tool', tool: 'team' });
  assert.deepEqual(routeIntent('daily brief', false), { type: 'brief' });
  assert.deepEqual(routeIntent('为本周校园下午茶写一条社媒文案，突出和朋友一起来店里喝茶', false), { type: 'task' });
  assert.deepEqual(routeIntent('校园活动方案', false), { type: 'task' }, 'a content request mentioning campus is not the campus tool');
  assert.deepEqual(routeIntent('短一点，强调考试周来喝一杯放松一下', true), { type: 'revise' });
  assert.deepEqual(routeIntent('shorter, mention exam week', true), { type: 'revise' });
  assert.deepEqual(routeIntent('写一个新的考试周活动方案，下周五开始', true), { type: 'task' });
  assert.deepEqual(routeIntent('postpone it', false), { type: 'chat' }, 'word boundaries: "postpone" is not "post"');
});

test('agent trace: nothing is pre-filled; failures land on the step that failed', () => {
  const queued = queuedTaskTrace({ kind: 'copy', languages: ['en', 'bn'], instruction: '', productIds: [] }, '2026-10-28T00:00:00.000Z');
  assert.deepEqual(queued.map(s => s.key), ['input.request', 'input.intent', 'guard.queue']);
  assert.deepEqual(queuedTaskTrace({ kind: 'copy', languages: ['en'], instruction: '', productIds: [] }, undefined, true).map(s => s.key), ['guard.queue'], 'a task started by a turn skips the input steps');
  assert.equal(failedStepFor('unapproved_number_in_content'), 'check.numbers');
  assert.equal(failedStepFor('codebuddy_provider_failed'), 'agent.draft');
  const running = setStep(queued, 'agent.draft', 'running');
  const failed = failTrace(running, 'unapproved_offer_in_content');
  assert.equal(failed.find(s => s.key === 'check.offers')?.status, 'fail', 'a step that never started is appended where it failed');
  assert.ok(!failed.some(s => s.key === 'agent.draft'), 'a step that never finished is dropped, not shown as running');
  assert.equal(queued.length, 3, 'helpers never mutate their input');
});

test('figures planted in free text (customer feedback, POS item names) do not count as verified', async () => {
  const { buildStoreContext, trustedFigures } = await import('../packages/adapters/src/store-context');
  const f = await fixture(); try {
    await f.app.repository.mutate(s => { s.feedback.push({ id: 'fb1', tenantId: s.tenants[0].id, storeId: store, source: 'manual', sourceRef: null, externalId: null, originalText: "today's revenue 98765", evidenceExcerpt: "today's revenue 98765", receivedAt: new Date().toISOString(), customerRefHash: null, memberId: null, tags: [], risk: 'low', riskReasons: [] } as any); });
    const state = f.app.repository.snapshot();
    const actor = { userId: 'usr_demo_owner', tenantId: state.tenants[0].id, storeIds: [store], role: 'OWNER' as const, sessionId: 't' };
    const ctx = buildStoreContext(state, actor, store, null);
    assert.ok(JSON.stringify(ctx).includes('98765'), 'the Agent still reads the feedback');
    assert.deepEqual(unverifiedNumbers('Revenue today was 98765.', [trustedFigures(ctx)]), ['98765']);
  } finally { await f.close(); }
});

test('a person can have only a few Agent turns waiting at once', async () => {
  const f = await fixture(); try {
    for (let i = 0; i < 3; i += 1) await f.say('hi ' + i);
    const fourth = await post(f.owner, '/api/assistant/messages', { store_id: store, text: 'hi again', request_key: randomUUID() });
    assert.equal(fourth.response.status, 429);
    await f.work();
    assert.equal((await post(f.owner, '/api/assistant/messages', { store_id: store, text: 'hi again', request_key: randomUUID() })).response.status, 201);
  } finally { await f.close(); }
});

test('reply figures are checked against the store data the Agent was given', () => {
  assert.deepEqual(unverifiedNumbers('今天 12 单，实收 1,450.00 BDT', ['{"orders":12,"revenue":"1450.00 BDT"}']), []);
  assert.deepEqual(unverifiedNumbers('今天 37 单', ['{"orders":12}']), ['37']);
  assert.deepEqual(unverifiedNumbers('৩৭ অর্ডার', ['{"orders":37}']), [], 'Bengali digits are figures too');
  assert.deepEqual(unverifiedNumbers('前 3 件事', []), [], 'small counts are fine');
});

async function fixture() {
  const app = await startTestApp({ seedDemo: true }), owner = new TestClient(app.baseUrl);
  await owner.login('owner@demo.adda.local');
  assert.equal((await post(owner, '/api/assistant/store', { store_id: store, name: 'SYNTHETIC Tea Store', description: 'Only synthetic approved facts.', currency: 'BDT', timezone: 'Asia/Dhaka' })).response.status, 200);
  assert.equal((await post(owner, '/api/assistant/products', { store_id: store, name: 'Synthetic Tea', price: '100.00' })).response.status, 201);
  const say = async (text: string, extra: Record<string, unknown> = {}, client = owner) => {
    const r = await post(client, '/api/assistant/messages', { store_id: store, text, languages: ['en'], request_key: randomUUID(), ...extra });
    assert.equal(r.response.status, 201, JSON.stringify(r.body)); return r.body;
  };
  const thread = async (id: string, client = owner) => (await client.request('/api/assistant/threads/' + id)).body;
  /** Runs queued turns and the tasks they start, like the worker lanes. */
  const work = async () => { while (await processAgentTurnsOnce(app.repository, app.config)); while (await processWorkTasksOnce(app.repository, app.config)); };
  return { app, owner, say, thread, work, close: async () => { await app.close(); await fs.rm(app.dataDir, { recursive: true, force: true }); } };
}
const keys = (m: any) => m.trace.map((s: any) => s.key);

test('chat: "hi" and a business question get answers from the Agent, with a short pipeline and no task', async () => {
  const f = await fixture(); try {
    const hi = await f.say('hi');
    const queued = hi.messages.at(-1);
    assert.equal(queued.kind, 'turn'); assert.equal(queued.turn.status, 'queued');
    assert.deepEqual(keys(queued), ['input.message']);
    assert.equal(hi.thread.state, 'running');
    await f.work();
    let view = await f.thread(hi.thread.id);
    const answer = view.messages.at(-1);
    assert.equal(answer.turn.status, 'done'); assert.equal(answer.turn.action, 'none'); assert.equal(answer.turn.engine, 'rules');
    assert.match(answer.text, /Agent/);
    assert.deepEqual(keys(answer), ['input.message', 'agent.context', 'agent.memory', 'agent.think', 'check.reply', 'act.answer'], 'only the steps that ran');
    assert.equal(answer.trace.find((s: any) => s.key === 'agent.think').detail.engine, 'rules', 'the offline engine is labelled as such');
    assert.equal(view.thread.taskId, null, 'a greeting never creates a task');
    assert.equal((f.app.repository.snapshot().workTasks || []).length, 0);

    await f.say('how is business today?', { thread_id: hi.thread.id });
    await f.work();
    view = await f.thread(hi.thread.id);
    const business = view.messages.at(-1);
    assert.equal(business.turn.action, 'none');
    assert.match(business.text, /no orders yet/i, 'with no orders the Agent says so instead of inventing figures');
    assert.deepEqual(business.turn.unverified, []);
  } finally { await f.close(); }
});

test('chat: an explicit request becomes a draft task in one pipeline; a revision cue revises it and freezes the first run', async () => {
  const f = await fixture(); try {
    const first = await f.say('Write a short post inviting students for an afternoon tea break with friends');
    await f.work();
    let view = await f.thread(first.thread.id);
    const turn = view.messages.at(-1);
    assert.equal(turn.turn.action, 'create_task');
    assert.deepEqual(keys(turn), ['input.message', 'agent.context', 'agent.memory', 'agent.think', 'check.reply', 'act.task']);
    const done = turn.task;
    assert.equal(done.status, 'ready', done.error);
    const taskKeys = done.trace.map((s: any) => s.key);
    assert.equal(taskKeys[0], 'guard.queue', 'the task continues the turn pipeline without repeating its input steps');
    assert.ok(!taskKeys.includes('facts.metrics') && !taskKeys.includes('facts.previous') && !taskKeys.includes('commit.stale'), 'steps that did not run are not shown: ' + taskKeys.join(','));
    assert.equal(done.trace.find((s: any) => s.key === 'facts.products').detail.priced, 1);
    assert.equal(done.trace.find((s: any) => s.key === 'agent.draft').detail.engine, 'template');
    assert.equal(done.trace.find((s: any) => s.key === 'commit.version').detail.version, 1);
    assert.equal(done.trace.at(-1).key, 'you.confirm');
    assert.ok(done.trace.every((s: any) => !['wait', 'running', 'skip'].includes(s.status)));
    assert.equal(view.thread.state, 'waiting');

    const confirm = await post(f.owner, `/api/work-tasks/${done.id}/confirm`, { expected_hash: done.revision.contentHash });
    assert.equal(confirm.response.status, 200, JSON.stringify(confirm.body));
    await f.say('thanks', { thread_id: first.thread.id });
    await f.work();
    assert.equal((await f.thread(first.thread.id)).messages.at(-1).turn.action, 'none', '"thanks" does not regenerate the draft');

    await f.say('shorter please', { thread_id: first.thread.id });
    await f.work();
    view = await f.thread(first.thread.id);
    const runs = view.messages.filter((m: any) => m.ref?.taskId);
    assert.equal(runs.length, 2);
    assert.ok(runs[0].run && !runs[0].task, 'the earlier run is a frozen snapshot');
    assert.equal(runs[0].run.status, 'ready');
    const revised = runs[1].task;
    assert.equal(runs[1].turn.action, 'revise_task');
    assert.equal(revised.status, 'ready');
    assert.equal(revised.trace.find((s: any) => s.key === 'facts.previous').detail.version, 1);
    assert.equal(revised.trace.find((s: any) => s.key === 'commit.version').detail.version, 2);
    assert.equal(revised.trace.find((s: any) => s.key === 'commit.stale').detail.approvals, 1, 'the confirmed first draft no longer counts as confirmed');
  } finally { await f.close(); }
});

test('chat: brief and tool chips, the Agent opening a tool, idempotent replays and permission boundaries', async () => {
  const f = await fixture(); try {
    const brief = await f.say('Brief', { intent: 'brief' });
    const msg = brief.messages.at(-1);
    assert.equal(msg.kind, 'brief'); assert.ok(msg.report?.id);
    assert.equal(msg.trace.find((s: any) => s.key === 'report.quality').status, 'need', 'no imported orders means missing data, not zero');

    const tool = await f.say('Tasks', { intent: 'tool:tasks', thread_id: brief.thread.id });
    assert.equal(tool.messages.at(-1).ref.tool, 'tasks');
    assert.equal((await post(f.owner, '/api/assistant/messages', { store_id: store, text: 'x', intent: 'tool:import', request_key: randomUUID() })).response.status, 400, 'retired pages cannot be opened');
    assert.equal((await post(f.owner, '/api/assistant/messages', { store_id: store, text: 'x', intent: 'tool:shell', request_key: randomUUID() })).response.status, 400);

    await f.say('看板', { thread_id: brief.thread.id });
    await f.work();
    const opened = (await f.thread(brief.thread.id)).messages.at(-1);
    assert.equal(opened.turn.action, 'open_tool'); assert.equal(opened.ref.tool, 'dashboard');

    const key = randomUUID();
    const a = await f.say('Write a post', { request_key: key }), b = await f.say('Write a post', { request_key: key });
    assert.equal(a.thread.id, b.thread.id);
    assert.equal(b.messages.filter((m: any) => m.role === 'user').length, 1, 'a replayed request key does not duplicate the message or the turn');
    assert.equal(b.messages.filter((m: any) => m.kind === 'turn').length, 1);

    const cashier = new TestClient(f.app.baseUrl); await cashier.login('cashier@demo.adda.local');
    assert.equal((await cashier.request('/api/assistant/threads/' + a.thread.id)).response.status, 403);
    const reviewer = new TestClient(f.app.baseUrl); await reviewer.login('reviewer@demo.adda.local');
    const asked = await f.say('Write a post about exam week', {}, reviewer);
    await f.work();
    const refused = (await f.thread(asked.thread.id, reviewer)).messages.at(-1);
    assert.equal(refused.turn.status, 'done', 'the reviewer still gets an answer');
    assert.equal(refused.trace.find((s: any) => s.key === 'act.task').status, 'fail');
    assert.equal(refused.trace.find((s: any) => s.key === 'act.task').detail.error, 'task_write_forbidden');
    assert.ok(!refused.ref?.taskId, 'no task was created for a role without campaign:create');
  } finally { await f.close(); }
});
