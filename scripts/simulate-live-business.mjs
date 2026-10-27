/**
 * Run a real, local-only ADDA business simulation against a running demo
 * server. The server must already be configured with the CodeBuddy provider
 * (CLI or Web ACP). This script never uses a fake provider and never calls an
 * external delivery connector.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const baseUrl = process.env.ADDA_DEMO_URL || 'http://127.0.0.1:3000';
const reportDir = path.resolve(process.cwd(), 'artifacts/ai-business-simulation-2026-09-30');
const reportPath = path.join(reportDir, 'report.json');
const startedAt = new Date().toISOString();
const steps = [];
const report = {
  started_at: startedAt,
  base_url: baseUrl,
  synthetic_only: true,
  external_writes: false,
  status: 'running',
  steps,
  blockers: ['local demo only; no customer data, no live channel delivery, no production readiness'],
};

const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

async function saveReport() {
  await fs.mkdir(reportDir, { recursive: true });
  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
}

function assertCondition(condition, message, details = {}) {
  if (!condition) {
    const error = new Error(message);
    error.details = details;
    throw error;
  }
}

async function request(context, requestPath, { method = 'GET', body } = {}) {
  const headers = {};
  if (context?.cookie) headers.cookie = context.cookie;
  if (context?.csrf && method !== 'GET') headers['x-csrf-token'] = context.csrf;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const started = Date.now();
  const response = await fetch(new URL(requestPath, baseUrl), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let payload = null;
  try { payload = text ? JSON.parse(text) : null; } catch { payload = { raw: text.slice(0, 500) }; }
  return { status: response.status, payload, elapsed_ms: Date.now() - started, setCookie: response.headers.get('set-cookie') || '' };
}

async function login(email) {
  const response = await request({}, '/api/auth/login', { method: 'POST', body: { email, password: 'demo-only-password' } });
  assertCondition(response.status === 200, `${email} login failed`, { status: response.status, payload: response.payload });
  const cookie = response.setCookie.split(';')[0];
  assertCondition(cookie.startsWith('adda_session='), `${email} session cookie missing`);
  return { cookie, csrf: response.payload.csrf_token, role: response.payload.actor?.role, user_id: response.payload.user?.id };
}

function record(name, response, summary = {}) {
  const item = { name, http_status: response.status, elapsed_ms: response.elapsed_ms, ...summary };
  if (response.payload?.error_code) item.error_code = response.payload.error_code;
  steps.push(item);
  return response;
}

async function run() {
  try {
    const health = record('healthz', await request({}, '/api/healthz'), {});
    const ai = health.payload?.connectors?.ai;
    assertCondition(health.status === 200 && health.payload?.demo === true, 'demo_health_required', { health: health.payload });
    assertCondition(ai?.external_call === true && String(ai?.provider || '').startsWith('codebuddy-'), 'live_codebuddy_required', { ai });
    report.provider = ai;

    const owner = await login('owner@demo.adda.local');
    report.owner_role = owner.role;
    const campaignsResponse = record('list_campaigns', await request(owner, '/api/campaigns?store_id=sto_demo_01'));
    assertCondition(campaignsResponse.status === 200, 'campaigns_read_failed', { payload: campaignsResponse.payload });
    const campaign = campaignsResponse.payload.items?.find((item) => item.status === 'approved' && item.product_ids?.length && item.asset_ids?.length);
    assertCondition(campaign, 'approved_synthetic_campaign_required');

    const generation = record('live_content_generate', await request(owner, '/api/content/generate?store_id=sto_demo_01', {
      method: 'POST',
      body: {
        campaign_id: campaign.id,
        channel: 'manual',
        content_pillar: 'Campus Adda',
        target_metric: 'qualified_order_count',
        product_ids: campaign.product_ids,
        asset_ids: campaign.asset_ids,
      },
    }), {});
    assertCondition(generation.status === 201, 'live_content_generation_failed', { payload: generation.payload });
    const revisionId = generation.payload.revision?.id;
    assertCondition(typeof revisionId === 'string', 'content_revision_missing');
    report.content = {
      campaign_id: campaign.id,
      brief_id: generation.payload.brief?.id,
      revision_id: revisionId,
      revision_status: generation.payload.revision.status,
      needs_input: generation.payload.revision.needs_input,
      provider: generation.payload.provider,
    };

    const detail = record('live_content_contract', await request(owner, `/api/content/${revisionId}`));
    const packageData = detail.payload?.package || {};
    const variants = Array.isArray(packageData.variants) ? packageData.variants : [];
    const requiredLocales = ['zh-CN', 'en', 'bn'];
    assertCondition(detail.status === 200, 'content_detail_read_failed');
    assertCondition(requiredLocales.every((locale) => variants.some((item) => item.locale === locale)), 'content_locales_missing');
    assertCondition(variants.every((item) => [item.title, item.caption, item.subtitle_srt, item.cta].every((value) => typeof value === 'string' && value.trim())), 'content_text_field_missing');
    assertCondition(variants.find((item) => item.locale === 'bn')?.review_status === 'needs_local_review', 'bn_review_gate_missing');
    assertCondition(Array.isArray(packageData.sources) && packageData.sources.length > 0, 'content_sources_missing');
    steps[steps.length - 1].summary = {
      revision_id: revisionId,
      locales: variants.map((item) => ({ locale: item.locale, review_status: item.review_status })),
      shot_count: packageData.shot_list?.length || 0,
      source_count: packageData.sources.length,
      package_hash: digest(packageData),
    };

    const reviewer = await login('reviewer@demo.adda.local');
    const reviewed = record('bn_local_review', await request(reviewer, `/api/content/${revisionId}/review-bn`, { method: 'POST', body: { decision: 'reviewed' } }));
    assertCondition(reviewed.status === 200, 'bn_review_failed', { payload: reviewed.payload });

    const submitted = record('content_submit', await request(owner, '/api/content/submit', { method: 'POST', body: { revision_id: revisionId } }));
    assertCondition(submitted.status === 201, 'content_submit_failed', { payload: submitted.payload });
    const approvalId = submitted.payload.approval?.id;
    assertCondition(typeof approvalId === 'string', 'content_approval_missing');

    const approved = record('content_approve', await request(owner, `/api/approvals/${approvalId}/approve`, { method: 'POST', body: {} }));
    assertCondition(approved.status === 200 && approved.payload.approval?.status === 'approved', 'content_approve_failed', { payload: approved.payload });

    const exported = record('manual_export', await request(owner, '/api/content/export', { method: 'POST', body: { revision_id: revisionId } }));
    assertCondition(exported.status === 200 && exported.payload.status === 'manual_ready' && exported.payload.published === false, 'manual_export_guard_failed', { payload: exported.payload });
    report.content.approval_id = approvalId;
    report.content.publication_intent_id = exported.payload.intent?.id;
    report.content.publication_status = exported.payload.intent?.status;
    report.content.published = exported.payload.published;

    const control = record('live_growth_analysis', await request(owner, '/api/control/route?store_id=sto_demo_01', {
      method: 'POST',
      body: {
        skill: 'growth_analyst',
        prompt: '检查当前合成门店的合格订单指标，只给出只读观察、缺失输入和下一步人工动作，不创建任务、不发送消息。',
        store_id: 'sto_demo_01',
        allowed_tools: ['metric_query'],
        metric_queries: [{ metricKey: 'qualified_order_count' }],
      },
    }), {});
    assertCondition(control.status === 200, 'live_growth_analysis_failed', { payload: control.payload });
    const result = control.payload.result || {};
    assertCondition(result.status === 'needs_input' || result.status === 'completed', 'growth_result_status_invalid');
    assertCondition(Array.isArray(result.metricEvidence) && result.metricEvidence.length === 1, 'growth_metric_evidence_missing');
    report.analysis = {
      status: result.status,
      model: control.payload.model,
      metric_evidence: result.metricEvidence.map((item) => ({ metricKey: item.metricKey, value: item.value, quality: item.quality, missingReason: item.missingReason, sourceRefs: item.sourceRefs })),
      needs_input: result.needsInput || [],
      proposed_action_count: result.proposedActions?.length || 0,
    };

    report.status = 'passed';
    report.completed_at = new Date().toISOString();
    await saveReport();
    console.log(JSON.stringify({ report: reportPath, status: report.status, content_revision_id: revisionId, publication_status: report.content.publication_status, analysis_status: report.analysis.status }));
  } catch (error) {
    report.status = 'failed';
    report.failed_at = new Date().toISOString();
    report.failure = { message: error instanceof Error ? error.message : String(error), details: error?.details || null };
    await saveReport();
    console.error(JSON.stringify({ report: reportPath, status: report.status, failure: report.failure }));
    process.exitCode = 1;
  }
}

await run();
