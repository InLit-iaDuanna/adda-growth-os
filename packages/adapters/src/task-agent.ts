import { randomUUID } from 'node:crypto';
import type { AppConfig } from './config';
import { JsonRepository } from '../../db/src/repository';
import type { DatabaseState, ActorContext } from '../../domain/src/types';
import type { WorkTask } from '../../domain/src/work-tasks';
import type { ContentPackageData } from '../../domain/src/content';
import { contentStatusAfterPackage, validateContentPackage } from '../../domain/src/content';
import { generateDeterministicContent } from '../../domain/src/content-provider';
import { captureContentFacts, contentDigest } from '../../domain/src/content-policy';
import { hasPermission } from '../../domain/src/auth';
import { calculateMetrics } from '../../domain/src/metric-service';
import { activeDuring, DomainError, requireCondition } from '../../domain/src/validation';
import { callCompatibleModel } from './compatible-model';
import { runCodeBuddyRole } from './codebuddy';
import { failTrace, queuedTaskTrace, setStep, type TraceStep } from '../../domain/src/agent-trace';

function taskActor(state: DatabaseState, task: WorkTask): ActorContext | null {
  const membership = state.memberships.find(m => m.userId === task.createdBy && m.tenantId === task.tenantId && !m.revokedAt && m.storeIds.includes(task.storeId));
  const actor = membership && { userId: membership.userId, tenantId: membership.tenantId, storeIds: [task.storeId], role: membership.role, sessionId: 'task-worker' };
  return actor && hasPermission(actor, 'campaign:create') && state.users.some(u => u.id === actor.userId && u.status === 'active') && state.tenants.some(t => t.id === actor.tenantId && t.status === 'active') && state.stores.some(s => s.id === task.storeId && s.status === 'active') ? actor : null;
}

export function taskDraftInput(state: DatabaseState, task: WorkTask) {
  const now = new Date().toISOString();
  // Every applicable brand document contributes its latest approved revision; newer facts win per key.
  // Uploading a brand guide therefore never hides the store profile's brand name, and each contributing
  // revision is cited as a source so the content fact checks still bind to it.
  const latestByDocument = new Map<string, DatabaseState['brandRevisions'][number]>();
  for (const r of state.brandRevisions) {
    if (r.tenantId !== task.tenantId || r.status !== 'approved' || !activeDuring(now, r.effectiveFrom, r.effectiveTo)) continue;
    if (!state.brandDocuments.some(d => d.id === r.documentId && (!d.storeId || d.storeId === task.storeId))) continue;
    const current = latestByDocument.get(r.documentId);
    if (!current || r.createdAt >= current.createdAt) latestByDocument.set(r.documentId, r);
  }
  const revisions = [...latestByDocument.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const brand = revisions[0];
  const byKey = new Map<string, DatabaseState['brandFacts'][number]>();
  for (const r of revisions) for (const f of state.brandFacts) if (f.revisionId === r.id && f.status === 'approved' && !byKey.has(f.key)) byKey.set(f.key, f);
  const facts = [...byKey.values()];
  const extraSources = revisions.slice(1).filter(r => facts.some(f => f.revisionId === r.id)).map(r => ({ revisionId: r.id, excerpt: facts.filter(f => f.revisionId === r.id).map(f => `${f.key}: ${f.value}`).join('; ') }));
  const productRefs = task.productIds.map(id => {
    const p = state.products.find(p => p.id === id && p.storeId === task.storeId && p.tenantId === task.tenantId);
    const price = p && state.priceVersions.find(v => v.id === p.currentPriceVersionId && v.status === 'approved' && activeDuring(now, v.validFrom, v.validTo));
    return { id, name: p ? p.names.en || p.names['zh-CN'] || Object.values(p.names)[0] || p.externalSku : '', priceMinor: price?.amountMinor ?? null, currency: price?.currency || state.stores.find(s => s.id === task.storeId)?.currency || '' };
  });
  const brandName = facts.find(f => ['sub_brand', 'product_brand', 'brand_name'].includes(f.key))?.value || '';
  return { briefId: randomUUID(), campaignId: task.campaignId, brandRevisionId: brand?.id || 'missing', brandName, productRefs, channel: 'manual', contentPillar: task.kind === 'plan' ? '活动方案' : task.kind === 'analysis' ? '经营分析' : '营销文案', targetMetric: 'qualified_order_count', sourceLinkId: task.sourceLinkId, sourceExcerpt: facts.filter(f => f.revisionId === brand?.id).map(f => `${f.key}: ${f.value}`).join('; ') || facts.map(f => `${f.key}: ${f.value}`).join('; ') || '没有已批准品牌资料', extraSources, hasApprovedAssets: false, languages: task.languages, format: 'text' as const, goal: task.goal };
}

const BENGALI_ZERO = 0x09e6;
/** Bengali digits are figures too; normalise them so a price written as ১০০ is checked like 100. */
const asciiDigits = (text: string) => text.replace(/[\u09e6-\u09ef]/g, d => String(d.charCodeAt(0) - BENGALI_ZERO));
const OFFER_WORDS = /(\d\s*[%％٪]|free\s+(cup|drink)|discount|免费|打折|折扣|ছাড়|ফ্রি|বিনামূল্যে|ডিসকাউন্ট)/i;

/** Every figure must be an approved one and no offer may appear unless approved terms exist. */
/** content_writer's schema rejects unknown fields, so the example contract omits the package-only ones. */
function contractFields(data: ContentPackageData) {
  const { languages: _languages, format: _format, ...rest } = data as ContentPackageData & { languages?: unknown; format?: unknown };
  return rest;
}

export function checkDraftText(raw: string, allowedNumbers: string[]) {
  const text = asciiDigits(raw);
  const numbers = text.match(/\d+(?:\.\d+)?/g) || [];
  const canonical = (value: string) => {
    const [whole, fraction = ''] = value.split('.');
    const decimal = fraction.replace(/0+$/, '');
    return (whole.replace(/^0+(?=\d)/, '') || '0') + (decimal ? '.' + decimal : '');
  };
  const approved = new Set(allowedNumbers.map(canonical));
  requireCondition(numbers.every(n => approved.has(canonical(n))), 'unapproved_number_in_content', 422);
  requireCondition(!OFFER_WORDS.test(text), 'unapproved_offer_in_content', 422);
}

export function validateTaskDraft(data: ContentPackageData, allowedNumbers: string[]) {
  requireCondition(!validateContentPackage(data).length, 'model_schema_invalid', 422);
  checkDraftText(data.variants.map(v => `${v.title}\n${v.caption}\n${v.cta}`).join('\n'), allowedNumbers);
}

/** A generation may use the whole model timeout plus time to validate and commit. */
export const taskLeaseMs = (config: AppConfig) => config.codebuddyTimeoutMs + 30_000;

export async function processWorkTasksOnce(repository: JsonRepository, config: AppConfig): Promise<number> {
  const peek = await repository.load();
  if (!(peek.workTasks || []).some(t => t.status === 'queued' || (t.status === 'running' && (!t.deadline || Date.parse(t.deadline) < Date.now())))) return 0;
  const claim = await repository.mutate(state => {
    state.workTasks ??= [];
    for (const task of state.workTasks) if (task.status === 'running' && (!task.deadline || Date.parse(task.deadline) < Date.now())) { task.status = 'failed'; task.error = 'generation_interrupted'; task.lease = null; task.updatedAt = new Date().toISOString(); task.trace = failTrace(task.trace || [], 'generation_interrupted', task.updatedAt); }
    const task = state.workTasks.find(t => t.status === 'queued');
    if (!task) return null;
    const leaseSeconds = Math.round(taskLeaseMs(config) / 1000);
    task.status = 'running'; task.lease = randomUUID(); task.deadline = new Date(Date.now() + leaseSeconds * 1000).toISOString(); task.updatedAt = new Date().toISOString();
    task.trace = setStep(task.trace?.length ? task.trace : queuedTaskTrace(task, task.updatedAt), 'guard.queue', 'done', { lease_seconds: leaseSeconds }, task.updatedAt);
    return { task: structuredClone(task), state: structuredClone(state) };
  });
  if (!claim) return 0;
  const { task, state } = claim;
  let trace: TraceStep[] = task.trace || [];
  // Progress is written only by the current lease holder, so a stale worker can never overwrite a newer run.
  const saveTrace = () => repository.mutate(current => { const t = current.workTasks?.find(t => t.id === task.id); if (t && t.lease === task.lease && t.status === 'running') t.trace = trace; });
  try {
    const actor = taskActor(state, task); requireCondition(actor, 'task_permission_revoked', 403);
    trace = setStep(trace, 'guard.permission', 'done', { role: actor.role });
    const input = taskDraftInput(state, task);
    const factCount = state.brandFacts.filter(f => f.revisionId === input.brandRevisionId && f.status === 'approved').length;
    trace = setStep(trace, 'facts.brand', input.brandRevisionId === 'missing' ? 'need' : 'done', { facts: factCount });
    const priced = input.productRefs.filter(p => p.priceMinor !== null).length;
    trace = setStep(trace, 'facts.products', input.productRefs.length && priced === input.productRefs.length ? 'done' : 'need', { products: input.productRefs.length, priced });
    const draft = generateDeterministicContent(input, task.instruction);
    requireCondition(draft.ok && draft.packageData, draft.errorCode || 'generation_failed', 422);
    let data = draft.packageData;
    if (input.brandRevisionId === 'missing') { data.needs_input.push('approved_brand_facts'); data.sources = []; }
    else for (const extra of input.extraSources) data.sources.push({ source_id: extra.revisionId, revision_id: extra.revisionId, kind: 'brand_fact', excerpt: extra.excerpt });
    const metrics = task.kind === 'analysis' ? calculateMetrics(state, actor, task.storeId, new Date().toISOString()) : null;
    if (metrics) trace = setStep(trace, 'facts.metrics', metrics.freshness.quality === 'missing' ? 'need' : 'done', { quality: metrics.freshness.quality });
    const allowedNumbers = input.productRefs.filter(p => p.priceMinor !== null).map(p => (p.priceMinor! / 100).toFixed(2));
    allowedNumbers.push(...(([input.brandName, input.sourceExcerpt, ...input.extraSources.map(e => e.excerpt), ...input.productRefs.map(p => p.name)].join(' ').match(/\d+(?:\.\d+)?/g)) || []));
    if (task.kind === 'plan') for (const v of data.variants) { v.title = v.locale === 'en' ? 'Event plan draft' : v.locale === 'bn' ? 'অনুষ্ঠানের খসড়া পরিকল্পনা' : '活动方案草稿'; v.caption += v.locale === 'en' ? '\n\nBefore publishing: confirm the audience and dates; choose the approved product; check store capacity; prepare the copy; record the actual post; review verified orders after importing POS data.' : v.locale === 'bn' ? '\n\nপ্রকাশের আগে: লক্ষ্য ও তারিখ নিশ্চিত করুন; অনুমোদিত পণ্য বাছুন; দোকানের সক্ষমতা যাচাই করুন; খসড়া প্রস্তুত করুন; পোস্টের লিংক সংরক্ষণ করুন; POS তথ্য আমদানির পর ফলাফল পর্যালোচনা করুন।' : '\n\n执行清单：确认对象和日期；选择已批准商品；确认接待能力；准备文案；人工发布并回填地址；导入 POS 后复盘。预算和优惠未确认，暂不安排支出。'; }
    if (metrics) {
      data.needs_input = data.needs_input.filter(n => !['approved_product', 'price'].includes(n));
      const money = (Number(metrics.bundle.summary.net_revenue_minor) / 100).toFixed(2), count = String(metrics.bundle.summary.qualified_order_count);
      allowedNumbers.push(money, count);
      for (const v of data.variants) { v.title = v.locale === 'en' ? 'Observed business data' : v.locale === 'bn' ? 'ব্যবসার তথ্য' : '经营数据检查'; v.caption = metrics.freshness.quality === 'missing' ? (v.locale === 'en' ? 'No imported orders are available. Import and verify POS orders before assessing revenue. No decline or improvement can be concluded.' : v.locale === 'bn' ? 'এখনও কোনো অর্ডার আমদানি করা হয়নি। আয় মূল্যায়নের আগে POS অর্ডার আমদানি ও যাচাই করুন। তথ্যের অভাবে আয় কমেছে বা বেড়েছে বলা যায় না।' : '尚无可用订单。请先导入并核对 POS 数据，目前无法判断营收下降或增长。') : (v.locale === 'en' ? `Observed net receipts: ${money}. Qualified orders: ${count}. This is cumulative observed data, not today's revenue. A comparable period is required to assess a decline.` : v.locale === 'bn' ? `পর্যবেক্ষিত নিট প্রাপ্তি: ${money}। যোগ্য অর্ডার: ${count}। এটি আমদানি করা মোট তথ্য, আজকের আয় নয়। পরিবর্তন বিচার করতে তুলনাযোগ্য সময়ের তথ্য প্রয়োজন।` : `已观测净实收 ${money}，合格订单 ${count}。这是累计已观测数据。判断下降还需可比期间和完整性说明。`); }
      data.operator_notes_zh = '经营数字由原工程指标服务计算，包含退款调整。来源完整度：' + metrics.freshness.quality + '。需要可比期间才能判断变化；不生成虚构改善幅度。';
    }
    const settings = state.taskModelSettings?.find(s => s.tenantId === task.tenantId && s.storeId === task.storeId);
    const authoritativeAnalysis = metrics ? structuredClone(data) : null;
    let provider = 'template';
    const live = settings?.mode === 'compatible' || settings?.mode === 'codebuddy' || (!settings && config.aiProvider === 'codebuddy_cli');
    const hasPrevious = !!state.contentRevisions.find(r => r.id === task.revisionId);
    // Draft numbers count generations: task.version starts at 1 and each queued generation increments it.
    if (hasPrevious) trace = setStep(trace, 'facts.previous', 'done', { version: task.version - 2 });
    trace = setStep(trace, 'agent.draft', 'running', { engine: live ? 'agent' : 'template' });
    await saveTrace();
    const draftStarted = Date.now();
    if (live) {
      const previous = state.contentRevisions.find(r => r.id === task.revisionId)?.packageData;
      const prompt = JSON.stringify({ task: { kind: task.kind, goal: task.goal, latest_instruction: task.instruction, languages: task.languages }, approved_facts: { brand: input.brandName, products: input.productRefs.map(p => ({ ...p, formattedPrice: p.priceMinor === null ? null : `${p.currency} ${(p.priceMinor / 100).toFixed(2)}` })), facts: input.sourceExcerpt }, metrics: metrics ? { netRevenueMinor: metrics.bundle.summary.net_revenue_minor, qualifiedOrderCount: metrics.bundle.summary.qualified_order_count, quality: metrics.freshness.quality, sourceRefs: metrics.sourceRefs } : null, previous_draft: previous || null, output_contract: { ...contractFields(data), variants: task.languages.map(locale => ({ locale, title: 'nonempty string', caption: 'nonempty string', cta: 'nonempty string' })), operator_notes_zh: 'Chinese editing/next step notes; unknown facts remain missing' }, constraints: 'Exact requested languages, no images required, no discounts/free products without approved terms. Respond to the latest revision instruction. Only approved prices may appear; display prices using formattedPrice, never print the raw priceMinor storage value as a retail price. Do not invent dates or metrics. For analysis tasks, output qualitative hypotheses and next steps without any numbers; the server appends the authoritative numeric summary.' });
      let raw: any;
      if (settings?.mode === 'compatible') { raw = await callCompatibleModel(settings, config.sessionSecret, prompt, !!config.allowLoopbackModel); provider = 'compatible:' + settings.model; }
      else { const live = await runCodeBuddyRole(config, { role: 'content_writer', conversationId: `task-${task.id}-${task.version}`, prompt }); if (!live.ok) console.error(JSON.stringify({ service: 'adda-worker', event: 'codebuddy_failed', task_id: task.id, error_code: live.errorCode, elapsed_ms: live.elapsedMs }));
        requireCondition(live.ok || live.errorCode !== 'auth_required', 'agent_login_required', 503);
        requireCondition(live.ok, 'codebuddy_provider_failed', 503); raw = live.value; provider = 'codebuddy:' + config.codebuddyModel; }
      requireCondition(raw && Array.isArray(raw.variants) && raw.variants.length === task.languages.length && raw.variants.every((v: any) => v && task.languages.includes(v.locale)), 'model_schema_invalid', 422);
      data = { ...data, variants: raw.variants.map((v: any) => ({ locale: v.locale, title: v.title, caption: v.caption, cta: v.cta, subtitle_srt: '', review_status: v.locale === 'bn' ? 'needs_local_review' : 'draft', reviewer_id: null })), operator_notes_zh: typeof raw.operator_notes_zh === 'string' ? raw.operator_notes_zh : data.operator_notes_zh };
      if (authoritativeAnalysis) {
        validateTaskDraft(data, []);
        for (const v of data.variants) v.caption = authoritativeAnalysis.variants.find(a => a.locale === v.locale)!.caption + '\n\n' + (v.locale === 'en' ? 'Draft suggestions (hypotheses):\n' : v.locale === 'bn' ? 'খসড়া পরামর্শ (অনুমান):\n' : '建议草稿（假设）：\n') + v.caption;
        data.operator_notes_zh = authoritativeAnalysis.operator_notes_zh;
      }
    }
    trace = setStep(trace, 'agent.draft', 'done', { engine: live ? 'agent' : 'template' }, undefined, Date.now() - draftStarted);
    validateTaskDraft(data, allowedNumbers);
    const draftText = data.variants.map(v => `${v.title}\n${v.caption}\n${v.cta}`).join('\n');
    trace = setStep(trace, 'check.schema', 'done', { variants: data.variants.length });
    trace = setStep(trace, 'check.numbers', 'done', { found: (asciiDigits(draftText).match(/\d+(?:\.\d+)?/g) || []).length, allowed: allowedNumbers.length });
    trace = setStep(trace, 'check.offers', 'done');
    trace = setStep(trace, 'check.languages', task.languages.includes('bn') ? 'need' : 'done', { languages: task.languages.join(','), bn_review: task.languages.includes('bn') });
    const brief = { id: input.briefId, tenantId: task.tenantId, storeId: task.storeId, campaignId: task.campaignId, targetMetric: input.targetMetric, contentPillar: input.contentPillar, channel: input.channel, productIds: task.productIds, assetIds: [], sourceLinkId: task.sourceLinkId, languages: task.languages, format: 'text' as const, instruction: task.goal, createdBy: task.createdBy, createdAt: new Date().toISOString() };
    const facts = captureContentFacts(state, brief, data);
    await repository.mutate(current => {
      const t = current.workTasks?.find(t => t.id === task.id);
      if (!t || t.lease !== task.lease || t.version !== task.version || t.status !== 'running') return;
      requireCondition(taskActor(current, t), 'task_permission_revoked', 403);
      requireCondition(Date.parse(t.deadline!) > Date.now(), 'model_timeout', 503);
      requireCondition(contentDigest(facts) === contentDigest(captureContentFacts(current, brief, data)), 'facts_changed_during_generation', 409);
      let staled = -1;
      if (t.revisionId) { const old = current.contentRevisions.find(r => r.id === t.revisionId); if (old) { staled = 0; for (const a of current.contentApprovals.filter(a => a.resourceRevisionId === old.id)) { if (a.status === 'approved' || a.status === 'stale') staled += 1; a.status = 'stale'; } /* queueing may already have marked them stale */ old.status = 'stale'; } }
      current.contentBriefs.push(brief);
      const id = randomUUID(), now = new Date().toISOString();
      current.contentRevisions.push({ id, briefId: brief.id, tenantId: task.tenantId, revision: 1, packageData: data, contentHash: contentDigest(data), generationFacts: facts, status: contentStatusAfterPackage(data), createdBy: task.createdBy, createdAt: now, updatedAt: now });
      t.revisionId = id; t.status = 'ready'; t.error = null; t.lease = null; t.provider = provider; t.updatedAt = now;
      trace = setStep(trace, 'commit.consistency', 'done', { facts: 'unchanged' }, now);
      trace = setStep(trace, 'commit.version', 'done', { version: t.version - 1, hash: contentDigest(data).slice(0, 8) }, now);
      if (staled >= 0) trace = setStep(trace, 'commit.stale', 'done', { approvals: staled }, now);
      trace = setStep(trace, 'you.confirm', 'you', undefined, now);
      t.trace = trace;
      t.metricEvidence = metrics ? { asOf: metrics.bundle.results[0]?.as_of || now, netRevenueMinor: metrics.freshness.quality === 'missing' ? null : Number(metrics.bundle.summary.net_revenue_minor), orderCount: metrics.freshness.quality === 'missing' ? null : Number(metrics.bundle.summary.qualified_order_count), quality: metrics.freshness.quality, sourceRefs: metrics.sourceRefs, summaries: authoritativeAnalysis!.variants.map(v => ({ locale: v.locale, text: v.caption })) } : undefined;
    });
  } catch (error) {
    await repository.mutate(state => { const t = state.workTasks?.find(t => t.id === task.id && t.lease === task.lease); if (t) { t.status = 'failed'; t.error = error instanceof DomainError ? error.code : 'generation_failed'; t.lease = null; t.updatedAt = new Date().toISOString(); t.trace = failTrace(trace, t.error, t.updatedAt); } });
  }
  return 1;
}
