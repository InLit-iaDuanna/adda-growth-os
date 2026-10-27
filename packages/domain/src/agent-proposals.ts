/** Operations the Agent proposes and the owner confirms. The Agent never changes the store by itself: it puts
 * resolved operations into a proposal, the conversation shows them as a confirmation card, and only the owner's
 * explicit confirmation — re-checked against the current state and the owner's own permissions — applies them,
 * all in one write. Proposal, decision and each change are audit events, so every decision can be traced. */
import { createHash, randomUUID } from 'node:crypto';
import type { ActorContext, DatabaseState } from './types';
import { resolveOp, runOp, type OpArgs, type StoreOp } from './store-ops';
import { DomainError, requireCondition } from './validation';

export const PROPOSAL_TTL_MS = 30 * 60_000;
export const MAX_PROPOSAL_OPS = 5;

export interface AgentProposal {
  id: string; tenantId: string; storeId: string; threadId: string; messageId: string;
  /** The person whose conversation produced it; only they (or the owner) may decide. */
  requestedBy: string;
  ops: StoreOp[];
  hash: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'expired' | 'failed';
  results: OpArgs[] | null; error: string | null;
  decidedBy: string | null; decidedAt: string | null;
  createdAt: string; expiresAt: string;
}

export const opsHash = (ops: readonly StoreOp[]) => createHash('sha256').update(JSON.stringify(ops)).digest('hex').slice(0, 24);

function audit(state: DatabaseState, actor: ActorContext, p: AgentProposal, action: string, metadata: Record<string, unknown>, now: string) {
  state.auditEvents.push({ id: randomUUID(), tenantId: p.tenantId, storeId: p.storeId, actorUserId: actor.userId, action, resourceType: 'agent_proposal', resourceId: p.id, metadata: { ops: p.ops.map(o => o.name), thread_id: p.threadId, ...metadata }, createdAt: now });
}

/** Resolves what the Agent asked for. Operations that cannot run are reported back, not proposed. */
export function draftProposal(state: DatabaseState, actor: ActorContext, storeId: string, raw: Array<{ name: unknown; args: Record<string, unknown> }>): { ops: StoreOp[]; rejected: Array<{ name: string; error: string }> } {
  const ops: StoreOp[] = [], rejected: Array<{ name: string; error: string }> = [];
  for (const r of raw.slice(0, MAX_PROPOSAL_OPS)) {
    try { ops.push(resolveOp(state, actor, storeId, r.name, r.args)); }
    catch (error) { rejected.push({ name: String(r.name), error: error instanceof DomainError ? error.code : 'op_invalid' }); }
  }
  return { ops, rejected };
}

export function createProposal(state: DatabaseState, actor: ActorContext, storeId: string, threadId: string, messageId: string, ops: StoreOp[], now: string): AgentProposal {
  const p: AgentProposal = { id: randomUUID(), tenantId: actor.tenantId, storeId, threadId, messageId, requestedBy: actor.userId, ops, hash: opsHash(ops), status: 'pending', results: null, error: null, decidedBy: null, decidedAt: null, createdAt: now, expiresAt: new Date(Date.parse(now) + PROPOSAL_TTL_MS).toISOString() };
  (state.agentProposals ??= []).push(p);
  audit(state, actor, p, 'agent.proposal.created', {}, now);
  return p;
}

export function visibleProposal(state: DatabaseState, actor: ActorContext, id: string): AgentProposal {
  const p = (state.agentProposals || []).find(x => x.id === id && x.tenantId === actor.tenantId && actor.storeIds.includes(x.storeId));
  requireCondition(p, 'not_found', 404);
  return p;
}

const decidable = (p: AgentProposal, actor: ActorContext) => p.requestedBy === actor.userId || actor.role === 'OWNER';

/** Applies every operation or none. The card's hash must match: what the owner saw is what runs. */
export function confirmProposal(state: DatabaseState, actor: ActorContext, p: AgentProposal, expectedHash: unknown, now: string): OpArgs[] {
  requireCondition(decidable(p, actor), 'proposal_forbidden', 403);
  requireCondition(p.status === 'pending', 'proposal_decided', 409);
  requireCondition(Date.parse(p.expiresAt) > Date.parse(now), 'proposal_expired', 409);
  requireCondition(expectedHash === p.hash, 'proposal_changed', 409);
  // Re-resolve against the current store: a price or member added meanwhile makes the card stale, not wrong.
  const fresh = p.ops.map(op => resolveOp(state, actor, p.storeId, op.name, op.args));
  requireCondition(opsHash(fresh) === p.hash, 'proposal_stale', 409);
  const results = fresh.map(op => runOp(state, actor, p.storeId, op, { via: 'agent', proposalId: p.id }, now));
  Object.assign(p, { status: 'confirmed', results, decidedBy: actor.userId, decidedAt: now });
  audit(state, actor, p, 'agent.proposal.confirmed', {}, now);
  return results;
}

export function cancelProposal(state: DatabaseState, actor: ActorContext, p: AgentProposal, now: string) {
  requireCondition(decidable(p, actor), 'proposal_forbidden', 403);
  requireCondition(p.status === 'pending', 'proposal_decided', 409);
  Object.assign(p, { status: 'cancelled', decidedBy: actor.userId, decidedAt: now });
  audit(state, actor, p, 'agent.proposal.cancelled', {}, now);
}

/** Marks a proposal that could not be applied (stale, expired, forbidden) so the card stops offering it. */
export function failProposal(state: DatabaseState, actor: ActorContext, p: AgentProposal, code: string, now: string) {
  if (p.status !== 'pending') return;
  Object.assign(p, { status: code === 'proposal_expired' ? 'expired' : 'failed', error: code, decidedBy: actor.userId, decidedAt: now });
  audit(state, actor, p, 'agent.proposal.failed', { error: code }, now);
}

export const publicProposal = (p: AgentProposal, now = new Date().toISOString()) => ({
  id: p.id, ops: p.ops, hash: p.hash, status: p.status === 'pending' && Date.parse(p.expiresAt) <= Date.parse(now) ? 'expired' : p.status,
  results: p.results, error: p.error, decidedBy: p.decidedBy, decidedAt: p.decidedAt, createdAt: p.createdAt, expiresAt: p.expiresAt
});
