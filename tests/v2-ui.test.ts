import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { startTestApp, TestClient } from '../packages/testing/src/http';
import { commonDict } from '../apps/web/src/v2/i18n/common';
import { ownerDict } from '../apps/web/src/v2/i18n/owner';
import { opsDict } from '../apps/web/src/v2/i18n/ops';
import { surfaceDict } from '../apps/web/src/v2/i18n/surfaces';
import { mergeDicts } from '../apps/web/src/v2/document';
import { renderAssistantPage } from '../apps/web/src/v2/chat-page';
import { chatDict } from '../apps/web/src/v2/i18n/chat';
import { renderStaffPage } from '../apps/web/src/v2/staff-page';
import { renderReviewPage } from '../apps/web/src/v2/review-page';
import { renderConsumerV2 } from '../apps/web/src/v2/consumer-page';

const apps: Awaited<ReturnType<typeof startTestApp>>[] = [];
after(async () => { for (const app of apps) await app.close(); });

const all = mergeDicts(commonDict, ownerDict, opsDict, surfaceDict, chatDict);
const sourceDir = path.join(__dirname, '..', 'apps', 'web', 'src', 'v2');
const sources = readdirSync(sourceDir).filter(f => f.endsWith('.ts') || f.endsWith('.js'))
  .map(f => ({ file: f, text: readFileSync(path.join(sourceDir, f), 'utf8') }));

test('v2 i18n: every entry carries English, Chinese and Bengali with matching placeholders', () => {
  for (const [key, entry] of Object.entries(all)) {
    assert.equal(entry.length, 3, key);
    for (const text of entry) assert.ok(text.trim().length > 0, `${key} has an empty translation`);
    const vars = entry.map(text => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(','));
    assert.equal(vars[1], vars[0], `${key}: Chinese placeholders differ`);
    assert.equal(vars[2], vars[0], `${key}: Bengali placeholders differ`);
  }
});

test('v2 i18n: duplicate keys across dictionaries are rejected', () => {
  assert.throws(() => mergeDicts(commonDict, { 'shell.loading': ['a', 'b', 'c'] }), /duplicate i18n key/);
});

test('v2 i18n: every literal key referenced by the interface exists in the dictionary', () => {
  const missing: string[] = [];
  for (const { file, text } of sources) {
    if (file.startsWith('i18n')) continue;
    for (const m of text.matchAll(/\bt\('([a-z][\w.-]*[\w-])'\s*[,)]/g)) if (!(m[1] in all)) missing.push(`${file}: ${m[1]}`);
    for (const m of text.matchAll(/data-i18n(?:-ph|-aria)?="([a-z][\w.-]*)"/g)) if (!(m[1] in all)) missing.push(`${file}: ${m[1]}`);
    for (const m of text.matchAll(/toast\(t\('([\w.-]+)'\)\)|refresh\('([\w.-]+)'\)/g)) { const key = m[1] || m[2]; if (!(key in all)) missing.push(`${file}: ${key}`); }
  }
  assert.deepEqual(missing, []);
});

test('v2 pages are nonce-bound under a strict CSP and carry no inline style attributes', () => {
  for (const page of [renderAssistantPage(), renderStaffPage(), renderReviewPage(), renderConsumerV2('du-gate-demo', 'Campus', 'tok', [{ locale: 'bn', title: 't', caption: 'c', cta: 'x' }])]) {
    const nonce = /script-src 'nonce-([^']+)'/.exec(page.csp)?.[1];
    assert.ok(nonce);
    assert.match(page.csp, new RegExp(`style-src 'nonce-${nonce.replace(/[+/=]/g, c => '\\' + c)}'`));
    assert.match(page.csp, /frame-ancestors 'none'/);
    assert.match(page.csp, /object-src 'none'/);
    const executable = [...page.html.matchAll(/<script(?![^>]*type="application\/json")([^>]*)>/g)];
    assert.ok(executable.length >= 1);
    for (const [, attrs] of executable) assert.match(attrs, new RegExp(`nonce="${nonce.replace(/[+/=]/g, c => '\\' + c)}"`));
    assert.doesNotMatch(page.html, /\sstyle="/);
    assert.doesNotMatch(page.html, /\son(click|load|error|submit)=/i);
  }
});

test('v2 sources never emit inline style attributes or inline event handlers', () => {
  for (const { file, text } of sources) {
    assert.doesNotMatch(text, /\sstyle="/, file);
    assert.doesNotMatch(text, /\son(click|change|submit|input)="/i, file);
  }
});

test('v2 routes: legacy entries redirect, every surface renders with security headers', async () => {
  const app = await startTestApp({ seedDemo: true });
  apps.push(app);
  for (const legacy of ['/', '/admin']) {
    const res = await fetch(app.baseUrl + legacy, { redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/assistant');
  }
  const client = new TestClient(app.baseUrl);
  for (const surface of ['/assistant', '/staff', '/review', '/s/du-gate-demo/join']) {
    const { response, body } = await client.request(surface);
    assert.equal(response.status, 200, surface);
    assert.match(response.headers.get('content-security-policy') || '', /script-src 'nonce-/);
    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.match(body, /<script type="application\/json" id="i18n">/);
  }
});

test('v2 assistant: the conversation is the main surface, with workspace pages beside it', () => {
  const html = renderAssistantPage().html;
  for (const id of ['threads', 'msgs', 'tool', 'chat-form', 'chat-text', 'chips', 'new-chat', 'ws-nav', 'workspace']) assert.match(html, new RegExp(`id="${id}"`), id);
  assert.match(html, /O\.pages\.dashboard/, 'the dashboard page is shipped');
  assert.match(html, /O\.pages\.team/, 'the store-management page is shipped');
  assert.doesNotMatch(html, /id="mode-bar"/, 'no demo banner across the top');
  assert.doesNotMatch(html, /csv-simple/, 'orders come from the till, not CSV uploads');
  assert.doesNotMatch(html, /coming soon/i);
});

test('v2 interface copy calls the engine "Agent" and never names the underlying model product', () => {
  const leaks = Object.entries(all).filter(([, entry]) => entry.some(text => /codebuddy|deepseek|code ?body/i.test(text))).map(([key]) => key);
  assert.deepEqual(leaks, []);
});

test('v2 i18n: every Agent process step and stage has a label in all three languages', async () => {
  const { TASK_TRACE_KEYS, REPORT_TRACE_KEYS, TURN_TRACE_KEYS, TRACE_STAGES } = await import('../packages/domain/src/agent-trace');
  for (const key of [...TURN_TRACE_KEYS, ...TASK_TRACE_KEYS, ...REPORT_TRACE_KEYS]) assert.ok(('trace.step.' + key) in all, key);
  for (const stage of [...TRACE_STAGES.filter(s => s !== 'agent'), 'context', 'draft']) assert.ok(('trace.chain.' + stage) in all, 'chain ' + stage);
  for (const stage of TRACE_STAGES) assert.ok(('trace.stage.' + stage) in all, stage);
});

test('v2 i18n: every dynamically composed key family is fully translated', () => {
  const families: Record<string, string[]> = {
    'status.': ['draft', 'queued', 'running', 'failed', 'needs_local_review', 'pending_approval', 'approved', 'exported', 'rejected', 'stale', 'verified', 'provisional', 'missing', 'done', 'open', 'closed', 'cancelled', 'archived', 'needs_input', 'completed', 'blocked', 'in_progress', 'escalated', 'resolved', 'urgent', 'committed', 'preview', 'manual_task', 'sent'],
    'kind.': ['auto', 'copy', 'plan', 'analysis'], 'task.kindLabel.': ['copy', 'plan', 'analysis'],
    'loc.': ['en', 'zh-CN', 'bn'], 'loc.short.': ['en', 'zh-CN', 'bn'], 'lang.': ['en', 'zh-CN', 'bn'],
    'role.': ['OWNER', 'GROWTH_MANAGER', 'STORE_MANAGER', 'LOCAL_REVIEWER', 'ANALYST', 'CASHIER', 'PLATFORM_OPERATOR'],
    'nav.': ['today', 'tasks', 'metrics', 'approvals', 'content', 'campus', 'members', 'reviews', 'settings'], 'nav.group.': ['today', 'ops', 'store'],
    'cr.filter.': ['all', 'pending', 'approved', 'draft'], 'cp.kind.': ['club', 'organization', 'koc', 'other'],
    'cp.stage.': ['identified', 'verified', 'invited', 'agreed', 'active', 'reviewed', 'paused', 'closed'],
    'mb.rule.': ['registered_unpurchased', 'first_purchase_no_second', 'inactive_14d', 'event_participant', 'marketing_opt_in'],
    'vc.source.': ['manual', 'google', 'facebook', 'whatsapp'], 'met.kind.': ['orders', 'refunds', 'members'],
    'set.format.': ['form', 'markdown', 'txt'], 'set.mode.': ['template', 'compatible', 'codebuddy'],
    'ov.miss.': ['orders_not_imported', 'source_watermark_not_confirmed', 'store_sources_incomplete'],
    'vc.kind.': ['human_review', 'manual_reply', 'safety_escalation'], 'set.rights.': ['approved', 'unknown', 'expired', 'rejected'], 'set.use.': ['organic_social', 'paid_ads', 'in_store'],
    'task.need.': ['approved_product', 'price', 'brand_name', 'approved_brand_facts', 'approved_asset'],
    'nav.ws.': ['chat', 'dashboard', 'tasks', 'members', 'reviews', 'settings', 'team'],
    'chat.tool.': ['dashboard', 'analysis', 'tasks', 'members', 'reviews', 'settings', 'team'], 'dash.tab.': ['live', 'analysis', 'sim'],
    'trace.decision.': ['none', 'brief', 'open_tool', 'create_task', 'revise_task'],
    'trace.used.': ['store', 'brand', 'menu', 'business', 'today', 'trend', 'compare', 'products', 'orders', 'work', 'customers', 'campus', 'connections', 'thread'],
    'sim.scenario.': ['weekday', 'weekend', 'exam_week', 'rainy', 'campus_event'], 'sim.backfill.': ['0', '1', '7', '14'],
    'sim.status.': ['planning', 'running', 'stopped', 'failed'], 'data.kind.': ['push_api', 'simulator'], 'data.status.': ['active', 'revoked'],
    'team.can.': ['chat', 'dashboard', 'drafts', 'approve', 'members', 'till', 'menu', 'team', 'settings', 'review']
  };
  const missing = Object.entries(families).flatMap(([prefix, values]) => values.map(v => prefix + v)).filter(key => !(key in all));
  assert.deepEqual(missing, []);
});

test('attested publication links accept only plain http(s) URLs', async () => {
  const { unifiedFixture, post } = await import('./unified-fixture');
  const f = await unifiedFixture();
  try {
    const detail = await f.owner.request(`/api/content/${f.revisionId}`);
    assert.equal((await post(f.owner, `/api/content/${f.revisionId}/review-bn`, { decision: 'reviewed', expected_hash: detail.body.item.content_hash })).response.status, 200);
    const submitted = await post(f.owner, '/api/content/submit', { revision_id: f.revisionId });
    assert.equal(submitted.response.status, 201);
    assert.equal((await post(f.owner, `/api/approvals/${submitted.body.approval.id}/approve`)).response.status, 200);
    const exported = await post(f.owner, '/api/content/export', { revision_id: f.revisionId });
    assert.equal(exported.response.status, 200);
    const intentId = exported.body.intent.id;
    for (const bad of ['javascript:alert(1)', 'https://user:pass@example.com/p', 'ftp://example.com/x']) {
      const r = await post(f.owner, `/api/publications/${intentId}/attest`, { evidence_url: bad });
      assert.equal(r.response.status, 400, bad);
      assert.equal(r.body.error_code, 'publication_url_invalid');
    }
    assert.equal((await post(f.owner, `/api/publications/${intentId}/attest`, { evidence_url: 'https://example.com/post/1' })).response.status, 200);
  } finally { await f.close(); }
});

test('hosted demos can hide the one-click demo sign-in after rotating passwords', async () => {
  const shown = await startTestApp({ seedDemo: true, mode: 'demo' });
  const hidden = await startTestApp({ seedDemo: true, mode: 'demo', config: { hideDemoLogin: true } });
  apps.push(shown, hidden);
  const a = await new TestClient(shown.baseUrl).request('/api/healthz');
  const b = await new TestClient(hidden.baseUrl).request('/api/healthz');
  assert.equal(a.body.demo, true); assert.equal(a.body.demo_login, true);
  assert.equal(b.body.demo, true); assert.equal(b.body.demo_login, false);
});
