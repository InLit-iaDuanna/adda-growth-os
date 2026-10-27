import { createHmac } from 'node:crypto';
import type { ActorContext, DatabaseState } from './types';
import type { ContentLocale } from './content';
import { hasPermission } from './auth';
import { requireCondition } from './validation';
import { checkContentApproval, checkContentFacts } from './content-policy';
import type { TraceStep } from './agent-trace';

export interface WorkTask {
  id: string; tenantId: string; storeId: string; campaignId: string; sourceLinkId: string;
  requestKey: string; goal: string; kind: 'copy' | 'plan' | 'analysis'; languages: ContentLocale[]; productIds: string[];
  status: 'draft' | 'queued' | 'running' | 'ready' | 'failed'; version: number;
  revisionId: string | null; instruction: string; generationKey: string | null;
  lease: string | null; deadline: string | null; error: string | null; provider: string;
  createdBy: string; createdAt: string; updatedAt: string;
  /** Real execution steps of the current generation, written by the worker (see agent-trace.ts). */
  trace?: TraceStep[];
  metricEvidence?: { asOf: string; netRevenueMinor: number | null; orderCount: number | null; quality: string; sourceRefs: string[]; summaries: Array<{locale: ContentLocale; text: string}> };
}

export interface TaskModelSettings {
  tenantId: string; storeId: string; mode: 'template' | 'compatible' | 'codebuddy'; baseUrl: string; model: string;
  encryptedKey: string; maxTokens: number; timeoutMs: number; tokenField: 'max_tokens' | 'max_completion_tokens';
}

export function taskToken(id: string, secret: string): string {
  return createHmac('sha256', secret).update(`work-task-source:v1:${id}`).digest('base64url');
}

export function visibleTask(state: DatabaseState, actor: ActorContext, id: string): WorkTask {
  requireCondition(hasPermission(actor, 'campaign:read'), 'task_read_forbidden', 403);
  const task = (state.workTasks || []).find(t => t.id === id && t.tenantId === actor.tenantId && actor.storeIds.includes(t.storeId));
  requireCondition(task, 'not_found', 404);
  return task;
}

export function taskInput(state: DatabaseState, actor: ActorContext, body: Record<string, any>) {
  const storeId = body.store_id;
  requireCondition(typeof storeId === 'string' && actor.storeIds.includes(storeId) && state.stores.some(s => s.id === storeId && s.tenantId === actor.tenantId && s.status === 'active'), 'not_found', 404);
  requireCondition(typeof body.goal === 'string' && body.goal.trim().length > 0 && body.goal.length <= 4000, 'task_goal_required', 400);
  const kind = !body.kind || body.kind === 'auto' ? (/分析|营收|收入|订单|revenue|sales|analy[sz]/i.test(body.goal) ? 'analysis' : /方案|活动计划|event|plan\b/i.test(body.goal) ? 'plan' : 'copy') : body.kind;
  requireCondition(['copy', 'plan', 'analysis'].includes(kind), 'task_kind_invalid', 400);
  const languages = body.languages === undefined ? ['en'] : body.languages;
  requireCondition(Array.isArray(languages) && languages.length > 0 && languages.length <= 3 && new Set(languages).size === languages.length && languages.every(l => ['en', 'bn', 'zh-CN'].includes(l)), 'task_languages_invalid', 400);
  const productIds = body.product_ids === undefined ? [] : body.product_ids;
  requireCondition(Array.isArray(productIds) && productIds.length <= 30 && new Set(productIds).size === productIds.length && productIds.every(id => typeof id === 'string' && state.products.some(p => p.id === id && p.tenantId === actor.tenantId && p.storeId === storeId && p.status === 'active')), 'task_product_scope_invalid', 400);
  return { storeId: storeId as string, goal: body.goal.trim() as string, kind: kind as WorkTask['kind'], languages: languages as ContentLocale[], productIds: productIds as string[] };
}

export function taskView(state: DatabaseState, actor: ActorContext, task: WorkTask, secret: string) {
  const revision = state.contentRevisions.find(r => r.id === task.revisionId);
  const approval = revision && state.contentApprovals.find(a => a.id === revision.currentApprovalId);
  const errors = revision ? checkContentFacts(state, revision, new Date().toISOString()) : [];
  const approvalValid = approval?.status === 'approved' && checkContentApproval(state, approval, new Date().toISOString()).ok;
  const store = state.stores.find(s => s.id === task.storeId);
  const intents = state.publicationIntents.filter(i => i.tenantId === actor.tenantId && i.storeId === task.storeId && state.contentBriefs.some(b => b.campaignId === task.campaignId && state.contentRevisions.some(r => r.briefId === b.id && r.id === i.contentRevisionId)));
  const { lease: _lease, ...publicTask } = task;
  return { ...publicTask, revision: revision || null, approval: approval || null, approvalValid: !!approvalValid, factsChanged: errors.some(e => e.code !== 'bn_review_required' && e.code !== 'content_needs_input'), issues: errors,
    sourceUrl: `/s/${store?.slug}/c/${taskToken(task.id, secret)}`,
    publications: intents.map(i => ({ id: i.id, status: i.status, contentRevisionId: i.contentRevisionId, receipts: state.publicationReceipts.filter(r => r.intentId === i.id) })) };
}

export function parseDecimalMoney(value: unknown): number {
  requireCondition(typeof value === 'string' && /^\d{1,12}(\.\d{1,2})?$/.test(value), 'price_invalid', 400);
  const [whole, fraction = ''] = value.split('.');
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  requireCondition(Number.isSafeInteger(minor), 'price_invalid', 400);
  return minor;
}

export function readableTaskExport(task: WorkTask, data: import('./content').ContentPackageData, sourceUrl: string): string {
  return [`# ${task.goal}`, '', ...data.variants.flatMap(v => [`## ${v.locale} · ${v.title}`, '', v.caption, '', v.cta, '']), '## 顾客入口', sourceUrl, '', '## 发布说明', '经人工确认的版本。下载文件不代表已发布；实际发布后请回填帖子地址。', '', '## 操作说明', data.operator_notes_zh, '', '## 依据', ...data.sources.map(s => `- ${s.revision_id}: ${s.excerpt}`), ''].join('\n');
}
