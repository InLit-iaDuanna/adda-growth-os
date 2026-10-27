/** The Agent's long-term memory, structured after the open-source agent-memory designs:
 *  - core blocks that are always in context (Letta/MemGPT): a store block shared by everyone at the store and
 *    a block per person — small, capped, edited in place by add / update / forget;
 *  - fact operations with history (mem0): an update supersedes the old entry instead of overwriting it, and a
 *    forgotten entry is kept as such, so the owner can see what the Agent knew and when;
 *  - namespaces (LangMem): every entry is scoped to tenant + store, and to a person when it is about them.
 * Conversation history (episodic memory) is not stored here; the turn builds it from the thread itself.
 * Only what the people at the store said is remembered — never text from customers or data — and nothing
 * that looks like a phone number or e-mail address. */
import { randomUUID } from 'node:crypto';
import type { ActorContext, DatabaseState } from './types';
import { requireCondition } from './validation';

export const MEMORY_KINDS = ['preference', 'fact', 'instruction'] as const;
export type MemoryKind = typeof MEMORY_KINDS[number];
export type MemoryScope = 'store' | 'person';

export interface AgentMemory {
  id: string; tenantId: string; storeId: string;
  /** null: about the store, visible to everyone there; otherwise about this person only. */
  userId: string | null;
  kind: MemoryKind; text: string;
  status: 'active' | 'superseded' | 'forgotten';
  source: 'agent' | 'manual'; threadId: string | null; messageId: string | null;
  supersedes: string | null;
  createdBy: string; createdAt: string; updatedAt: string;
}

export interface MemoryOp { op: 'add' | 'update' | 'forget'; id?: string; scope?: MemoryScope; kind?: MemoryKind; text?: string }
export interface MemoryOutcome { added: number; updated: number; forgotten: number; texts: string[]; rejected: number }

/** Per block; beyond it the oldest entry of that block is forgotten first, like a fixed-size core block. */
export const MEMORY_BLOCK_LIMIT = 40;
const MAX_TEXT = 200;
const PERSONAL = /\d{7,}|@[a-z0-9-]+\./i;

const clean = (value: unknown) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT) : '';
const inBlock = (m: AgentMemory, tenantId: string, storeId: string, userId: string | null) => m.tenantId === tenantId && m.storeId === storeId && m.userId === userId;
const visible = (m: AgentMemory, actor: ActorContext, storeId: string) => m.tenantId === actor.tenantId && m.storeId === storeId && (m.userId === null || m.userId === actor.userId);

function audit(state: DatabaseState, actor: ActorContext, storeId: string, action: string, m: AgentMemory, now: string) {
  state.auditEvents.push({ id: randomUUID(), tenantId: actor.tenantId, storeId, actorUserId: actor.userId, action, resourceType: 'agent_memory', resourceId: m.id, metadata: { scope: m.userId ? 'person' : 'store', kind: m.kind, source: m.source, thread_id: m.threadId }, createdAt: now });
}

/** The two core blocks, newest first, as the Agent sees them (ids let it update or forget an entry). */
export function memoryBlocks(state: DatabaseState, actor: ActorContext, storeId: string) {
  const active = (state.agentMemories || []).filter(m => m.status === 'active' && visible(m, actor, storeId)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const view = (m: AgentMemory) => ({ id: m.id, kind: m.kind, text: m.text, since: m.createdAt.slice(0, 10) });
  return { store: active.filter(m => !m.userId).map(view), about_you: active.filter(m => m.userId).map(view) };
}

export function listMemories(state: DatabaseState, actor: ActorContext, storeId: string, includeHistory = false) {
  return (state.agentMemories || []).filter(m => visible(m, actor, storeId) && (includeHistory || m.status === 'active')).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(m => ({ id: m.id, scope: m.userId ? 'person' : 'store', kind: m.kind, text: m.text, status: m.status, source: m.source, threadId: m.threadId, createdAt: m.createdAt, updatedAt: m.updatedAt, supersedes: m.supersedes }));
}

function add(state: DatabaseState, actor: ActorContext, storeId: string, op: MemoryOp, origin: Pick<AgentMemory, 'source' | 'threadId' | 'messageId'>, supersedes: AgentMemory | null, now: string): AgentMemory {
  const text = clean(op.text);
  requireCondition(text.length >= 2 && !PERSONAL.test(text), 'memory_text_invalid', 400);
  const userId = supersedes ? supersedes.userId : op.scope === 'person' ? actor.userId : null;
  const kind = MEMORY_KINDS.includes(op.kind as MemoryKind) ? op.kind as MemoryKind : supersedes?.kind || 'fact';
  const memories = state.agentMemories ??= [];
  const block = memories.filter(m => m.status === 'active' && inBlock(m, actor.tenantId, storeId, userId) && m.id !== supersedes?.id);
  requireCondition(!block.some(m => m.text.toLowerCase() === text.toLowerCase()), 'memory_duplicate', 409);
  for (const old of block.sort((a, b) => a.updatedAt.localeCompare(b.updatedAt)).slice(0, Math.max(0, block.length - MEMORY_BLOCK_LIMIT + 1))) {
    old.status = 'forgotten'; old.updatedAt = now; audit(state, actor, storeId, 'agent.memory.evicted', old, now);
  }
  const memory: AgentMemory = { id: randomUUID(), tenantId: actor.tenantId, storeId, userId, kind, text, status: 'active', ...origin, supersedes: supersedes?.id || null, createdBy: actor.userId, createdAt: now, updatedAt: now };
  memories.push(memory);
  if (supersedes) { supersedes.status = 'superseded'; supersedes.updatedAt = now; }
  audit(state, actor, storeId, supersedes ? 'agent.memory.updated' : 'agent.memory.added', memory, now);
  return memory;
}

function find(state: DatabaseState, actor: ActorContext, storeId: string, id: unknown): AgentMemory {
  const m = (state.agentMemories || []).find(x => x.id === id && x.status === 'active' && visible(x, actor, storeId));
  requireCondition(m, 'memory_not_found', 404);
  return m;
}

export function forgetMemory(state: DatabaseState, actor: ActorContext, storeId: string, id: unknown, now: string): AgentMemory {
  const m = find(state, actor, storeId, id);
  m.status = 'forgotten'; m.updatedAt = now;
  audit(state, actor, storeId, 'agent.memory.forgotten', m, now);
  return m;
}

export function addMemory(state: DatabaseState, actor: ActorContext, storeId: string, op: MemoryOp, origin: Pick<AgentMemory, 'source' | 'threadId' | 'messageId'>, now: string): AgentMemory {
  return add(state, actor, storeId, op, origin, op.op === 'update' ? find(state, actor, storeId, op.id) : null, now);
}

/** Applies the Agent's memory edits from one turn. An edit that fails validation is skipped, not fatal. */
export function applyMemoryOps(state: DatabaseState, actor: ActorContext, storeId: string, ops: MemoryOp[], origin: { threadId: string; messageId: string }, now: string): MemoryOutcome {
  const out: MemoryOutcome = { added: 0, updated: 0, forgotten: 0, texts: [], rejected: 0 };
  for (const op of ops.slice(0, 3)) {
    try {
      if (op.op === 'forget') { const m = forgetMemory(state, actor, storeId, op.id, now); out.forgotten += 1; out.texts.push('− ' + m.text); }
      else if (op.op === 'add' || op.op === 'update') { const m = addMemory(state, actor, storeId, op, { source: 'agent', ...origin }, now); out[op.op === 'add' ? 'added' : 'updated'] += 1; out.texts.push(m.text); }
      else out.rejected += 1;
    } catch { out.rejected += 1; }
  }
  return out;
}
