/** One conversational Agent turn, run by the worker. The steps it records are exactly the ones it runs:
 *   claim → read the store (context) → recall memory and the conversation → think (store_agent, max effort,
 *   1M context) → check the reply's figures → remember what the owner asked it to → act on its own decision
 *   (answer / brief / open a tool / create or revise a draft / propose store operations for the owner to
 *   confirm). Without a configured model the offline rule engine decides and the trace says so.
 *
 * Context layout (structured, cheapest first): core memory blocks → store snapshot → conversation window
 * (older turns as one-line gists, the latest turns verbatim) → the person's other recent threads → message. */
import { randomUUID } from 'node:crypto';
import type { AppConfig } from './config';
import { JsonRepository } from '../../db/src/repository';
import type { ActorContext, DatabaseState } from '../../domain/src/types';
import { hasPermission } from '../../domain/src/auth';
import { CHAT_TOOLS, routeIntent, routeOps, type AgentAction, type AgentOpRequest, type ChatMessage, type ChatThread, type ChatTool } from '../../domain/src/chat';
import { applyMemoryOps, memoryBlocks, type MemoryOp } from '../../domain/src/agent-memory';
import { createProposal, draftProposal } from '../../domain/src/agent-proposals';
import { STORE_OPS } from '../../domain/src/store-ops';
import { failTrace, setStep, type TraceKey, type TraceStep } from '../../domain/src/agent-trace';
import { DomainError, requireCondition } from '../../domain/src/validation';
import { runCodeBuddyRole } from './codebuddy';
import { buildStoreContext, trustedFigures, unverifiedNumbers } from './store-context';
import { createTaskInState, queueGenerationInState } from './task-state';
import { createDailyReport } from './daily-report';

type Lang = 'zh-CN' | 'en' | 'bn';
/** Turns kept verbatim; older ones are reduced to one-line gists (and beyond that, only counted). */
const RECENT_MESSAGES = 12, EARLIER_LINES = 80;
type Decision = { reply: string; action: AgentAction; used: string[]; memory: MemoryOp[] };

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

const REMEMBER = /^(?:请)?(?:记住|记一下|记下)[：:,，\s]*(.{2,200})$|^remember(?: that)?[:,\s]+(.{2,200})$/i;

/** Offline decision and reply, from the rule engine and the same store context. */
function rulesTurn(text: string, hasTask: boolean, ctx: ReturnType<typeof buildStoreContext>, languages: Lang[]): Decision {
  const lang = detectLanguage(text), intent = routeIntent(text, hasTask);
  const say = (zh: string, en: string, bn: string) => lang === 'zh-CN' ? zh : lang === 'bn' ? bn : en;
  const remember = text.trim().match(REMEMBER);
  if (remember) return { reply: say('好，我记住了。', "Got it — I'll remember that.", 'ঠিক আছে, মনে রাখলাম।'), action: { type: 'none' }, used: ['memory'], memory: [{ op: 'add', scope: 'store', kind: /以后|always|每次|别|不要|never/i.test(text) ? 'instruction' : 'fact', text: (remember[1] || remember[2]).trim() }] };
  const ops = routeOps(text);
  if (ops.length) return { reply: say('好，我准备好了下面的操作，你确认后才会执行。', "Ready — please confirm the change below before I make it.", 'নিচের কাজটি নিশ্চিত করলে তবেই করব।'), action: { type: 'operate', ops }, used: ['menu'], memory: [] };
  if (intent.type === 'brief') return { reply: say('好，我把今天的简报整理出来。', "Sure — here is today's brief.", 'ঠিক আছে, আজকের সারসংক্ষেপ।'), action: { type: 'brief' }, used: ['business'], memory: [] };
  if (intent.type === 'tool') return { reply: say('已经打开了。', "It's open.", 'খোলা হয়েছে।'), action: { type: 'open_tool', tool: intent.tool }, used: [], memory: [] };
  if (intent.type === 'task') return { reply: say('好，我来起草。', "On it — I'll draft that.", 'ঠিক আছে, খসড়া করছি।'), action: { type: 'create_task', goal: text, languages }, used: ['brand', 'menu'], memory: [] };
  if (intent.type === 'revise') return { reply: say('按你的意见改一版，上一版保留。', "I'll revise it; the previous version is kept.", 'সংশোধন করছি; আগের সংস্করণ থাকবে।'), action: { type: 'revise_task', instruction: text }, used: ['thread'], memory: [] };
  const today = typeof ctx.today === 'object' ? ctx.today : null;
  const greeting = /^(hi|hello|hey|你好|您好|嗨|哈喽|在吗|早|নমস্কার|হ্যালো|হাই)/i.test(text.trim());
  const status = !today
    ? say('目前还没有订单，所以我还说不了生意情况——店员在收银台结账、或顾客扫码点单后到柜台付款，数据就会实时进来；演示门店也可以在「看板 → 模拟营业」先模拟一天。', "There are no orders yet, so I can't say how business is going — once staff settle sales at the till (or customers order by QR and pay at the counter) they arrive in real time; a demo store can also run simulated sales under Dashboard.", 'এখনও কোনো অর্ডার নেই — ক্যাশে বিক্রি হলে তথ্য সরাসরি আসবে; ডেমো দোকানে ড্যাশবোর্ডে সিমুলেটেড বিক্রি চালানো যায়।')
    : say(`今天到现在 ${today.orders} 单，实收 ${today.revenue}；昨天同一时间是 ${today.yesterday_same_time.orders} 单、${today.yesterday_same_time.revenue}。`, `So far today: ${today.orders} orders, ${today.revenue}. Same time yesterday: ${today.yesterday_same_time.orders} orders, ${today.yesterday_same_time.revenue}.`, `আজ এখন পর্যন্ত ${today.orders} অর্ডার, ${today.revenue}। গতকাল এই সময়ে ${today.yesterday_same_time.orders} অর্ডার, ${today.yesterday_same_time.revenue}।`);
  const reply = greeting ? say('你好！我是店里的 Agent。', "Hi! I'm the store's Agent.", 'নমস্কার! আমি দোকানের Agent।') + ' ' + status + ' ' + say('写文案、做方案、录会员、改价格，直接跟我说，改动前我会先请你确认。', "Ask me for a post or a plan, or to add a member or change a price — I'll ask you to confirm any change first.", 'পোস্ট, পরিকল্পনা, সদস্য যোগ বা দাম বদল — বলুন; পরিবর্তনের আগে নিশ্চিত করতে বলব।')
    : /^(谢谢|多谢|thanks?|thank you|好的|ok|收到|ধন্যবাদ)/i.test(text.trim()) ? say('不客气，有事随时叫我。', 'Any time.', 'যেকোনো সময়।') : status;
  return { reply, action: { type: 'none' }, used: today ? ['today'] : ['business'], memory: [] };
}

const OP_ARG_KEYS = ['code', 'member_name', 'product_id', 'product_name', 'price', 'available', 'enabled', 'note', 'scenario'];

function parseAgentOutput(raw: any, hasTask: boolean, languages: Lang[]): Decision {
  requireCondition(raw && typeof raw.reply === 'string' && raw.reply.trim() && raw.reply.length <= 6000 && raw.action && typeof raw.action.type === 'string', 'agent_output_invalid', 422);
  const a = raw.action, type = a.type as AgentAction['type'];
  const action: AgentAction = { type };
  const memory: MemoryOp[] = Array.isArray(raw.memory) ? raw.memory.filter((m: any) => m && ['add', 'update', 'forget'].includes(m.op)).slice(0, 3) : [];
  const used = Array.isArray(raw.used) ? raw.used.filter((u: unknown) => typeof u === 'string').slice(0, 16) : [];
  if (type === 'open_tool') { requireCondition(CHAT_TOOLS.includes(a.tool), 'agent_output_invalid', 422); action.tool = a.tool as ChatTool; }
  if (type === 'create_task') {
    action.goal = typeof a.goal === 'string' && a.goal.trim() ? a.goal.trim().slice(0, 4000) : undefined;
    requireCondition(action.goal, 'agent_output_invalid', 422);
    action.kind = ['copy', 'plan', 'analysis'].includes(a.kind) ? a.kind : undefined;
    const langs = Array.isArray(a.languages) ? [...new Set(a.languages.filter((l: string) => ['zh-CN', 'en', 'bn'].includes(l)))] as Lang[] : [];
    action.languages = langs.length ? langs : languages;
  }
  if (type === 'revise_task') {
    if (!hasTask) return { reply: raw.reply.trim(), action: { type: 'none' }, used, memory };
    action.instruction = typeof a.instruction === 'string' && a.instruction.trim() ? a.instruction.trim().slice(0, 4000) : undefined;
    requireCondition(action.instruction, 'agent_output_invalid', 422);
  }
  if (type === 'operate') {
    const ops: AgentOpRequest[] = (Array.isArray(a.ops) ? a.ops : []).filter((o: any) => o && STORE_OPS.includes(o.name)).slice(0, 5)
      .map((o: any) => ({ name: o.name, args: Object.fromEntries(OP_ARG_KEYS.filter(k => k in o).map(k => [k === 'member_name' ? 'name' : k, o[k]])) }));
    if (!ops.length) return { reply: raw.reply.trim(), action: { type: 'none' }, used, memory };
    action.ops = ops;
  }
  return { reply: raw.reply.trim(), action, used, memory };
}

const ACT_STEP: Record<AgentAction['type'], TraceKey> = { none: 'act.answer', brief: 'act.brief', open_tool: 'act.tool', create_task: 'act.task', revise_task: 'act.revise', operate: 'act.propose' };

/** Episodic memory for one turn: the thread's latest messages verbatim, older ones as one-line gists. */
export function conversationWindow(state: DatabaseState, thread: ChatThread, before: string) {
  const proposals = new Map((state.agentProposals || []).filter(p => p.threadId === thread.id).map(p => [p.id, p]));
  const lines = (state.chatMessages || []).filter(m => m.threadId === thread.id && m.createdAt < before && (m.role === 'user' || m.text || m.kind !== 'text')).map(m => {
    const p = m.ref?.proposalId ? proposals.get(m.ref.proposalId) : undefined;
    const text = m.role === 'user' || m.kind === 'turn' ? m.text : m.kind === 'brief' ? '[daily brief]' : m.kind === 'tool' ? `[opened ${m.ref?.tool}]` : m.kind === 'task' ? '[draft task]' : m.text;
    return { role: m.role, at: m.createdAt, text, action: m.turn?.action || undefined, ...(p ? { proposal: { ops: p.ops, status: p.status } } : {}) };
  });
  const older = lines.slice(0, -RECENT_MESSAGES);
  const gist = (l: typeof lines[number]) => `${l.at.slice(5, 16).replace('T', ' ')} ${l.role === 'user' ? 'owner' : 'agent'}: ${(l.text || '').replace(/\s+/g, ' ').slice(0, 140)}${l.action && l.action !== 'none' ? ` [${l.action}${l.proposal ? ':' + l.proposal.status : ''}]` : ''}`;
  return {
    earlier: older.slice(-EARLIER_LINES).map(gist), earlier_omitted: Math.max(0, older.length - EARLIER_LINES),
    recent: lines.slice(-RECENT_MESSAGES).map(l => ({ ...l, text: (l.text || '').slice(0, 1500) }))
  };
}

/** The person's other recent conversations at this store, so "like last time" has something to refer to. */
function recentThreads(state: DatabaseState, actor: ActorContext, thread: ChatThread) {
  return (state.chatThreads || []).filter(t => t.id !== thread.id && !t.deletedAt && t.storeId === thread.storeId && t.tenantId === actor.tenantId && t.createdBy === actor.userId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5)
    .map(t => ({ title: t.title, updated: t.updatedAt.slice(0, 16), has_draft: !!t.taskId }));
}

export async function processAgentTurnsOnce(repository: JsonRepository, config: AppConfig): Promise<number> {
  // Read-only peek first: lanes poll often and a mutation rewrites the whole file.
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
    // 1 · read the store: what is happening today
    let started = Date.now();
    const ctx = buildStoreContext(state, actor, thread.storeId, thread.taskId, new Date().toISOString());
    const ctxText = JSON.stringify(ctx);
    const today = typeof ctx.today === 'object' ? ctx.today : null;
    trace = setStep(trace, 'agent.context', 'done', { kb: Math.max(1, Math.round(Buffer.byteLength(ctxText) / 1024)), orders: today ? today.orders : null, revenue: today ? today.revenue : null }, undefined, Date.now() - started);
    // 2 · recall: long-term memory blocks and this conversation
    started = Date.now();
    const memory = memoryBlocks(state, actor, thread.storeId);
    const conversation = conversationWindow(state, thread, userMessage.createdAt);
    const threads = recentThreads(state, actor, thread);
    trace = setStep(trace, 'agent.memory', 'done', { store: memory.store.length, person: memory.about_you.length, earlier: conversation.earlier.length + conversation.earlier_omitted, recent: conversation.recent.length, threads: threads.length }, undefined, Date.now() - started);
    // 3 · think
    const live = config.aiProvider === 'codebuddy_cli';
    trace = setStep(trace, 'agent.think', 'running', { engine: live ? 'agent' : 'rules' });
    await save();
    const thinkStarted = Date.now();
    let decision: Decision;
    if (live) {
      const prompt = JSON.stringify({ memory, store_context: ctx, conversation, recent_threads: threads, owner_message: text, owner_language: detectLanguage(text), output_languages_selected: message.turn!.languages, has_draft_in_this_thread: !!thread.taskId });
      const result = await runCodeBuddyRole(config, { role: 'store_agent', conversationId: `turn-${message.id}`, prompt });
      if (!result.ok) console.error(JSON.stringify({ service: 'adda-worker', event: 'agent_turn_failed', message_id: message.id, error_code: result.errorCode, elapsed_ms: result.elapsedMs }));
      requireCondition(result.ok || result.errorCode !== 'auth_required', 'agent_login_required', 503);
      requireCondition(result.ok || result.errorCode !== 'timeout', 'agent_timeout', 503);
      requireCondition(result.ok, 'codebuddy_provider_failed', 503);
      decision = parseAgentOutput(result.value, !!thread.taskId, message.turn!.languages);
    } else decision = rulesTurn(text, !!thread.taskId, ctx, message.turn!.languages);
    trace = setStep(trace, 'agent.think', 'done', { engine: live ? 'agent' : 'rules', used: decision.used.join(','), decision: decision.action.type }, undefined, Date.now() - thinkStarted);
    // 4 · check the reply's figures against what the Agent was given
    // Only server-computed figures, memory and the owner's own words count as sources (not customer text or model output).
    const ownerWords = conversation.recent.filter(h => h.role === 'user').map(h => h.text || '');
    const unverified = unverifiedNumbers(decision.reply, [trustedFigures(ctx), text, JSON.stringify(memory), ...ownerWords, ...conversation.earlier]);
    trace = setStep(trace, 'check.reply', unverified.length ? 'need' : 'done', { numbers: (decision.reply.match(/\d+(?:\.\d+)?/g) || []).length, unverified: unverified.length });
    // 5 · act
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
      const a = decision.action, now = new Date().toISOString();
      let rejected: Array<{ name: string; error: string }> = [];
      if (decision.memory.length) {
        const outcome = applyMemoryOps(current, actor, t.storeId, decision.memory, { threadId: t.id, messageId: m.id }, now);
        if (outcome.added + outcome.updated + outcome.forgotten) trace = setStep(trace, 'act.memory', 'done', { added: outcome.added, updated: outcome.updated, forgotten: outcome.forgotten, text: outcome.texts[0] || '' });
      }
      try {
        if (a.type === 'none') trace = setStep(trace, act, 'done');
        if (a.type === 'brief') ref.reportId = reportId;
        if (a.type === 'open_tool') { ref.tool = a.tool; trace = setStep(trace, act, 'done', { tool: a.tool! }); }
        if (a.type === 'operate') {
          const draft = draftProposal(current, actor, t.storeId, a.ops || []);
          rejected = draft.rejected;
          if (draft.ops.length) {
            const proposal = createProposal(current, actor, t.storeId, t.id, m.id, draft.ops, now);
            ref.proposalId = proposal.id;
            trace = setStep(trace, act, 'you', { ops: draft.ops.length, op: draft.ops[0].name, rejected: rejected.length });
          } else trace = setStep(trace, act, 'fail', { error: rejected[0]?.error || 'op_invalid' });
        }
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
      m.turn = { ...m.turn!, status: 'done', lease: null, deadline: null, engine: live ? 'agent' : 'rules', action: decision.action.type, used: decision.used, unverified, ...(rejected.length ? { rejected } : {}) };
      t.updatedAt = now;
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
