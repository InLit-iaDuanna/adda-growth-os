/** Work-task state changes shared by the HTTP routes and the conversational Agent. Both functions run inside
 * a repository mutation and are idempotent on their request keys. */
import { createHmac, randomUUID } from 'node:crypto';
import type { ActorContext, DatabaseState } from '../../domain/src/types';
import { taskInput, taskToken, visibleTask, type WorkTask } from '../../domain/src/work-tasks';
import { contentDigest } from '../../domain/src/content-policy';
import { queuedTaskTrace } from '../../domain/src/agent-trace';
import { requireCondition } from '../../domain/src/validation';

const nowIso = () => new Date().toISOString();

/** Creates (or idempotently returns) a work task with its own campaign and source link. Runs inside a repository mutation. */
export function createTaskInState(state: DatabaseState, actor: ActorContext, body: Record<string, any>, secret: string): WorkTask {
  state.workTasks ??= [];
  const input = taskInput(state, actor, body);
  const existing = state.workTasks.find(t => t.tenantId === actor.tenantId && t.storeId === input.storeId && t.requestKey === body.request_key);
  if (existing) { requireCondition(contentDigest({ goal: existing.goal, kind: existing.kind, languages: existing.languages, productIds: existing.productIds }) === contentDigest({ goal: input.goal, kind: input.kind, languages: input.languages, productIds: input.productIds }), 'request_key_conflict', 409); return existing; }
  const now = nowIso(), id = randomUUID(), campaignId = randomUUID(), sourceLinkId = randomUUID();
  state.campaigns.push({ id: campaignId, tenantId: actor.tenantId, storeId: input.storeId, name: input.goal.slice(0, 100), objective: input.goal, budgetMinor: null, productIds: input.productIds, assetIds: [], status: 'draft', needsInput: [], revision: 1, createdBy: actor.userId, createdAt: now, updatedAt: now });
  state.sourceLinks.push({ id: sourceLinkId, tenantId: actor.tenantId, storeId: input.storeId, campaignId, label: input.goal.slice(0, 120), channel: 'manual', variant: null, tokenHash: createHmac('sha256', secret).update(taskToken(id, secret)).digest('hex'), status: 'active', createdBy: actor.userId, createdAt: now });
  const task: WorkTask = { id, tenantId: actor.tenantId, ...input, campaignId, sourceLinkId, requestKey: body.request_key, status: 'draft', version: 1, revisionId: null, instruction: '', generationKey: null, lease: null, deadline: null, error: null, provider: 'template', createdBy: actor.userId, createdAt: now, updatedAt: now };
  state.workTasks.push(task); return task;
}

/** Queues a (re)generation; replaying the same request key is a no-op. Runs inside a repository mutation. */
export function queueGenerationInState(state: DatabaseState, actor: ActorContext, taskId: string, requestKey: string, instruction: string, version: number, fromTurn = false): WorkTask {
  const t = visibleTask(state, actor, taskId);
  if (t.generationKey === requestKey) { requireCondition(t.instruction === instruction, 'request_key_conflict', 409); return t; }
  requireCondition(version === t.version, 'task_version_conflict', 409); requireCondition(!['queued', 'running'].includes(t.status), 'task_generation_in_progress', 409);
  t.version += 1; t.status = 'queued'; t.error = null; t.instruction = instruction; t.generationKey = requestKey; t.updatedAt = nowIso(); t.trace = queuedTaskTrace(t, t.updatedAt, fromTurn);
  for (const a of state.contentApprovals.filter(a => a.resourceRevisionId === t.revisionId)) a.status = 'stale';
  return t;
}
