/** One conversational Agent turn, run by the worker. The steps it records are exactly the ones it runs:
 *   claim → read the whole store (context) → think (store_agent, max effort, 1M context) → check the reply's
 *   figures against that context → act on its own decision (answer / brief / open a tool / create or revise a
 *   draft). Without a configured model the offline rule engine decides and the trace says so. */
import { randomUUID } from 'node:crypto';
import type { AppConfig } from './config';
import { JsonRepository } from '../../db/src/repository';
import type { ActorContext, DatabaseState } from '../../domain/src/types';
import { hasPermission } from '../../domain/src/auth';
import { CHAT_TOOLS, routeIntent, type AgentAction, type ChatMessage, type ChatThread, type ChatTool } from '../../domain/src/chat';
import { failTrace, setStep, type TraceKey, type TraceStep } from '../../domain/src/agent-trace';
import { DomainError, requireCondition } from '../../domain/src/validation';
import { runCodeBuddyRole } from './codebuddy';
import { buildStoreContext, trustedFigures, unverifiedNumbers } from './store-context';
import { createTaskInState, queueGenerationInState } from './task-state';
import { createDailyReport } from './daily-report';

type Lang = 'zh-CN' | 'en' | 'bn';
const HISTORY_LIMIT = 200;

export const detectLanguage = (text: string): Lang => /[ঀ-৿]/.test(text) ? 'bn' : /[一-鿿]/.test(text) ? 'zh-CN' : 'en';
export const turnLeaseMs = (config: AppConfig) => config.codebuddyTimeoutMs + 60_000;

function turnActor(state: DatabaseState, message: ChatMessage, storeId: string): ActorContext | null {
  const m = state.memberships.find(x => x.userId === message.createdBy && x.tenantId === message.tenantId && !x.revokedAt && x.storeIds.includes(storeId));
  const actor = m && { userId: m.userId, tenantId: m.tenantId, storeIds: [storeId], role: m.role, sessionId: 'agent-turn' };
  return actor && hasPermission(actor, 'report:read') && state.users.some(u => u.id === actor.userId && u.status === 'active') ? actor : null;
}

/** Earlier task messages keep a frozen copy of the run they showed before a newer generation replaces it. */
export function freezeEarlierRuns(state: DatabaseState, taskId: string) {
  const task = (state.workTasks || []).find(t => t.id === taskId);
  if (!task) return;
  for (const m of state.chatMessages || []) {
    if ((m.kind !== 'task' && m.kind !== 'turn') || m.ref?.taskId !== task.id || m.snapshot) continue;
    m.snapshot = { version: task.version, status: task.status, revisionId: task.revisionId, error: task.error, trace: task.trace || [] };
  }
}

/** Offline decision and reply, from the rule engine and the same store context. */
function rulesTurn(text: string, hasTask: boolean, ctx: ReturnType<typeof buildStoreContext>, languages: Lang[]): { reply: string; action: AgentAction; used: string[] } {
  const lang = detectLanguage(text), intent = routeIntent(text, hasTask);
  const say = (zh: string, en: string, bn: string) => lang === 'zh-CN' ? zh : lang === 'bn' ? bn : en;
  if (intent.type === 'brief') return { reply: say('好，我把今天的简报整理出来。', "Sure — here is today's brief.", 'ঠিক আছে, আজকের সারসংক্ষেপ।'), action: { type: 'brief' }, used: ['business'] };
  if (intent.type === 'tool') return { reply: say('已经打开了，就在下面。', "It's open below.", 'নিচে খোলা হয়েছে।'), action: { type: 'open_tool', tool: intent.tool }, used: [] };
  if (intent.type === 'task') return { reply: say('好，我来起草，过程在下面。', "On it — I'll draft that; the steps are below.", 'ঠিক আছে, খসড়া করছি।'), action: { type: 'create_task', goal: text, languages }, used: ['brand', 'menu'] };
  if (intent.type === 'revise') return { reply: say('按你的意见改一版，上一版保留。', "I'll revise it; the previous version is kept.", 'সংশোধন করছি; আগের সংস্করণ থাকবে।'), action: { type: 'revise_task', instruction: text }, used: ['thread'] };
  const today = typeof ctx.today === 'object' ? ctx.today : null;
  const greeting = /^(hi|hello|hey|你好|您好|嗨|哈喽|在吗|早|নমস্কার|হ্যালো|হাই)/i.test(text.trim());
  const status = !today
    ? say('目前还没有订单，所以我还说不了生意情况——店员在收银台（收银端 H5）结账后，数据会实时进来；演示门店也可以在「看板 → 模拟营业」先模拟一天。', "There are no orders yet, so I can't say how business is going — once staff settle sales at the till (cashier H5) they arrive in real time; a demo store can also run simulated sales under Dashboard.", 'এখনও কোনো অর্ডার নেই — ক্যাশে বিক্রি হলে তথ্য সরাসরি আসবে; ডেমো দোকানে ড্যাশবোর্ডে সিমুলেটেড বিক্রি চালানো যায়।')
    : say(`今天到现在 ${today.orders} 单，实收 ${today.revenue}；昨天同一时间是 ${today.yesterday_same_time.orders} 单、${today.yesterday_same_time.revenue}。`, `So far today: ${today.orders} orders, ${today.revenue}. Same time yesterday: ${today.yesterday_same_time.orders} orders, ${today.yesterday_same_time.revenue}.`, `আজ এখন পর্যন্ত ${today.orders} অর্ডার, ${today.revenue}। গতকাল এই সময়ে ${today.yesterday_same_time.orders} অর্ডার, ${today.yesterday_same_time.revenue}।`);
  const reply = greeting ? say('你好！我是店里的 Agent。', "Hi! I'm the store's Agent.", 'নমস্কার! আমি দোকানের Agent।') + ' ' + status + ' ' + say('想写文案、做活动方案、看简报，直接跟我说。', 'Ask me for a post, an event plan or the daily brief any time.', 'পোস্ট, পরিকল্পনা বা সারসংক্ষেপ চাইলে বলুন।')
    : /^(谢谢|多谢|thanks?|thank you|好的|ok|收到|ধন্যবাদ)/i.test(text.trim()) ? say('不客气，有事随时叫我。', 'Any time.', 'যেকোনো সময়।') : status;
  return { reply, action: { type: 'none' }, used: today ? ['today'] : ['business'] };
}

function parseAgentOutput(raw: any, hasTask: boolean, languages: Lang[]): { reply: string; action: AgentAction; used: string[] } {
  requireCondition(raw && typeof raw.reply === 'string' && raw.reply.trim() && raw.reply.length <= 6000 && raw.action && typeof raw.action.type === 'string', 'agent_output_invalid', 422);
  const a = raw.action, type = a.type as AgentAction['type'];
  const action: AgentAction = { type };
  if (type === 'open_tool') { requireCondition(CHAT_TOOLS.includes(a.tool), 'agent_output_invalid', 422); action.tool = a.tool as ChatTool; }
  if (type === 'create_task') {
    action.goal = typeof a.goal === 'string' && a.goal.trim() ? a.goal.trim().slice(0, 4000) : undefined;
    requireCondition(action.goal, 'agent_output_invalid', 422);
    action.kind = ['copy', 'plan', 'analysis'].includes(a.kind) ? a.kind : undefined;
    const langs = Array.isArray(a.languages) ? [...new Set(a.languages.filter((l: string) => ['zh-CN', 'en', 'bn'].includes(l)))] as Lang[] : [];
    action.languages = langs.length ? langs : languages;
  }
  if (type === 'revise_task') {
    if (!hasTask) return { reply: raw.reply, action: { type: 'none' }, used: raw.used || [] };
    action.instruction = typeof a.instruction === 'string' && a.instruction.trim() ? a.instruction.trim().slice(0, 4000) : undefined;
    requireCondition(action.instruction, 'agent_output_invalid', 422);
  }
  return { reply: raw.reply.trim(), action, used: Array.isArray(raw.used) ? raw.used.filter((u: unknown) => typeof u === 'string').slice(0, 12) : [] };
}

const ACT_STEP: Record<AgentAction['type'], TraceKey> = { none: 'act.answer', brief: 'act.brief', open_tool: 'act.tool', create_task: 'act.task', revise_task: 'act.revise' };

export async function processAgentTurnsOnce(repository: JsonRepository, config: AppConfig): Promise<number> {
  // Read-only peek first: lanes poll every second and a mutation rewrites the whole file.
  const peek = await repository.load();
  if (!(peek.chatMessages || []).some(m => m.turn?.status === 'queued' || (m.turn?.status === 'running' && (!m.turn.deadline || Date.parse(m.turn.deadline) < Date.now())))) return 0;
  const claim = await repository.mutate(state => {
    const messages = state.chatMessages || [];
    const nowMs = Date.now(), now = new Date(nowMs).toISOString();
    for (const m of messages) if (m.turn?.status === 'running' && (!m.turn.deadline || Date.parse(m.turn.deadline) < nowMs)) {
      m.turn = { ...m.turn, status: 'failed', error: 'turn_interrupted', lease: null }; m.trace = failTrace(m.trace || [], 'turn_interrupted', now, 'agent.think');
    }
    const message = messages.find(m => m.kind === 'turn' && m.turn?.status === 'queued');
    if (!message) return null;
    const lease = randomUUID();
    message.turn = { ...message.turn!, status: 'running', lease, deadline: new Date(nowMs + turnLeaseMs(config)).toISOString() };
    return { message: structuredClone(message), state: structuredClone(state), lease };
  });
  if (!claim) return 0;
  const { message, state, lease } = claim;
  const thread = (state.chatThreads || []).find(t => t.id === message.threadId) as ChatThread;
  let trace: TraceStep[] = message.trace || [];
  const save = (fields: (m: ChatMessage, s: DatabaseState) => void = () => undefined) => repository.mutate(current => {
    const m = current.chatMessages?.find(x => x.id === message.id);
    if (!m || m.turn?.lease !== lease) return false;
    m.trace = trace; fields(m, current); return true;
  });
  try {
    const actor = turnActor(state, message, thread.storeId);
    requireCondition(actor, 'chat_forbidden', 403);
    const userMessage = (state.chatMessages || []).filter(m => m.threadId === thread.id && m.role === 'user' && m.createdAt <= message.createdAt).at(-1)!;
    const text = userMessage.text;
    // 1 · read the store
    const started = Date.now();
    const ctx = buildStoreContext(state, actor, thread.storeId, thread.taskId, new Date().toISOString());
    const ctxText = JSON.stringify(ctx);
    const sections = Object.values(ctx).filter(v => v !== null && !(typeof v === 'string' && v.startsWith('missing'))).length;
    trace = setStep(trace, 'agent.context', 'done', { sections, kb: Math.max(1, Math.round(Buffer.byteLength(ctxText) / 1024)), orders: typeof ctx.today === 'object' ? ctx.today.orders : 0 }, undefined, Date.now() - started);
    // 2 · think
    const live = config.aiProvider === 'codebuddy_cli';
    trace = setStep(trace, 'agent.think', 'running', { engine: live ? 'agent' : 'rules' });
    await save();
    const thinkStarted = Date.now();
    const history = (state.chatMessages || []).filter(m => m.threadId === thread.id && m.createdAt < userMessage.createdAt && (m.role === 'user' || m.text || m.kind !== 'text'))
      .slice(-HISTORY_LIMIT).map(m => ({ role: m.role, at: m.createdAt, text: m.role === 'user' || m.kind === 'turn' ? m.text : m.kind === 'brief' ? '[daily brief]' : m.kind === 'tool' ? `[opened ${m.ref?.tool}]` : m.kind === 'task' ? '[draft task]' : m.text, action: m.turn?.action || undefined }));
    let decision: { reply: string; action: AgentAction; used: string[] };
    if (live) {
      const prompt = JSON.stringify({ store_context: ctx, conversation: history, owner_message: text, owner_language: detectLanguage(text), output_languages_selected: message.turn!.languages, has_draft_in_this_thread: !!thread.taskId });
      const result = await runCodeBuddyRole(config, { role: 'store_agent', conversationId: `turn-${message.id}`, prompt });
      if (!result.ok) console.error(JSON.stringify({ service: 'adda-worker', event: 'agent_turn_failed', message_id: message.id, error_code: result.errorCode, elapsed_ms: result.elapsedMs }));
      requireCondition(result.ok || result.errorCode !== 'auth_required', 'agent_login_required', 503);
      requireCondition(result.ok || result.errorCode !== 'timeout', 'agent_timeout', 503);
      requireCondition(result.ok, 'codebuddy_provider_failed', 503);
      decision = parseAgentOutput(result.value, !!thread.taskId, message.turn!.languages);
    } else decision = rulesTurn(text, !!thread.taskId, ctx, message.turn!.languages);
    trace = setStep(trace, 'agent.think', 'done', { engine: live ? 'agent' : 'rules', used: decision.used.join(','), decision: decision.action.type }, undefined, Date.now() - thinkStarted);
    // 3 · check the reply's figures against what the Agent was given
    // Only server-computed figures and the owner's own words count as sources (not customer text or model output).
    const unverified = unverifiedNumbers(decision.reply, [trustedFigures(ctx), text, ...history.filter(h => h.role === 'user').map(h => h.text || '')]);
    trace = setStep(trace, 'check.reply', unverified.length ? 'need' : 'done', { numbers: (decision.reply.match(/\d+(?:\.\d+)?/g) || []).length, unverified: unverified.length });
    // 4 · act
    const act = ACT_STEP[decision.action.type];
    let reportId: string | undefined;
    if (decision.action.type === 'brief') {
      trace = setStep(trace, act, 'running'); await save(m => { m.text = decision.reply; });
      const { report, tasks } = await createDailyReport(repository, actor, thread.storeId);
      reportId = report.id;
      trace = setStep(trace, act, 'done', { tasks: tasks.length, status: report.status });
    }
    await repository.mutate(current => {
      const m = current.chatMessages?.find(x => x.id === message.id);
      if (!m || m.turn?.lease !== lease) return;
      const t = current.chatThreads!.find(x => x.id === thread.id)!;
      const ref: ChatMessage['ref'] = { ...(m.ref || {}) };
      const a = decision.action;
      try {
        if (a.type === 'none') trace = setStep(trace, act, 'done');
        if (a.type === 'brief') ref.reportId = reportId;
        if (a.type === 'open_tool') { ref.tool = a.tool; trace = setStep(trace, act, 'done', { tool: a.tool! }); }
        if (a.type === 'create_task' || a.type === 'revise_task') {
          requireCondition(hasPermission(actor, 'campaign:create'), 'task_write_forbidden', 403);
          if (a.type === 'create_task') {
            const products = current.products.filter(p => p.tenantId === actor.tenantId && p.storeId === t.storeId && p.status === 'active' && current.priceVersions.some(v => v.id === p.currentPriceVersionId && v.status === 'approved')).slice(0, 5).map(p => p.id);
            const task = createTaskInState(current, actor, { store_id: t.storeId, goal: a.goal, kind: a.kind || 'auto', languages: a.languages, product_ids: products, request_key: m.id + ':task' }, config.sessionSecret);
            const queued = queueGenerationInState(current, actor, task.id, m.id + ':gen', '', task.version, true);
            t.taskId = task.id; ref.taskId = task.id; ref.version = queued.version;
            trace = setStep(trace, act, 'done', { kind: task.kind, languages: task.languages.join(',') });
          } else {
            const task = (current.workTasks || []).find(x => x.id === t.taskId && x.tenantId === actor.tenantId);
            requireCondition(task, 'not_found', 404);
            requireCondition(!['queued', 'running'].includes(task.status), 'task_generation_in_progress', 409);
            freezeEarlierRuns(current, task.id);
            const queued = queueGenerationInState(current, actor, task.id, m.id + ':gen', a.instruction!, task.version, true);
            ref.taskId = task.id; ref.version = queued.version;
            trace = setStep(trace, act, 'done', { version: queued.version - 2 });
          }
        }
      } catch (error) {
        // The answer stands; only the action failed, and the trace says where and why.
        trace = setStep(trace, act, 'fail', { error: error instanceof DomainError ? error.code : 'agent_action_failed' });
      }
      m.text = decision.reply; m.ref = ref; m.trace = trace;
      m.turn = { ...m.turn!, status: 'done', lease: null, deadline: null, engine: live ? 'agent' : 'rules', action: decision.action.type, used: decision.used, unverified };
      t.updatedAt = new Date().toISOString();
    });
  } catch (error) {
    const code = error instanceof DomainError ? error.code : 'agent_turn_failed';
    await repository.mutate(current => {
      const m = current.chatMessages?.find(x => x.id === message.id);
      if (!m || m.turn?.lease !== lease) return;
      m.trace = failTrace(trace, code, undefined, trace.some(s => s.key === 'agent.think') ? 'agent.think' : 'agent.context');
      m.turn = { ...m.turn!, status: 'failed', lease: null, deadline: null, error: code };
    });
  }
  return 1;
}
