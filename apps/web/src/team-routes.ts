/** Store management: the owner manages staff accounts — add an account, assign a role (each role is a fixed,
 * documented set of permissions), reset a password, disable or re-enable. Owners cannot be created, demoted or
 * disabled here, and nobody changes their own role or status, so a store can never lock itself out.
 * Every change is audited (never with a password) and ends the affected person's sessions. */
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { hashPassword, JsonRepository, nowIso, verifyPassword } from '../../../packages/db/src/repository';
import { hasPermission } from '../../../packages/domain/src/auth';
import type { ActorContext, DatabaseState, Role } from '../../../packages/domain/src/types';
import { DomainError, requireCondition } from '../../../packages/domain/src/validation';

interface RouteContext { actor: ActorContext; csrfToken: string }
const reply = (res: ServerResponse, status: number, data: unknown) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };

/** Roles the owner may hand out, in the order the page lists them. */
export const ASSIGNABLE_ROLES: Role[] = ['STORE_MANAGER', 'GROWTH_MANAGER', 'CASHIER', 'LOCAL_REVIEWER', 'ANALYST'];
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
const MIN_PASSWORD = 10;

function checkPassword(value: unknown): string {
  requireCondition(typeof value === 'string' && value.length >= MIN_PASSWORD && value.length <= 200 && new Set(value).size >= 4, 'team_password_weak', 400);
  return value as string;
}

function staffView(state: DatabaseState, actor: ActorContext) {
  const lastSeen = new Map<string, string>();
  for (const s of state.sessions) if (s.tenantId === actor.tenantId && (!lastSeen.get(s.userId) || s.createdAt > lastSeen.get(s.userId)!)) lastSeen.set(s.userId, s.createdAt);
  return state.memberships.filter(m => m.tenantId === actor.tenantId && !m.revokedAt && m.storeIds.some(id => actor.storeIds.includes(id))).flatMap(m => {
    const u = state.users.find(x => x.id === m.userId);
    return u ? [{ user_id: u.id, email: u.email, display_name: u.displayName, role: m.role, status: u.status, store_ids: m.storeIds, is_self: u.id === actor.userId, created_at: u.createdAt, last_sign_in: lastSeen.get(u.id) || null }] : [];
  }).sort((a, b) => (a.role === 'OWNER' ? -1 : 0) - (b.role === 'OWNER' ? -1 : 0) || a.created_at.localeCompare(b.created_at));
}

/** A teammate the owner may change: same tenant, shares a store, not an owner, not themself. */
function editable(state: DatabaseState, actor: ActorContext, userId: string) {
  const m = state.memberships.find(x => x.tenantId === actor.tenantId && x.userId === userId && !x.revokedAt && x.storeIds.some(id => actor.storeIds.includes(id)));
  const u = state.users.find(x => x.id === userId);
  requireCondition(m && u, 'not_found', 404);
  requireCondition(u.id !== actor.userId, 'team_self_change', 409);
  requireCondition(m.role !== 'OWNER' && m.role !== 'PLATFORM_OPERATOR', 'team_owner_protected', 403);
  // Passwords and status are global to the person: never change someone who also belongs to another business.
  requireCondition(!state.memberships.some(x => x.userId === userId && x.tenantId !== actor.tenantId && !x.revokedAt), 'team_shared_account', 409);
  return { m, u };
}

const endSessions = (state: DatabaseState, userId: string, now: string) => { for (const s of state.sessions) if (s.userId === userId && !s.revokedAt) s.revokedAt = now; };
const audit = (state: DatabaseState, actor: ActorContext, action: string, userId: string, metadata: Record<string, string> = {}) =>
  state.auditEvents.push({ id: randomUUID(), tenantId: actor.tenantId, storeId: actor.storeIds[0] || null, actorUserId: actor.userId, action, resourceType: 'user', resourceId: userId, metadata, createdAt: nowIso() });

export async function handleTeamRoute(req: IncomingMessage, res: ServerResponse, url: URL, repository: JsonRepository, context: RouteContext, readBody: () => Promise<Record<string, any>>): Promise<boolean> {
  const path = url.pathname, method = req.method || 'GET', actor = context.actor;
  if (!path.startsWith('/api/team')) return false;
  const selfPassword = path === '/api/team/me/password';
  // Anyone may change their own password (with the current one); everything else is the owner's.
  requireCondition(selfPassword || hasPermission(actor, 'settings:manage'), 'forbidden', 403);
  if (method !== 'GET') {
    requireCondition(req.headers['x-csrf-token'] === context.csrfToken, 'csrf_failed', 403);
    if (req.headers.origin) requireCondition(req.headers.origin === `http://${req.headers.host}` || req.headers.origin === `https://${req.headers.host}`, 'origin_invalid', 403);
  }
  if (path === '/api/team' && method === 'GET') { reply(res, 200, { items: staffView(repository.snapshot(), actor), roles: ASSIGNABLE_ROLES }); return true; }
  requireCondition(method === 'POST', 'not_found', 404);
  const body = await readBody();

  if (selfPassword) {
    const password = checkPassword(body.new_password);
    await repository.mutate(state => {
      const u = state.users.find(x => x.id === actor.userId)!;
      requireCondition(typeof body.current_password === 'string' && verifyPassword(body.current_password, u.passwordHash), 'team_current_password_wrong', 403);
      u.passwordHash = hashPassword(password);
      // Other devices are signed out; this one keeps its session.
      for (const s of state.sessions) if (s.userId === u.id && !s.revokedAt && s.csrfToken !== context.csrfToken) s.revokedAt = nowIso();
      audit(state, actor, 'team.password.self', u.id);
    });
    reply(res, 200, { ok: true }); return true;
  }

  if (path === '/api/team') {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const name = typeof body.display_name === 'string' ? body.display_name.trim() : '';
    requireCondition(EMAIL.test(email), 'team_email_invalid', 400);
    requireCondition(name.length >= 1 && name.length <= 60, 'team_name_required', 400);
    requireCondition(ASSIGNABLE_ROLES.includes(body.role), 'team_role_invalid', 400);
    const password = checkPassword(body.password);
    const created = await repository.mutate(state => {
      requireCondition(!state.users.some(u => u.email === email), 'team_email_taken', 409);
      const storeIds = Array.isArray(body.store_ids) && body.store_ids.length ? body.store_ids : actor.storeIds;
      requireCondition(storeIds.every((id: unknown) => typeof id === 'string' && actor.storeIds.includes(id)), 'not_found', 404);
      const now = nowIso(), user = { id: randomUUID(), email, displayName: name, passwordHash: hashPassword(password), status: 'active' as const, createdAt: now };
      state.users.push(user);
      state.memberships.push({ id: randomUUID(), tenantId: actor.tenantId, userId: user.id, role: body.role, storeIds, revokedAt: null });
      audit(state, actor, 'team.created', user.id, { role: body.role });
      return user.id;
    });
    reply(res, 201, { item: staffView(repository.snapshot(), actor).find(x => x.user_id === created) }); return true;
  }
  const match = path.match(/^\/api\/team\/([^/]+)\/(role|password|status)$/);
  if (!match) throw new DomainError('not_found', 404);
  const userId = decodeURIComponent(match[1]), action = match[2];
  await repository.mutate(state => {
    const { m, u } = editable(state, actor, userId), now = nowIso();
    if (action === 'role') {
      requireCondition(ASSIGNABLE_ROLES.includes(body.role), 'team_role_invalid', 400);
      if (m.role !== body.role) { audit(state, actor, 'team.role', u.id, { from: m.role, to: body.role }); m.role = body.role; endSessions(state, u.id, now); }
    }
    if (action === 'password') { u.passwordHash = hashPassword(checkPassword(body.password)); endSessions(state, u.id, now); audit(state, actor, 'team.password.reset', u.id); }
    if (action === 'status') {
      requireCondition(body.status === 'active' || body.status === 'disabled', 'team_status_invalid', 400);
      if (u.status !== body.status) { u.status = body.status; if (body.status === 'disabled') endSessions(state, u.id, now); audit(state, actor, 'team.status', u.id, { to: body.status }); }
    }
  });
  reply(res, 200, { item: staffView(repository.snapshot(), actor).find(x => x.user_id === userId) }); return true;
}
