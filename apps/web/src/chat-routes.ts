import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AppConfig } from '../../../packages/adapters/src/config';
import { JsonRepository, nowIso } from '../../../packages/db/src/repository';
import { hasPermission } from '../../../packages/domain/src/auth';
import { CHAT_TOOLS, threadTitle, type ChatIntent, type ChatMessage, type ChatThread, type ChatTool } from '../../../packages/domain/src/chat';
import { setStep } from '../../../packages/domain/src/agent-trace';
import { detectLanguage, freezeEarlierRuns } from '../../../packages/adapters/src/agent-turn';
import type { ActorContext, DatabaseState } from '../../../packages/domain/src/types';
import { taskView } from '../../../packages/domain/src/work-tasks';
import { DomainError, requireCondition } from '../../../packages/domain/src/validation';
import { createDailyReport, publicControlTask, publicDailyReport } from '../../../packages/adapters/src/daily-report';
import { createTaskInState, queueGenerationInState } from '../../../packages/adapters/src/task-state';
import { cancelProposal, confirmProposal, failProposal, publicProposal, visibleProposal } from '../../../packages/domain/src/agent-proposals';

interface ChatRouteContext { actor: ActorContext; csrfToken: string }
const MAX_WAITING_TURNS = 3;
const reply = (res: ServerResponse, status: number, data: unknown) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };

function validStore(state: DatabaseState, actor: ActorContext, id: unknown): string {
  requireCondition(typeof id === 'string' && actor.storeIds.includes(id) && state.stores.some(s => s.id === id && s.tenantId === actor.tenantId && s.status === 'active'), 'not_found', 404);
  return id as string;
}
function visibleThread(state: DatabaseState, actor: ActorContext, id: string): ChatThread {
  const thread = (state.chatThreads || []).find(t => t.id === id && t.tenantId === actor.tenantId && actor.storeIds.includes(t.storeId) && !t.deletedAt);
  requireCondition(thread, 'not_found', 404);
  return thread;
}
function parseIntent(value: unknown): ChatIntent | null {
  if (value === undefined || value === null) return null;
  if (value === 'brief' || value === 'task' || value === 'revise') return { type: value };
  const tool = typeof value === 'string' && value.startsWith('tool:') ? value.slice(5) : '';
  requireCondition(CHAT_TOOLS.includes(tool as ChatTool), 'chat_intent_invalid', 400);
  return { type: 'tool', tool: tool as ChatTool };
}

/** Messages with the data each one needs to render: a live task view for the current generation,
 * a frozen snapshot for earlier ones, the report for briefs. */
function hydrate(state: DatabaseState, actor: ActorContext, thread: ChatThread, secret: string) {
  const messages = (state.chatMessages || []).filter(m => m.threadId === thread.id);
  return messages.map(({ requestKey: _key, ...raw }) => {
    const withTurn = raw.turn ? { ...raw, turn: { ...raw.turn, lease: null } } : raw;
    const proposal = withTurn.ref?.proposalId && (state.agentProposals || []).find(p => p.id === withTurn.ref!.proposalId && p.tenantId === actor.tenantId);
    const m = proposal ? { ...withTurn, proposal: publicProposal(proposal) } : withTurn;
    if ((m.kind === 'task' || m.kind === 'turn') && m.ref?.taskId) {
      const task = (state.workTasks || []).find(t => t.id === m.ref!.taskId && t.tenantId === actor.tenantId);
      if (!task) return m;
      if (m.snapshot) {
        const revision = state.contentRevisions.find(r => r.id === m.snapshot!.revisionId);
        return { ...m, run: { ...m.snapshot, goal: task.goal, kind: task.kind, languages: task.languages, revision: revision ? { id: revision.id, status: revision.status, packageData: revision.packageData } : null } };
      }
      return { ...m, task: taskView(state, actor, task, secret) };
    }
    if ((m.kind === 'brief' || m.kind === 'turn') && m.ref?.reportId) {
      const report = state.dailyReports.find(r => r.id === m.ref!.reportId && r.tenantId === actor.tenantId);
      return { ...m, report: report ? publicDailyReport(report) : null, tasks: report ? state.controlTasks.filter(t => report.taskIds.includes(t.id)).map(publicControlTask) : [] };
    }
    return m;
  });
}

function threadSummary(state: DatabaseState, thread: ChatThread) {
  const task = thread.taskId ? (state.workTasks || []).find(t => t.id === thread.taskId) : undefined;
  const revision = task && state.contentRevisions.find(r => r.id === task.revisionId);
  const thinking = (state.chatMessages || []).some(m => m.threadId === thread.id && (m.turn?.status === 'queued' || m.turn?.status === 'running'));
  const state_ = thinking ? 'running' : !task ? 'idle' : ['queued', 'running'].includes(task.status) ? 'running' : task.status === 'failed' ? 'failed' : revision && !revision.currentApprovalId ? 'waiting' : 'idle';
  return { id: thread.id, title: thread.title, taskId: thread.taskId, updatedAt: thread.updatedAt, state: state_ };
}

/** Whether the background worker has checked in recently, so a queued task can say why it is waiting. */
function workerStatus(state: DatabaseState, config: AppConfig) {
  const at = state.workerHeartbeatAt ? Date.parse(state.workerHeartbeatAt) : NaN;
  return { heartbeatAt: state.workerHeartbeatAt, alive: Number.isFinite(at) && Date.now() - at < Math.max(30_000, config.workerHeartbeatSeconds * 3000) };
}

/** The turn that proposed the operations records the owner's decision as its last step. */
function markDecision(state: DatabaseState, messageId: string, status: string, applied: number, now: string, error?: string) {
  const m = (state.chatMessages || []).find(x => x.id === messageId);
  if (!m?.trace) return;
  const propose = m.trace.find(s => s.key === 'act.propose');
  m.trace = setStep(m.trace, 'act.propose', 'done', propose?.detail, propose?.at);
  m.trace = setStep(m.trace, 'act.confirm', status === 'confirmed' ? 'done' : status === 'cancelled' ? 'skip' : 'fail', error ? { error } : { decision: status, applied }, now);
}

const agentMessage = (thread: ChatThread, actor: ActorContext, fields: Partial<ChatMessage>): ChatMessage =>
  ({ id: randomUUID(), threadId: thread.id, tenantId: thread.tenantId, role: 'agent', kind: 'text', text: '', createdBy: actor.userId, createdAt: nowIso(), ...fields });

export async function handleChatRoute(req: IncomingMessage, res: ServerResponse, url: URL, repository: JsonRepository, config: AppConfig, context: ChatRouteContext, readBody: () => Promise<Record<string, any>>): Promise<boolean> {
  const path = url.pathname, method = req.method || 'GET', actor = context.actor;
  if (!path.startsWith('/api/assistant/threads') && !path.startsWith('/api/assistant/proposals/') && path !== '/api/assistant/messages') return false;
  // The assistant is for roles that read store reports; cashiers only have the till (campaign:read) and stay out.
  requireCondition(hasPermission(actor, 'report:read'), 'chat_forbidden', 403);
  if (method !== 'GET') {
    requireCondition(req.headers['x-csrf-token'] === context.csrfToken, 'csrf_failed', 403);
    if (req.headers.origin) requireCondition(req.headers.origin === `http://${req.headers.host}` || req.headers.origin === `https://${req.headers.host}`, 'origin_invalid', 403);
  }

  if (path === '/api/assistant/threads' && method === 'GET') {
    const state = repository.snapshot(), storeId = validStore(state, actor, url.searchParams.get('store_id') || actor.storeIds[0]);
    const items = (state.chatThreads || []).filter(t => t.tenantId === actor.tenantId && t.storeId === storeId && !t.deletedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 100).map(t => threadSummary(state, t));
    reply(res, 200, { items }); return true;
  }
  const match = path.match(/^\/api\/assistant\/threads\/([^/]+)$/);
  if (match && method === 'GET') {
    const state = repository.snapshot(), thread = visibleThread(state, actor, decodeURIComponent(match[1]));
    reply(res, 200, { thread: threadSummary(state, thread), messages: hydrate(state, actor, thread, config.sessionSecret), worker: workerStatus(state, config) }); return true;
  }
  const manage = path.match(/^\/api\/assistant\/threads\/([^/]+)\/(rename|delete)$/);
  if (manage && method === 'POST') {
    const body = await readBody();
    await repository.mutate(state => {
      const thread = visibleThread(state, actor, decodeURIComponent(manage[1]));
      // Your own conversations; the owner may tidy up any conversation at the store.
      requireCondition(thread.createdBy === actor.userId || actor.role === 'OWNER', 'thread_forbidden', 403);
      const now = nowIso();
      if (manage[2] === 'rename') {
        requireCondition(typeof body.title === 'string' && body.title.trim().length > 0 && body.title.trim().length <= 60, 'thread_title_invalid', 400);
        thread.title = body.title.replace(/\s+/g, ' ').trim();
      } else {
        // Hidden, not erased: proposals decided in it and their audit events stay traceable.
        requireCondition(!(state.chatMessages || []).some(m => m.threadId === thread.id && (m.turn?.status === 'queued' || m.turn?.status === 'running')), 'thread_busy', 409);
        thread.deletedAt = now;
        for (const p of (state.agentProposals || []).filter(p => p.threadId === thread.id && p.status === 'pending')) cancelProposal(state, actor, p, now);
        state.auditEvents.push({ id: randomUUID(), tenantId: actor.tenantId, storeId: thread.storeId, actorUserId: actor.userId, action: 'chat.thread.deleted', resourceType: 'chat_thread', resourceId: thread.id, metadata: { title: thread.title }, createdAt: now });
      }
    });
    reply(res, 200, { ok: true }); return true;
  }
  const decide = path.match(/^\/api\/assistant\/proposals\/([^/]+)\/(confirm|cancel)$/);
  if (decide && method === 'POST') {
    const body = await readBody(), id = decodeURIComponent(decide[1]);
    try {
      await repository.mutate(state => {
        const p = visibleProposal(state, actor, id), now = nowIso();
        if (decide[2] === 'cancel') cancelProposal(state, actor, p, now);
        else confirmProposal(state, actor, p, body.expected_hash, now);
        markDecision(state, p.messageId, p.status, p.results?.length || 0, now);
      });
    } catch (error) {
      // A confirmation that can no longer apply closes the card with the reason instead of leaving it open.
      const code = error instanceof DomainError ? error.code : 'proposal_failed';
      if (decide[2] === 'confirm' && ['proposal_expired', 'proposal_stale', 'op_forbidden', 'member_code_taken', 'product_exists', 'product_not_found', 'price_unchanged', 'product_status_unchanged', 'ordering_unchanged', 'simulator_not_running', 'simulator_demo_only', 'simulator_menu_required'].includes(code)) {
        await repository.mutate(state => { const p = visibleProposal(state, actor, id), now = nowIso(); failProposal(state, actor, p, code, now); markDecision(state, p.messageId, p.status, 0, now, code); });
      }
      throw error;
    }
    const state = repository.snapshot(), p = visibleProposal(state, actor, id);
    reply(res, 200, { proposal: publicProposal(p) }); return true;
  }
  if (path !== '/api/assistant/messages' || method !== 'POST') throw new DomainError('not_found', 404);

  const body = await readBody();
  requireCondition(typeof body.request_key === 'string' && body.request_key.length >= 8 && body.request_key.length <= 120, 'request_key_required', 400);
  requireCondition(typeof body.text === 'string' && body.text.trim().length > 0 && body.text.length <= 4000, 'chat_text_required', 400);
  const explicit = parseIntent(body.intent), key: string = body.request_key, text: string = body.text.trim();

  // Step 1 (atomic): thread, idempotency, intent, the user's message and any task work.
  const step = await repository.mutate(state => {
    state.chatThreads ??= []; state.chatMessages ??= [];
    const storeId = validStore(state, actor, body.store_id);
    const replay = state.chatMessages.find(m => m.tenantId === actor.tenantId && m.requestKey === key);
    if (replay) return { threadId: replay.threadId, intent: null as ChatIntent | null };
    const now = nowIso();
    let thread = body.thread_id ? visibleThread(state, actor, String(body.thread_id)) : undefined;
    if (thread) requireCondition(thread.storeId === storeId, 'not_found', 404);
    if (!thread) { thread = { id: randomUUID(), tenantId: actor.tenantId, storeId, title: threadTitle(text), createdBy: actor.userId, taskId: null, createdAt: now, updatedAt: now }; state.chatThreads.push(thread); }
    // Free text goes to the Agent, which decides by meaning what to do; chips carry an explicit intent.
    let intent: ChatIntent = explicit || { type: 'chat' };
    if (intent.type === 'revise' && !thread.taskId) intent = { type: 'task' };
    state.chatMessages.push({ id: randomUUID(), threadId: thread.id, tenantId: actor.tenantId, role: 'user', kind: 'text', text, requestKey: key, createdBy: actor.userId, createdAt: now });
    thread.updatedAt = now;
    if (intent.type === 'chat') {
      // Each turn is a max-effort model call: a person may have only a few waiting at once.
      const waiting = state.chatMessages.filter(m => m.createdBy === actor.userId && m.tenantId === actor.tenantId && (m.turn?.status === 'queued' || m.turn?.status === 'running')).length;
      requireCondition(waiting < MAX_WAITING_TURNS, 'chat_busy', 429);
      const languages = Array.isArray(body.languages) && body.languages.length && body.languages.every((l: unknown) => ['zh-CN', 'en', 'bn'].includes(l as string)) ? [...new Set(body.languages as Array<'zh-CN' | 'en' | 'bn'>)] : [detectLanguage(text)];
      state.chatMessages.push(agentMessage(thread, actor, { kind: 'turn', createdAt: new Date(Date.parse(now) + 1).toISOString(), trace: setStep([], 'input.message', 'done', { chars: text.length, language: detectLanguage(text) }, now),
        turn: { status: 'queued', lease: null, deadline: null, error: null, engine: null, action: null, used: [], unverified: [], languages } }));
    }
    if (intent.type === 'tool') state.chatMessages.push(agentMessage(thread, actor, { kind: 'tool', key: 'chat.tool.' + intent.tool, ref: { tool: intent.tool } }));
    if (intent.type === 'task') {
      requireCondition(hasPermission(actor, 'campaign:create'), 'task_write_forbidden', 403);
      const products = body.product_ids ?? state.products.filter(p => p.tenantId === actor.tenantId && p.storeId === storeId && p.status === 'active' && state.priceVersions.some(v => v.id === p.currentPriceVersionId && v.status === 'approved')).slice(0, 5).map(p => p.id);
      const task = createTaskInState(state, actor, { store_id: storeId, goal: text, kind: 'auto', languages: body.languages, product_ids: products, request_key: key + ':task' }, config.sessionSecret);
      const queued = queueGenerationInState(state, actor, task.id, key + ':gen', '', task.version);
      if (!thread.taskId) thread.taskId = task.id;
      state.chatMessages.push(agentMessage(thread, actor, { kind: 'task', key: 'chat.ack.task.' + task.kind, ref: { taskId: task.id, version: queued.version } }));
    }
    if (intent.type === 'revise') {
      requireCondition(hasPermission(actor, 'campaign:create'), 'task_write_forbidden', 403);
      const task = (state.workTasks || []).find(t => t.id === thread!.taskId && t.tenantId === actor.tenantId);
      requireCondition(task, 'not_found', 404);
      freezeEarlierRuns(state, task.id);
      const queued = queueGenerationInState(state, actor, task.id, key + ':gen', text, task.version);
      state.chatMessages.push(agentMessage(thread, actor, { kind: 'task', key: 'chat.ack.revise', ref: { taskId: task.id, version: queued.version } }));
    }
    return { threadId: thread.id, intent };
  });

  // Step 2: the daily report persists through its own repository calls, then lands in the thread.
  if (step.intent?.type === 'brief') {
    requireCondition(hasPermission(actor, 'report:read'), 'report_write_forbidden', 403);
    const storeId = repository.snapshot().chatThreads!.find(t => t.id === step.threadId)!.storeId;
    const { report, trace } = await createDailyReport(repository, actor, storeId);
    await repository.mutate(state => {
      const thread = visibleThread(state, actor, step.threadId);
      state.chatMessages!.push(agentMessage(thread, actor, { kind: 'brief', key: 'chat.ack.brief', ref: { reportId: report.id }, trace }));
      thread.updatedAt = nowIso();
    });
  }
  const state = repository.snapshot(), thread = visibleThread(state, actor, step.threadId);
  reply(res, 201, { thread: threadSummary(state, thread), messages: hydrate(state, actor, thread, config.sessionSecret), worker: workerStatus(state, config) });
  return true;
}
