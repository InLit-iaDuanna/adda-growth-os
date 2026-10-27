/** Conversation-first assistant: threads and messages. Free text is handled by the Agent, which decides by
 * meaning whether to just answer or to act (brief, open a tool, create or revise a draft). Quick-action chips
 * send an explicit intent. `routeIntent` is the offline rule engine used when no model is configured; it is
 * labelled as such in the process trace. */
import type { TraceStep } from './agent-trace';

/** Workspace pages the Agent (or a chip) can open as a card in the conversation. */
export const CHAT_TOOLS = ['dashboard', 'analysis', 'tasks', 'members', 'reviews', 'settings', 'team'] as const;
export type ChatTool = typeof CHAT_TOOLS[number];

export type AgentActionType = 'none' | 'brief' | 'open_tool' | 'create_task' | 'revise_task' | 'operate';
/** A store operation the Agent wants to run; it becomes a proposal the owner must confirm. */
export interface AgentOpRequest { name: string; args: Record<string, unknown> }
export interface AgentAction { type: AgentActionType; tool?: ChatTool; kind?: 'copy' | 'plan' | 'analysis'; goal?: string; instruction?: string; languages?: Array<'zh-CN' | 'en' | 'bn'>; ops?: AgentOpRequest[] }

/** State of one Agent turn, kept on its agent message while the worker handles it. */
export interface AgentTurnState {
  status: 'queued' | 'running' | 'done' | 'failed';
  lease: string | null; deadline: string | null; error: string | null;
  engine: 'agent' | 'rules' | null; action: AgentActionType | null;
  /** Context sections the Agent says it consulted. */
  used: string[];
  /** Figures in the reply that do not appear in the store data the Agent was given. */
  unverified: string[];
  /** Output languages the owner selected, used if the Agent creates a draft. */
  languages: Array<'zh-CN' | 'en' | 'bn'>;
  /** Operations the Agent asked for that could not be proposed, with the reason. */
  rejected?: Array<{ name: string; error: string }>;
}

export type ChatIntent = { type: 'brief' } | { type: 'tool'; tool: ChatTool } | { type: 'revise' } | { type: 'task' } | { type: 'chat' };

export interface ChatThread {
  id: string; tenantId: string; storeId: string; title: string; createdBy: string;
  /** The work task this conversation is iterating on, once one exists. */
  taskId: string | null;
  createdAt: string; updatedAt: string;
  /** Deleted by its owner: hidden everywhere. Messages stay for the audit trail of decisions made in it. */
  deletedAt?: string | null;
}

/** A finished generation this message showed, frozen when a newer generation replaces it. */
export interface ChatRunSnapshot { version: number; status: string; revisionId: string | null; error: string | null; trace: TraceStep[] }

export interface ChatMessage {
  id: string; threadId: string; tenantId: string; role: 'user' | 'agent';
  kind: 'text' | 'brief' | 'task' | 'tool' | 'turn';
  /** User text verbatim; for an Agent turn, the Agent's own reply. Fixed system lines use an i18n key + params. */
  text: string; key?: string; params?: Record<string, string | number>;
  ref?: { taskId?: string; version?: number; reportId?: string; tool?: ChatTool; proposalId?: string };
  snapshot?: ChatRunSnapshot;
  /** Steps this message's work went through (daily reports and Agent turns). */
  trace?: TraceStep[];
  turn?: AgentTurnState;
  requestKey?: string; createdBy: string; createdAt: string;
}

const TOOL_WORDS: Array<[ChatTool, RegExp]> = [
  ['tasks', /待确认|待审批|审批|任务|待办|approvals?|pending|tasks?|অনুমোদন|কাজ/i],
  ['settings', /门店资料|门店设置|品牌资料|菜单|设置|settings|menu|brand facts|দোকানের তথ্য/i],
  ['team', /门店管理|员工|账号|权限|改密码|staff|team|accounts?|permissions?|কর্মী/i],
  ['dashboard', /看板|仪表盘|实时|dashboard|ড্যাশবোর্ড/i],
  ['analysis', /经营数据|经营分析|指标|metrics|analysis|মেট্রিক/i],
  ['members', /会员|members?|সদস্য/i],
  ['reviews', /评价|反馈|顾客声音|工单|reviews?|feedback|মতামত/i]
];
const GREETING = /^(hi|hello|hey|yo|hiya|good (morning|afternoon|evening)|你好|您好|嗨|哈喽|哈啰|在吗|在不在|早上好|早|晚上好|下午好|নমস্কার|হ্যালো|হাই)[\s!！。.,，~～?？]*$/i;
const QUESTION = /[?？]|^(how|what|why|when|which|who|is|are|did|do|can|could|怎么|为什么|什么|哪|多少|几|有没有|是不是|能不能|可以吗|吗|呢)|吗[\s?？。]*$|怎么样|如何|কী|কেন|কেমন/i;
const BUSINESS = /生意|营业|卖得|卖了|销量|营收|收入|流水|订单|客流|业绩|今天.*(怎么样|如何)|最近|sales|revenue|business|orders?|how('s| is) (it|business|today)|বিক্রি|ব্যবসা/i;
const THANKS = /^(谢谢|多谢|thanks?|thank you|thx|好的|ok|okay|收到|明白|ধন্যবাদ)[\s!！。.]*$/i;
const BRIEF = /^(今天|今日|简报|日报|今天怎么样|今天的情况)|daily (brief|report)|^(today|brief|report|how('s| is) (it going|today))|আজ/i;
const TASK_WORDS = /写|文案|方案|分析报告|做.{0,4}分析|分析一下|海报|推文|帖子|\bwrite\b|\bdraft\b|\bpost\b|\bcaption\b|\bplan\b|\banaly[sz]e\b|লিখ|পরিকল্পনা/i;
const REVISE_WORDS = /^(改|再|换|更|短|长|加|去掉|删|把|别|不要|重写|语气|换成)|\bshorter\b|\blonger\b|\brewrite\b|\bmake it\b|\btone\b|আরও|ছোট/i;

/** Offline rule engine. Greetings, thanks and questions are conversation; short commands open a tool; an
 * explicit request for content becomes a task; a revision cue in a thread with a draft revises it.
 * Anything else is conversation — a task is never the fallback. */
export function routeIntent(text: string, hasTask: boolean): ChatIntent {
  const value = text.trim();
  const short = value.length <= 12 || value.split(/\s+/).length <= 3;
  if (GREETING.test(value) || THANKS.test(value)) return { type: 'chat' };
  if (short && BRIEF.test(value)) return { type: 'brief' };
  if (short && !TASK_WORDS.test(value)) {
    const tool = TOOL_WORDS.find(([, words]) => words.test(value));
    if (tool) return { type: 'tool', tool: tool[0] };
  }
  // Questions are answered, not turned into drafts — unless they explicitly ask for one ("能帮我写…吗").
  if ((QUESTION.test(value) || BUSINESS.test(value)) && !TASK_WORDS.test(value)) return { type: 'chat' };
  if (hasTask && REVISE_WORDS.test(value)) return { type: 'revise' };
  return TASK_WORDS.test(value) ? { type: 'task' } : { type: 'chat' };
}

const MEMBER_ADD = /(?:加入|录入|新增|添加|加|登记|办|开)(?:一个|一位|个|位)?(?:新)?会员[：:\s]*([A-Za-z0-9][A-Za-z0-9_-]{1,39})|\badd (?:a )?(?:new )?member[:\s]+([A-Za-z0-9][A-Za-z0-9_-]{1,39})/i;
const PRICE_SET = /把?(.{1,30}?)(?:的)?(?:价格|价钱|售价)?(?:改成|改为|调到|调成|定为)\s*(\d{1,7}(?:\.\d{1,2})?)|\bset (?:the )?price of (.{1,40}?) to (\d{1,7}(?:\.\d{1,2})?)/i;
const DELIST = /把?(.{1,30}?)(下架|上架|售罄|停售|恢复售卖)|\b(delist|list|unlist) (.{1,40})/i;
const ORDERING = /(开启|打开|开通|关闭|关掉|停用)(?:顾客)?(?:扫码)?点单|\b(enable|disable|open|close) (?:customer |qr )?ordering/i;

/** Offline rule engine for store operations ("录入会员 11223", "把奶茶价格改成 190", "开启扫码点单"). */
export function routeOps(text: string): AgentOpRequest[] {
  const v = text.trim(), ops: AgentOpRequest[] = [];
  const member = v.match(MEMBER_ADD);
  if (member) ops.push({ name: 'member.create', args: { code: member[1] || member[2] } });
  const price = !member && v.match(PRICE_SET);
  if (price) ops.push({ name: 'product.price', args: { product_name: (price[1] || price[3]).trim(), price: price[2] || price[4] } });
  const status = !member && !price && v.match(DELIST);
  if (status) ops.push({ name: 'product.status', args: { product_name: (status[1] || status[4]).trim(), available: /上架|恢复|^list$/i.test(status[2] || status[3]) } });
  const ordering = v.match(ORDERING);
  if (ordering) ops.push({ name: 'ordering.set', args: { enabled: /开启|打开|开通|enable|open/i.test(ordering[1] || ordering[2]) } });
  return ops;
}

export function threadTitle(text: string): string {
  const single = text.replace(/\s+/g, ' ').trim();
  return single.length > 28 ? single.slice(0, 27) + '…' : single;
}
