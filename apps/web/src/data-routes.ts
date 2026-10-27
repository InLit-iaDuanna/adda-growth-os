/** Dashboard, cash-register (POS) connections, the POS push API and the demo simulator.
 * The push API authenticates with a per-connection bearer token, not a session; everything else is session +
 * CSRF scoped to the actor's stores. */
import { createHash, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AppConfig } from '../../../packages/adapters/src/config';
import { JsonRepository, nowIso } from '../../../packages/db/src/repository';
import { hasBrandPermission, hasPermission } from '../../../packages/domain/src/auth';
import type { ActorContext, DatabaseState } from '../../../packages/domain/src/types';
import { storeDashboard } from '../../../packages/domain/src/dashboard';
import { calculateMetrics } from '../../../packages/domain/src/metric-service';
import { connectionForToken, ingestPosOrder, ingestPosRefund, newPosToken, posTokenHash, publicConnection, touchConnection, type PosConnection } from '../../../packages/domain/src/pos';
import { SIM_BACKFILL_DAYS, SIM_DURATIONS_MIN, SIM_SCENARIOS, SIM_SPEEDS, simulationMenu } from '../../../packages/domain/src/simulator';
import { DomainError, requireCondition } from '../../../packages/domain/src/validation';
import { resolveOp, runOp } from '../../../packages/domain/src/store-ops';
import { expireStale, tillQueue } from '../../../packages/domain/src/customer-orders';

interface RouteContext { actor: ActorContext; csrfToken: string }
const reply = (res: ServerResponse, status: number, data: unknown) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };
const MAX_PUSH_ORDERS = 500;
/** Per connection (push) or per cashier (till), per minute — counted in orders, not requests. */
const PUSH_ORDERS_PER_MINUTE = 600;
const CHECKOUTS_PER_MINUTE = 30;

function validStore(state: DatabaseState, actor: ActorContext, id: unknown): string {
  requireCondition(typeof id === 'string' && actor.storeIds.includes(id) && state.stores.some(s => s.id === id && s.tenantId === actor.tenantId && s.status === 'active'), 'not_found', 404);
  return id as string;
}

/** Fixed one-minute windows, so a misbehaving register or till cannot flood the file store. */
const windows = new Map<string, { start: number; count: number }>();
export function allow(key: string, weight: number, limit: number): boolean {
  const now = Date.now(), w = windows.get(key);
  if (!w || now - w.start > 60_000) { windows.set(key, { start: now, count: weight }); return weight <= limit; }
  w.count += weight;
  return w.count <= limit;
}

/** POST /api/pos/v1/{orders,refunds,heartbeat} with `Authorization: Bearer adda_pos_…`. */
export async function handlePosPush(req: IncomingMessage, res: ServerResponse, url: URL, repository: JsonRepository, config: AppConfig, readBody: () => Promise<Record<string, any>>): Promise<boolean> {
  const match = url.pathname.match(/^\/api\/pos\/v1\/(orders|refunds|heartbeat)$/);
  if (!match) return false;
  requireCondition(req.method === 'POST', 'method_not_allowed', 405);
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  const known = connectionForToken(repository.snapshot(), token, config.sessionSecret);
  requireCondition(known, 'pos_token_invalid', 401);
  const body = await readBody();
  const weight = Array.isArray(body.orders) ? body.orders.length : Array.isArray(body.refunds) ? body.refunds.length : 1;
  requireCondition(allow('push:' + known.id, Math.max(1, Math.min(weight, MAX_PUSH_ORDERS)), PUSH_ORDERS_PER_MINUTE), 'pos_rate_limited', 429);
  const result = await repository.mutate(state => {
    const c = (state.posConnections || []).find(x => x.id === known.id && x.status === 'active');
    requireCondition(c, 'pos_token_invalid', 401);
    const now = nowIso();
    if (match[1] === 'heartbeat') { touchConnection(state, c, now, body.complete_through ?? null); return { ok: true, last_seen_at: now }; }
    const list = match[1] === 'orders' ? body.orders : body.refunds;
    requireCondition(Array.isArray(list) && list.length > 0 && list.length <= MAX_PUSH_ORDERS, 'pos_batch_invalid', 400);
    let accepted = 0, duplicates = 0;
    const errors: Array<{ index: number; error_code: string }> = [];
    list.forEach((item: any, index: number) => {
      try {
        if (match[1] === 'orders') { const r = ingestPosOrder(state, c, item || {}, now); if (r.created) accepted += 1; else duplicates += 1; }
        else { ingestPosRefund(state, c, item || {}, now); accepted += 1; }
      } catch (error) { errors.push({ index, error_code: error instanceof DomainError ? error.code : 'pos_item_invalid' }); }
    });
    if (body.complete_through && !errors.length) touchConnection(state, c, now, body.complete_through);
    return { accepted, duplicates, errors };
  });
  const rejectedAll = 'errors' in result && !!result.errors?.length && !result.accepted && !result.duplicates;
  reply(res, rejectedAll ? 400 : 200, result);
  return true;
}

function connectionsView(state: DatabaseState, actor: ActorContext, storeId: string, config: AppConfig) {
  const connections = (state.posConnections || []).filter(c => c.tenantId === actor.tenantId && c.storeId === storeId).map(publicConnection);
  const runs = (state.simulatorRuns || []).filter(r => r.tenantId === actor.tenantId && r.storeId === storeId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const tenant = state.tenants.find(t => t.id === actor.tenantId);
  return {
    connections, push_path: '/api/pos/v1/orders',
    simulator: { allowed: tenant?.mode === 'demo' || tenant?.mode === 'test', menu: simulationMenu(state, actor.tenantId, storeId).length, run: runs[0] ? (({ lease: _l, ...r }) => r)(runs[0]) : null, scenarios: SIM_SCENARIOS, speeds: SIM_SPEEDS, backfill_days: SIM_BACKFILL_DAYS, durations: SIM_DURATIONS_MIN, ai: config.aiProvider === 'codebuddy_cli' }
  };
}

const REGISTER_SOURCE = 'pos_register';
const MAX_CART_LINES = 30;

/** The store's own till: created on first use, one per store. */
function registerConnection(state: DatabaseState, actor: ActorContext, storeId: string, now: string): PosConnection {
  state.posConnections ??= [];
  let c = state.posConnections.find(x => x.storeId === storeId && x.kind === 'register' && x.status === 'active');
  if (!c) { c = { id: randomUUID(), tenantId: actor.tenantId, storeId, name: '收银台 · Till', kind: 'register', source: REGISTER_SOURCE, tokenHash: null, tokenHint: null, status: 'active', lastSeenAt: null, orderCount: 0, createdBy: actor.userId, createdAt: now, updatedAt: now }; state.posConnections.push(c); }
  return c;
}

function registerView(state: DatabaseState, actor: ActorContext, storeId: string) {
  const c = (state.posConnections || []).find(x => x.storeId === storeId && x.kind === 'register' && x.status === 'active');
  const dash = storeDashboard(state, actor.tenantId, storeId);
  const mine = c ? dash.feed.filter(o => o.source === c.source).slice(0, 10) : [];
  const refunded = new Set(state.refunds.filter(r => r.storeId === storeId && r.source === REGISTER_SOURCE).map(r => r.externalOrderId));
  return {
    menu: simulationMenu(state, actor.tenantId, storeId), currency: state.stores.find(s => s.id === storeId)?.currency,
    today: { orders: dash.today.orders, revenueMinor: dash.today.revenueMinor },
    recent: mine.map(o => ({ ...o, refunded: refunded.has(o.externalOrderId) })),
    // Cashiers type the member's code; only roles that may read members get a pick list.
    members: hasPermission(actor, 'outreach:read') ? state.members.filter(m => m.tenantId === actor.tenantId && m.storeId === storeId).slice(-200).map(m => ({ id: m.id, label: m.displayName || m.externalMemberId })) : null,
    canRefundAll: hasPermission(actor, 'campaign:create'),
    // Customer QR orders waiting to be paid, being made, or ready for pickup.
    ordering: !!state.stores.find(s => s.id === storeId)?.ordering?.enabled,
    queue: tillQueue(state, storeId, new Date().toISOString())
  };
}

/** Cashier H5: menu, checkout and refunds. Prices come from approved price versions, never from the client. */
async function handleRegister(req: IncomingMessage, res: ServerResponse, url: URL, repository: JsonRepository, actor: ActorContext, readBody: () => Promise<Record<string, any>>): Promise<boolean> {
  const path = url.pathname, method = req.method || 'GET';
  if (!path.startsWith('/api/pos/register') && !path.startsWith('/api/pos/queue/') && path !== '/api/pos/checkout') return false;
  requireCondition(hasPermission(actor, 'pos:checkout'), 'forbidden', 403);
  if (path === '/api/pos/register' && method === 'GET') {
    const state = repository.snapshot();
    reply(res, 200, registerView(state, actor, validStore(state, actor, url.searchParams.get('store_id') || actor.storeIds[0]))); return true;
  }
  requireCondition(method === 'POST', 'not_found', 404);
  const body = await readBody();
  if (path === '/api/pos/checkout') {
    requireCondition(allow('till:' + actor.userId, 1, CHECKOUTS_PER_MINUTE), 'pos_rate_limited', 429);
    requireCondition(typeof body.request_key === 'string' && body.request_key.length >= 8 && body.request_key.length <= 120, 'request_key_required', 400);
    requireCondition(Array.isArray(body.items) && body.items.length > 0 && body.items.length <= MAX_CART_LINES, 'pos_cart_empty', 400);
    const result = await repository.mutate(state => {
      const storeId = validStore(state, actor, body.store_id), now = nowIso();
      const menu = simulationMenu(state, actor.tenantId, storeId, now);
      const items = body.items.map((line: any) => {
        const m = menu.find(x => x.id === line?.product_id);
        requireCondition(m, 'pos_item_product_unknown', 400);
        requireCondition(Number.isSafeInteger(line.qty) && line.qty > 0 && line.qty <= 99, 'pos_items_invalid', 400);
        return { product_id: m.id, name: m.name, qty: line.qty, unit_minor: m.priceMinor };
      });
      const code = typeof body.member_code === 'string' ? body.member_code.trim() : '';
      const member = typeof body.member_id === 'string' && body.member_id && hasPermission(actor, 'outreach:read') ? state.members.find(x => x.id === body.member_id && x.tenantId === actor.tenantId && x.storeId === storeId)
        : code ? state.members.find(x => x.externalMemberId === code && x.tenantId === actor.tenantId && x.storeId === storeId) : undefined;
      requireCondition(member || (!body.member_id && !code), 'pos_member_unknown', 400);
      const memberId = member?.id ?? null;
      const c = registerConnection(state, actor, storeId, now);
      // The request key makes a double-tapped "checkout" one order, not two.
      const externalOrderId = 'R-' + createHash('sha256').update(storeId + ':' + body.request_key).digest('hex').slice(0, 12).toUpperCase();
      const replay = state.orders.find(o => o.tenantId === actor.tenantId && o.storeId === storeId && o.source === c.source && o.externalOrderId === externalOrderId && o.active);
      if (replay) return { order: { id: replay.id, externalOrderId: replay.externalOrderId, amountMinor: replay.amountPaidMinor, paidAt: replay.paidAt, items: replay.items }, created: false };
      const { order, created } = ingestPosOrder(state, c, { external_order_id: externalOrderId, paid_at: now, amount_minor: items.reduce((s: number, i: any) => s + i.qty * i.unit_minor, 0), items, member_id: memberId }, now);
      touchConnection(state, c, now, now);
      if (created) state.auditEvents.push({ id: randomUUID(), tenantId: actor.tenantId, storeId, actorUserId: actor.userId, action: 'pos.checkout', resourceType: 'order', resourceId: order.id, metadata: { amount_minor: order.amountPaidMinor }, createdAt: now });
      return { order: { id: order.id, externalOrderId: order.externalOrderId, amountMinor: order.amountPaidMinor, paidAt: order.paidAt, items: order.items }, created };
    });
    const state = repository.snapshot();
    reply(res, result.created ? 201 : 200, { ...result, register: registerView(state, actor, validStore(state, actor, body.store_id)) }); return true;
  }
  const queued = path.match(/^\/api\/pos\/queue\/([^/]+)\/(settle|ready|done|cancel)$/);
  if (queued) {
    await repository.mutate(state => {
      const storeId = validStore(state, actor, body.store_id), now = nowIso();
      expireStale(state, storeId, now);
      const o = (state.customerOrders || []).find(x => x.id === decodeURIComponent(queued[1]) && x.storeId === storeId && x.tenantId === actor.tenantId);
      requireCondition(o, 'not_found', 404);
      const step = queued[2];
      const from = { settle: 'pending', ready: 'paid', done: 'ready', cancel: 'pending' }[step];
      requireCondition(o.status === from, 'customer_order_state', 409);
      if (step === 'settle') {
        // Payment taken at the counter: now, and only now, it becomes an order — through the till's own path.
        const c = registerConnection(state, actor, storeId, now);
        const member = o.memberCode ? state.members.find(m => m.tenantId === actor.tenantId && m.storeId === storeId && m.externalMemberId.toLowerCase() === o.memberCode!.toLowerCase()) : undefined;
        const externalOrderId = `C-${o.storeDate.replace(/-/g, '')}-${o.code}`;
        const { order } = ingestPosOrder(state, c, { external_order_id: externalOrderId, paid_at: now, amount_minor: o.totalMinor, items: o.items.map(i => ({ product_id: i.productId, name: i.name, qty: i.qty, unit_minor: i.unitMinor })), member_id: member?.id ?? null }, now);
        touchConnection(state, c, now, now);
        Object.assign(o, { status: 'paid', orderId: order.id, externalOrderId, settledBy: actor.userId, settledAt: now });
        state.auditEvents.push({ id: randomUUID(), tenantId: actor.tenantId, storeId, actorUserId: actor.userId, action: 'pos.checkout', resourceType: 'order', resourceId: order.id, metadata: { amount_minor: order.amountPaidMinor, customer_order: o.code }, createdAt: now });
      } else {
        o.status = step === 'ready' ? 'ready' : step === 'done' ? 'done' : 'cancelled';
        if (step === 'cancel') state.auditEvents.push({ id: randomUUID(), tenantId: actor.tenantId, storeId, actorUserId: actor.userId, action: 'customer_order.cancelled', resourceType: 'customer_order', resourceId: o.id, metadata: { customer_order: o.code }, createdAt: now });
      }
      o.updatedAt = now;
    });
    const state = repository.snapshot();
    reply(res, 200, { register: registerView(state, actor, validStore(state, actor, body.store_id)) }); return true;
  }
  if (path === '/api/pos/register/heartbeat') {
    await repository.mutate(state => { const storeId = validStore(state, actor, body.store_id), now = nowIso(); touchConnection(state, registerConnection(state, actor, storeId, now), now, now); });
    reply(res, 200, { ok: true }); return true;
  }
  if (path === '/api/pos/register/refund') {
    await repository.mutate(state => {
      const storeId = validStore(state, actor, body.store_id), now = nowIso();
      const c = registerConnection(state, actor, storeId, now);
      const order = state.orders.find(o => o.id === body.order_id && o.storeId === storeId && o.tenantId === actor.tenantId && o.source === c.source && o.active);
      requireCondition(order, 'not_found', 404);
      requireCondition(Date.now() - Date.parse(order.paidAt) <= 24 * 3_600_000, 'pos_refund_window_closed', 409);
      // A cashier refunds only orders they rang up; managers may refund any till order.
      const ringer = state.auditEvents.find(e => e.action === 'pos.checkout' && e.resourceId === order.id)?.actorUserId;
      requireCondition(hasPermission(actor, 'campaign:create') || ringer === actor.userId, 'pos_refund_not_yours', 403);
      ingestPosRefund(state, c, { external_adjustment_id: order.externalOrderId + '-R', external_order_id: order.externalOrderId, occurred_at: now, amount_minor: order.amountPaidMinor }, now);
      state.auditEvents.push({ id: randomUUID(), tenantId: actor.tenantId, storeId, actorUserId: actor.userId, action: 'pos.refund', resourceType: 'order', resourceId: order.id, metadata: { amount_minor: order.amountPaidMinor }, createdAt: now });
    });
    const state = repository.snapshot();
    reply(res, 200, { register: registerView(state, actor, validStore(state, actor, body.store_id)) }); return true;
  }
  throw new DomainError('not_found', 404);
}

export async function handleDataRoute(req: IncomingMessage, res: ServerResponse, url: URL, repository: JsonRepository, config: AppConfig, context: RouteContext, readBody: () => Promise<Record<string, any>>): Promise<boolean> {
  const path = url.pathname, method = req.method || 'GET', actor = context.actor;
  if (path !== '/api/dashboard' && !path.startsWith('/api/pos/') && !path.startsWith('/api/simulator/')) return false;
  if (method !== 'GET') {
    requireCondition(req.headers['x-csrf-token'] === context.csrfToken, 'csrf_failed', 403);
    if (req.headers.origin) requireCondition(req.headers.origin === `http://${req.headers.host}` || req.headers.origin === `https://${req.headers.host}`, 'origin_invalid', 403);
  }

  if (path === '/api/dashboard' && method === 'GET') {
    requireCondition(hasPermission(actor, 'report:read'), 'forbidden', 403);
    const state = repository.snapshot(), storeId = validStore(state, actor, url.searchParams.get('store_id') || actor.storeIds[0]);
    const now = nowIso(), metrics = calculateMetrics(state, actor, storeId, now);
    reply(res, 200, { ...storeDashboard(state, actor.tenantId, storeId, now), quality: metrics.freshness.quality, missing_reason: metrics.freshness.missingReason, coverage: metrics.sourceCoverage,
      cumulative: metrics.freshness.quality === 'missing' ? null : metrics.bundle.summary, simulator: (state.simulatorRuns || []).filter(r => r.tenantId === actor.tenantId && r.storeId === storeId && ['planning', 'running'].includes(r.status)).map(r => ({ status: r.status, scenario: r.scenario, speed: r.speed }))[0] || null });
    return true;
  }

  if (await handleRegister(req, res, url, repository, actor, readBody)) return true;
  requireCondition(hasBrandPermission(actor, 'import:write'), 'forbidden', 403);
  if (path === '/api/pos/connections' && method === 'GET') {
    const state = repository.snapshot(), storeId = validStore(state, actor, url.searchParams.get('store_id') || actor.storeIds[0]);
    reply(res, 200, connectionsView(state, actor, storeId, config)); return true;
  }
  const body = method === 'POST' ? await readBody() : {};
  if (path === '/api/pos/connections' && method === 'POST') {
    requireCondition(hasPermission(actor, 'integration:manage'), 'forbidden', 403);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    requireCondition(name.length >= 1 && name.length <= 60, 'pos_name_required', 400);
    const { token, hint } = newPosToken();
    const result = await repository.mutate(state => {
      const storeId = validStore(state, actor, body.store_id);
      state.posConnections ??= [];
      requireCondition(state.posConnections.filter(c => c.storeId === storeId && c.status === 'active' && c.kind === 'push_api').length < 10, 'pos_connection_limit', 409);
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) || 'pos';
      const now = nowIso();
      const c: PosConnection = { id: randomUUID(), tenantId: actor.tenantId, storeId, name, kind: 'push_api', source: `pos_${slug}_${randomUUID().slice(0, 4)}`, tokenHash: posTokenHash(token, config.sessionSecret), tokenHint: hint, status: 'active', lastSeenAt: null, orderCount: 0, createdBy: actor.userId, createdAt: now, updatedAt: now };
      state.posConnections.push(c);
      state.auditEvents.push({ id: randomUUID(), tenantId: actor.tenantId, storeId, actorUserId: actor.userId, action: 'pos.connection.created', resourceType: 'pos_connection', resourceId: c.id, metadata: { source: c.source }, createdAt: now });
      return publicConnection(c);
    });
    // The token is returned exactly once; only its hash is stored.
    reply(res, 201, { connection: result, token }); return true;
  }
  const revoke = path.match(/^\/api\/pos\/connections\/([^/]+)\/revoke$/);
  if (revoke && method === 'POST') {
    requireCondition(hasPermission(actor, 'integration:manage'), 'forbidden', 403);
    const result = await repository.mutate(state => {
      const c = (state.posConnections || []).find(x => x.id === decodeURIComponent(revoke[1]) && x.tenantId === actor.tenantId && actor.storeIds.includes(x.storeId));
      requireCondition(c, 'not_found', 404);
      c.status = 'revoked'; c.tokenHash = null; c.updatedAt = nowIso();
      for (const r of (state.simulatorRuns || []).filter(r => r.connectionId === c.id && ['planning', 'running'].includes(r.status))) { r.status = 'stopped'; r.updatedAt = c.updatedAt; }
      state.auditEvents.push({ id: randomUUID(), tenantId: actor.tenantId, storeId: c.storeId, actorUserId: actor.userId, action: 'pos.connection.revoked', resourceType: 'pos_connection', resourceId: c.id, metadata: {}, createdAt: c.updatedAt });
      return publicConnection(c);
    });
    reply(res, 200, { connection: result }); return true;
  }
  if ((path === '/api/simulator/start' || path === '/api/simulator/stop') && method === 'POST') {
    const start = path.endsWith('start');
    const run = await repository.mutate(state => {
      const storeId = validStore(state, actor, body.store_id);
      const op = resolveOp(state, actor, storeId, start ? 'simulator.start' : 'simulator.stop', { ...body, engine: body.engine === 'rules' || config.aiProvider !== 'codebuddy_cli' ? 'rules' : 'agent' });
      const result = runOp(state, actor, storeId, op, { via: 'manual' }, nowIso());
      return start ? state.simulatorRuns!.find(r => r.id === result.run_id)! : null;
    }).catch(error => { if (!start && error instanceof DomainError && error.code === 'simulator_not_running') return null; throw error; });
    if (run) { reply(res, 202, { run: (({ lease: _l, ...r }) => r)(run) }); return true; }
    const state = repository.snapshot();
    reply(res, 200, connectionsView(state, actor, validStore(state, actor, body.store_id), config)); return true;
  }
  throw new DomainError('not_found', 404);
}
