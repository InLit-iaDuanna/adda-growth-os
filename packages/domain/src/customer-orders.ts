/** Customer self-ordering (scan the store's QR code, pick drinks, place the order). A customer order is only a
 * request: it carries no payment and is not an OrderRecord. It becomes a paid order when the till settles it,
 * through the same POS ingestion path as a counter sale — so metrics only ever count what the till took. */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseState } from './types';
import { simulationMenu } from './simulator';
import { requireCondition } from './validation';

export type CustomerOrderStatus = 'pending' | 'paid' | 'ready' | 'done' | 'cancelled' | 'expired';
export interface CustomerOrderItem { productId: string; name: string; qty: number; unitMinor: number }
export interface CustomerOrder {
  id: string; tenantId: string; storeId: string;
  /** Pickup number shown to the customer and called at the counter, e.g. "A017"; restarts each store day. */
  code: string; storeDate: string;
  items: CustomerOrderItem[]; totalMinor: number; currency: string;
  memberCode: string | null; pickupName: string | null; note: string | null;
  status: CustomerOrderStatus;
  /** The paid OrderRecord the till created when it settled this request. */
  orderId: string | null; externalOrderId: string | null;
  tokenHash: string; requestKeyHash: string;
  createdAt: string; updatedAt: string; settledBy: string | null; settledAt: string | null;
}

export const PENDING_TTL_MS = 3 * 3600_000;
export const MAX_PENDING_PER_STORE = 40;
const MAX_LINES = 20, MAX_QTY = 20;

const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const clean = (value: unknown, max: number) => typeof value === 'string' ? value.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) || null : null;
/** Customers type free text; long digit runs (phone numbers) and e-mail addresses are not kept. */
const personal = (value: string | null) => !!value && /\d{7,}|@/.test(value);

export function storeDay(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

/** What a customer sees: the store's name, whether ordering is open, and the menu with approved prices. */
export function publicMenu(state: DatabaseState, slug: string, now: string) {
  const store = state.stores.find(s => s.slug === slug && s.status === 'active');
  requireCondition(store, 'not_found', 404);
  const tenant = state.tenants.find(t => t.id === store.tenantId);
  return {
    store: { name: store.name, slug: store.slug, currency: store.currency, demo: tenant?.mode === 'demo' || tenant?.mode === 'test' },
    open: !!store.ordering?.enabled, note: store.ordering?.note || null,
    menu: store.ordering?.enabled ? simulationMenu(state, store.tenantId, store.id, now) : []
  };
}

/** Places a customer order. Prices come from the store's approved menu, never from the client. A repeated
 * request key returns the order it already created. */
export function placeCustomerOrder(state: DatabaseState, slug: string, body: Record<string, unknown>, now: string): { order: CustomerOrder; token: string | null; created: boolean } {
  const store = state.stores.find(s => s.slug === slug && s.status === 'active');
  requireCondition(store, 'not_found', 404);
  requireCondition(store.ordering?.enabled, 'ordering_closed', 409);
  requireCondition(typeof body.request_key === 'string' && body.request_key.length >= 8 && body.request_key.length <= 120, 'request_key_required', 400);
  state.customerOrders ??= [];
  const requestKeyHash = sha(store.id + ':' + body.request_key);
  const replay = state.customerOrders.find(o => o.storeId === store.id && o.requestKeyHash === requestKeyHash);
  if (replay) return { order: replay, token: null, created: false };
  expireStale(state, store.id, now);
  requireCondition(state.customerOrders.filter(o => o.storeId === store.id && o.status === 'pending').length < MAX_PENDING_PER_STORE, 'ordering_busy', 429);

  const menu = new Map(simulationMenu(state, store.tenantId, store.id, now).map(m => [m.id, m]));
  requireCondition(Array.isArray(body.items) && body.items.length > 0 && body.items.length <= MAX_LINES, 'order_items_invalid', 400);
  const qty = new Map<string, number>();
  for (const raw of body.items as Array<Record<string, unknown>>) {
    const item = menu.get(raw?.product_id as string);
    requireCondition(item, 'order_item_unavailable', 409);
    requireCondition(Number.isSafeInteger(raw.qty) && (raw.qty as number) > 0 && (raw.qty as number) <= MAX_QTY, 'order_items_invalid', 400);
    qty.set(item.id, Math.min(MAX_QTY, (qty.get(item.id) || 0) + (raw.qty as number)));
  }
  const items = [...qty].map(([id, n]) => { const m = menu.get(id)!; return { productId: id, name: m.name, qty: n, unitMinor: m.priceMinor }; });
  const pickupName = clean(body.pickup_name, 30), note = clean(body.note, 140), memberCode = clean(body.member_code, 40);
  requireCondition(!personal(pickupName) && !personal(note), 'order_text_personal', 400);
  requireCondition(!memberCode || /^[A-Za-z0-9][A-Za-z0-9_-]{1,39}$/.test(memberCode), 'member_code_invalid', 400);

  const day = storeDay(now, store.timezone);
  const seq = state.customerOrders.filter(o => o.storeId === store.id && o.storeDate === day).length + 1;
  const token = randomBytes(18).toString('base64url');
  const order: CustomerOrder = {
    id: randomUUID(), tenantId: store.tenantId, storeId: store.id, code: 'A' + String(seq).padStart(3, '0'), storeDate: day,
    items, totalMinor: items.reduce((s, i) => s + i.qty * i.unitMinor, 0), currency: store.currency,
    memberCode, pickupName, note, status: 'pending', orderId: null, externalOrderId: null,
    tokenHash: sha(token), requestKeyHash, createdAt: now, updatedAt: now, settledBy: null, settledAt: null
  };
  state.customerOrders.push(order);
  return { order, token, created: true };
}

/** Pending requests nobody settled within a few hours lapse; they never became orders. */
export function expireStale(state: DatabaseState, storeId: string, now: string) {
  for (const o of state.customerOrders || []) if (o.storeId === storeId && o.status === 'pending' && Date.parse(now) - Date.parse(o.createdAt) > PENDING_TTL_MS) { o.status = 'expired'; o.updatedAt = now; }
}

export function customerOrderForToken(state: DatabaseState, id: string, token: unknown): CustomerOrder {
  const order = (state.customerOrders || []).find(o => o.id === id);
  requireCondition(order && typeof token === 'string' && token.length >= 16 && sha(token) === order.tokenHash, 'not_found', 404);
  return order;
}

export const publicCustomerOrder = (o: CustomerOrder, now = new Date().toISOString()) => ({
  id: o.id, code: o.code, status: o.status === 'pending' && Date.parse(now) - Date.parse(o.createdAt) > PENDING_TTL_MS ? 'expired' : o.status,
  items: o.items.map(i => ({ name: i.name, qty: i.qty, unitMinor: i.unitMinor })), totalMinor: o.totalMinor, currency: o.currency,
  pickupName: o.pickupName, note: o.note, createdAt: o.createdAt, externalOrderId: o.externalOrderId
});

/** The till's queue: today's requests still in play, oldest first. */
export function tillQueue(state: DatabaseState, storeId: string, now: string) {
  const live: CustomerOrderStatus[] = ['pending', 'paid', 'ready'];
  return (state.customerOrders || []).filter(o => o.storeId === storeId && live.includes(o.status) && !(o.status === 'pending' && Date.parse(now) - Date.parse(o.createdAt) > PENDING_TTL_MS))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, 60)
    .map(o => ({ id: o.id, code: o.code, status: o.status, items: o.items, totalMinor: o.totalMinor, memberCode: o.memberCode, pickupName: o.pickupName, note: o.note, createdAt: o.createdAt, externalOrderId: o.externalOrderId }));
}
