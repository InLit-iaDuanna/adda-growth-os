/** The Agent's memory, the store's operation log (every decision, by whom and how), store operations run from
 * the owner's own forms, and the customer-ordering settings (link + QR code). */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { JsonRepository, nowIso } from '../../../packages/db/src/repository';
import { hasPermission } from '../../../packages/domain/src/auth';
import type { ActorContext, DatabaseState } from '../../../packages/domain/src/types';
import { addMemory, forgetMemory, listMemories, MEMORY_KINDS, type MemoryKind } from '../../../packages/domain/src/agent-memory';
import { resolveOp, runOp } from '../../../packages/domain/src/store-ops';
import { qrSvg } from '../../../packages/domain/src/qr';
import { DomainError, requireCondition } from '../../../packages/domain/src/validation';

interface RouteContext { actor: ActorContext; csrfToken: string }
const reply = (res: ServerResponse, status: number, data: unknown) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };
const AUDIT_LIMIT = 200;

function validStore(state: DatabaseState, actor: ActorContext, id: unknown): string {
  requireCondition(typeof id === 'string' && actor.storeIds.includes(id) && state.stores.some(s => s.id === id && s.tenantId === actor.tenantId && s.status === 'active'), 'not_found', 404);
  return id as string;
}

/** Public base URL for links customers open: the host the owner is using, behind the proxy's scheme. */
export function publicOrigin(req: IncomingMessage): string {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https' ? 'https' : 'http';
  return `${proto}://${req.headers.host}`;
}

/** Audit metadata shown in the log: plain values only, nothing that looks like a secret. */
const SAFE_META = /^(via|proposal_id|code|name|price_minor|old_price_minor|product_id|scenario|speed|backfill_days|duration_min|runs|note|ops|thread_id|title|scope|kind|source|role|status|order|amount_minor|customer_order|error|email|display_name)$/;
function auditView(state: DatabaseState, e: DatabaseState['auditEvents'][number]) {
  const user = state.users.find(u => u.id === e.actorUserId);
  const meta = Object.fromEntries(Object.entries(e.metadata || {}).filter(([k, v]) => SAFE_META.test(k) && (typeof v !== 'object' || Array.isArray(v))).map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : v]));
  return { id: e.id, action: e.action, resourceType: e.resourceType, resourceId: e.resourceId, actor: user?.displayName || user?.email || e.actorUserId, meta, createdAt: e.createdAt };
}

export function orderingView(state: DatabaseState, storeId: string, origin: string) {
  const store = state.stores.find(s => s.id === storeId)!;
  const url = `${origin}/s/${encodeURIComponent(store.slug)}/order`, join = `${origin}/s/${encodeURIComponent(store.slug)}/join`;
  return { enabled: !!store.ordering?.enabled, note: store.ordering?.note || null, updatedAt: store.ordering?.updatedAt || null, url, qr: qrSvg(url, { size: 220 }), joinUrl: join, joinQr: qrSvg(join, { size: 220 }) };
}

export async function handleAgentRoute(req: IncomingMessage, res: ServerResponse, url: URL, repository: JsonRepository, context: RouteContext, readBody: () => Promise<Record<string, any>>): Promise<boolean> {
  const path = url.pathname, method = req.method || 'GET', actor = context.actor;
  if (!path.startsWith('/api/assistant/memory') && path !== '/api/audit' && path !== '/api/store-ops' && path !== '/api/ordering') return false;
  if (method !== 'GET') {
    requireCondition(req.headers['x-csrf-token'] === context.csrfToken, 'csrf_failed', 403);
    if (req.headers.origin) requireCondition(req.headers.origin === `http://${req.headers.host}` || req.headers.origin === `https://${req.headers.host}`, 'origin_invalid', 403);
  }

  if (path === '/api/assistant/memory') {
    requireCondition(hasPermission(actor, 'report:read'), 'chat_forbidden', 403);
    if (method === 'GET') {
      const state = repository.snapshot(), storeId = validStore(state, actor, url.searchParams.get('store_id') || actor.storeIds[0]);
      reply(res, 200, { items: listMemories(state, actor, storeId, url.searchParams.get('history') === '1') }); return true;
    }
    const body = await readBody();
    const memory = await repository.mutate(state => {
      const storeId = validStore(state, actor, body.store_id);
      // A store-wide memory changes what the Agent tells everyone there; only the owner sets those by hand.
      requireCondition(body.scope === 'person' || hasPermission(actor, 'settings:manage'), 'memory_forbidden', 403);
      return addMemory(state, actor, storeId, { op: 'add', scope: body.scope === 'person' ? 'person' : 'store', kind: MEMORY_KINDS.includes(body.kind) ? body.kind as MemoryKind : 'fact', text: body.text }, { source: 'manual', threadId: null, messageId: null }, nowIso());
    });
    reply(res, 201, { id: memory.id }); return true;
  }
  const forget = path.match(/^\/api\/assistant\/memory\/([^/]+)\/forget$/);
  if (forget && method === 'POST') {
    requireCondition(hasPermission(actor, 'report:read'), 'chat_forbidden', 403);
    const body = await readBody();
    await repository.mutate(state => {
      const storeId = validStore(state, actor, body.store_id);
      const target = (state.agentMemories || []).find(m => m.id === decodeURIComponent(forget[1]));
      requireCondition(!target || target.userId === actor.userId || hasPermission(actor, 'settings:manage'), 'memory_forbidden', 403);
      forgetMemory(state, actor, storeId, decodeURIComponent(forget[1]), nowIso());
    });
    reply(res, 200, { ok: true }); return true;
  }

  if (path === '/api/audit' && method === 'GET') {
    requireCondition(hasPermission(actor, 'settings:manage'), 'audit_forbidden', 403);
    const state = repository.snapshot(), storeId = validStore(state, actor, url.searchParams.get('store_id') || actor.storeIds[0]);
    const filter = url.searchParams.get('filter');
    const items = state.auditEvents.filter(e => e.tenantId === actor.tenantId && (e.storeId === storeId || e.storeId === null))
      .filter(e => filter === 'agent' ? e.action.startsWith('agent.') || (e.metadata as Record<string, unknown>)?.via === 'agent' : true)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, AUDIT_LIMIT).map(e => auditView(state, e));
    reply(res, 200, { items }); return true;
  }

  if (path === '/api/store-ops' && method === 'POST') {
    const body = await readBody();
    const result = await repository.mutate(state => {
      const storeId = validStore(state, actor, body.store_id);
      const op = resolveOp(state, actor, storeId, body.op, body.args && typeof body.args === 'object' ? body.args : {});
      return runOp(state, actor, storeId, op, { via: 'manual' }, nowIso());
    });
    reply(res, 200, { result }); return true;
  }

  if (path === '/api/ordering' && method === 'GET') {
    requireCondition(hasPermission(actor, 'report:read') || hasPermission(actor, 'pos:checkout'), 'ordering_forbidden', 403);
    const state = repository.snapshot(), storeId = validStore(state, actor, url.searchParams.get('store_id') || actor.storeIds[0]);
    reply(res, 200, orderingView(state, storeId, publicOrigin(req))); return true;
  }
  throw new DomainError('not_found', 404);
}
