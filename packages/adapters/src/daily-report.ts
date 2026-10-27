import { createHash } from 'node:crypto';
import { JsonRepository, nowIso } from '../../db/src/repository';
import type { ActorContext } from '../../domain/src/types';
import type { RouterRequest } from '../../domain/src/control';
import { runDeterministicRouter } from '../../domain/src/control-runtime';
import { queryMetrics } from '../../domain/src/control-service';
import { setStep, type TraceStep } from '../../domain/src/agent-trace';

/** Daily report: query verified metrics, run the deterministic growth rules, keep at most three
 * control tasks and persist a versioned report bound to a data hash. Records each step it ran. */
export async function createDailyReport(repository: JsonRepository, actor: ActorContext, storeId: string | null, asOf = nowIso()) {
  const started = Date.now();
  const storeIds = storeId ? [storeId] : actor.storeIds;
  let trace: TraceStep[] = setStep([], 'input.request', 'done', { mode: 'brief' }, asOf);
  trace = setStep(trace, 'guard.permission', 'done', { role: actor.role }, asOf);
  const metrics = queryMetrics(repository.snapshot(), { ...actor, storeIds }, [{ metricKey: 'qualified_order_count' }, { metricKey: 'net_revenue_minor' }, { metricKey: 'identity_coverage' }], asOf);
  const missing = metrics.filter(m => m.quality === 'missing').length;
  trace = setStep(trace, 'report.metrics', 'done', { metrics: metrics.length }, nowIso());
  trace = setStep(trace, 'report.quality', missing ? 'need' : 'done', { missing, verified: metrics.filter(m => m.quality === 'verified').length }, nowIso());
  const routerInput: RouterRequest = { skill: 'growth_analyst', prompt: '生成日报', metricQueries: metrics.map((metric) => ({ metricKey: metric.metricKey })), allowedTools: ['metric_query'], budgetMinor: 0, maxSteps: 6, maxRetries: 2, deadlineSeconds: 180 };
  const result = runDeterministicRouter(routerInput, metrics, actor.userId, asOf);
  trace = setStep(trace, 'report.rules', 'done', { observations: result.observations.length, hypotheses: result.hypotheses.length }, nowIso());
  const tasks = [];
  for (const task of result.proposedActions.slice(0, 3)) tasks.push(await repository.createControlTask({ tenantId: actor.tenantId, storeIds, ownerUserId: task.ownerUserId, title: task.title, dueAt: task.dueAt, targetMetric: metrics[0]?.metricKey || 'qualified_order_count', budgetMinor: task.budgetMinor, guardrails: task.guardrails, evidenceRefs: task.evidenceRefs }));
  trace = setStep(trace, 'report.tasks', 'done', { tasks: tasks.length, limit: 3 }, nowIso());
  const dataHash = createHash('sha256').update(JSON.stringify(metrics)).digest('hex');
  const report = await repository.createDailyReport({ tenantId: actor.tenantId, storeId, storeIds, metrics, dataHash, asOf, completeThrough: metrics.map((metric) => metric.completeThrough).filter(Boolean).sort()[0] || null, status: metrics.every(metric => metric.quality === 'missing') ? 'missing' : metrics.every(metric => metric.quality === 'verified') ? 'verified' : 'provisional', observations: result.observations.map((item) => ({ text: item.text, metricRefs: item.sourceRefs })), hypotheses: result.hypotheses, advice: result.proposedActions.map((item) => ({ text: item.title, guardrails: item.guardrails, evidenceRefs: item.evidenceRefs })), taskIds: tasks.map((task) => task.id), sourceRefs: metrics.flatMap((metric) => metric.sourceRefs), createdBy: actor.userId });
  trace = setStep(trace, 'commit.version', 'done', { version: report.version, hash: dataHash.slice(0, 8) }, nowIso(), Date.now() - started);
  trace = setStep(trace, 'you.read', 'you', undefined, nowIso());
  return { report, tasks, limits: result.limits, trace };
}

export function publicControlTask(item: any): Record<string, unknown> {
  return { id: item.id, store_ids: item.storeIds, owner_user_id: item.ownerUserId, title: item.title, due_at: item.dueAt, target_metric: item.targetMetric, budget_minor: item.budgetMinor, guardrails: item.guardrails, evidence_refs: item.evidenceRefs, status: item.status, completion_evidence: item.completionEvidence || null, created_at: item.createdAt };
}
export function publicDailyReport(item: any): Record<string, unknown> {
  return { id: item.id, tenant_id: item.tenantId, store_id: item.storeId, store_ids: item.storeIds, version: item.version, as_of: item.asOf, complete_through: item.completeThrough, status: item.status, metrics: item.metrics, data_hash: item.dataHash, observations: item.observations, hypotheses: item.hypotheses, advice: item.advice, task_ids: item.taskIds, source_refs: item.sourceRefs, restated_from: item.restatedFrom, created_by: item.createdBy, created_at: item.createdAt };
}
