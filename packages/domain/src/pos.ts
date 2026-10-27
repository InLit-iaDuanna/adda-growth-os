/** Cash-register (POS) connections. A connection is either an external POS that pushes orders with a bearer
 * token, or the demo simulator. Both write through `ingestPosOrder`, so simulated sales follow exactly the
 * same validation, dedupe and metric rules as real ones. Tokens are shown once; only their hash is stored. */
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { DatabaseState } from './types';
import type { ImportBatch, OrderItem, OrderRecord, RefundRecord } from './imports';
import { orderKey } from './order-identity';
import { DomainError, explicitTimestamp, requireCondition } from './validation';

export interface PosConnection {
  id: string; tenantId: string; storeId: string; name: string;
  /** register = the store's own cashier H5; push_api = an external POS; simulator = demo only. */
  kind: 'register' | 'push_api' | 'simulator';
  /** Order source name written on every order from this connection. */
  source: string;
  tokenHash: string | null; tokenHint: string | null;
  status: 'active' | 'revoked';
  lastSeenAt: string | null; orderCount: number;
  createdBy: string; createdAt: string; updatedAt: string;
}

/** A live connection that checked in this recently counts as complete up to "now". */
export const LIVE_SOURCE_GRACE_MS = 120_000;
const TOKEN_PREFIX = 'adda_pos_';
const MAX_ITEMS = 50;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
export const posTokenHash = (token: string, secret: string) => sha256(secret + ':' + token);

export function newPosToken(): { token: string; hint: string } {
  const token = TOKEN_PREFIX + randomBytes(24).toString('base64url');
  return { token, hint: token.slice(0, TOKEN_PREFIX.length + 4) + '…' + token.slice(-4) };
}

/** Finds the active push connection for a bearer token (constant-time compare on the hash). */
export function connectionForToken(state: DatabaseState, token: string, secret: string): PosConnection | null {
  if (!token.startsWith(TOKEN_PREFIX) || token.length > 200) return null;
  const hash = Buffer.from(posTokenHash(token, secret));
  return (state.posConnections || []).find(c => c.kind === 'push_api' && c.status === 'active' && c.tokenHash
    && c.tokenHash.length === hash.length && timingSafeEqual(Buffer.from(c.tokenHash), hash)) || null;
}

export function publicConnection(c: PosConnection) {
  const { tokenHash: _hash, ...rest } = c;
  return rest;
}

/** The connection's stream batch makes pushed orders visible to source coverage like a committed import. */
function streamBatch(state: DatabaseState, c: PosConnection, now: string): ImportBatch {
  const hash = 'stream:' + c.id;
  let batch = state.imports.find(b => b.tenantId === c.tenantId && b.storeId === c.storeId && b.fileHash === hash);
  if (!batch) {
    batch = { id: randomUUID(), tenantId: c.tenantId, storeId: c.storeId, kind: 'orders', source: c.source, fileName: `${c.kind === 'simulator' ? 'simulator' : 'pos'}:${c.name}`, fileHash: hash, status: 'committed', rowCount: 0, validRowCount: 0, errorCount: 0, completeThrough: null, createdBy: c.createdBy, createdAt: now, committedAt: now };
    state.imports.push(batch);
  }
  return batch;
}

/** Marks the connection as seen and, when the POS vouches for it, complete through `completeThrough`. */
export function touchConnection(state: DatabaseState, c: PosConnection, now: string, completeThrough?: string | null) {
  c.lastSeenAt = now; c.updatedAt = now;
  if (completeThrough) {
    requireCondition(explicitTimestamp(completeThrough) && Date.parse(completeThrough) <= Date.parse(now) + 5_000, 'pos_complete_through_invalid', 400);
    const batch = streamBatch(state, c, now);
    const vouched = Math.min(Date.parse(completeThrough), Date.parse(now));
    if (!batch.completeThrough || vouched > Date.parse(batch.completeThrough)) batch.completeThrough = new Date(vouched).toISOString();
  }
}

export interface PosOrderInput {
  external_order_id: unknown; paid_at: unknown; amount_minor: unknown; currency?: unknown; status?: unknown;
  member_id?: unknown; items?: unknown;
}

function parseItems(state: DatabaseState, c: PosConnection, value: unknown): OrderItem[] | undefined {
  if (value === undefined || value === null) return undefined;
  requireCondition(Array.isArray(value) && value.length <= MAX_ITEMS, 'pos_items_invalid', 400);
  return (value as any[]).map(item => {
    requireCondition(item && typeof item === 'object', 'pos_items_invalid', 400);
    const productId = typeof item.product_id === 'string' && item.product_id ? item.product_id : null;
    const product = productId ? state.products.find(p => p.id === productId && p.tenantId === c.tenantId && p.storeId === c.storeId) : undefined;
    requireCondition(!productId || product, 'pos_item_product_unknown', 400);
    const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 120) : product ? (product.names.en || product.names['zh-CN'] || Object.values(product.names)[0] || product.externalSku) : '';
    requireCondition(name, 'pos_items_invalid', 400);
    requireCondition(Number.isSafeInteger(item.qty) && item.qty > 0 && item.qty <= 1000, 'pos_items_invalid', 400);
    requireCondition(Number.isSafeInteger(item.unit_minor) && item.unit_minor >= 0, 'pos_items_invalid', 400);
    return { productId, name, qty: item.qty, unitMinor: item.unit_minor };
  });
}

/** Validates and stores one order from a connection. Re-sending the same order is a no-op; a changed order
 * becomes a new revision, exactly like a corrected CSV row. */
export function ingestPosOrder(state: DatabaseState, c: PosConnection, input: PosOrderInput, now: string, synthetic = false): { order: OrderRecord; created: boolean } {
  requireCondition(c.status === 'active', 'pos_connection_revoked', 403);
  const store = state.stores.find(s => s.id === c.storeId && s.tenantId === c.tenantId && s.status === 'active');
  requireCondition(store, 'not_found', 404);
  const externalOrderId = typeof input.external_order_id === 'string' ? input.external_order_id.trim() : '';
  requireCondition(externalOrderId && externalOrderId.length <= 120, 'pos_order_id_required', 400);
  requireCondition(typeof input.paid_at === 'string' && explicitTimestamp(input.paid_at), 'pos_paid_at_invalid', 400);
  requireCondition(Date.parse(input.paid_at as string) <= Date.parse(now) + 5 * 60_000, 'pos_paid_at_in_future', 400);
  requireCondition(Number.isSafeInteger(input.amount_minor) && (input.amount_minor as number) >= 0, 'pos_amount_invalid', 400);
  const currency = input.currency === undefined ? store.currency : input.currency;
  requireCondition(currency === store.currency, 'pos_currency_mismatch', 400);
  const status = input.status === undefined ? 'paid' : input.status;
  requireCondition(['paid', 'cancelled', 'void', 'pending'].includes(status as string), 'pos_status_invalid', 400);
  const memberId = input.member_id === undefined || input.member_id === null ? null : String(input.member_id).slice(0, 120);
  const items = parseItems(state, c, input.items);
  if (items?.length) requireCondition(items.reduce((sum, i) => sum + i.qty * i.unitMinor, 0) === input.amount_minor, 'pos_items_total_mismatch', 400);
  const value = { tenantId: c.tenantId, storeId: c.storeId, source: c.source, externalOrderId, memberId, paidAt: new Date(input.paid_at as string).toISOString(), currency: store.currency, amountPaidMinor: input.amount_minor as number, status: status as OrderRecord['status'] };
  const sourceRowHash = sha256(JSON.stringify({ ...value, items: items || null }));
  const existing = state.orders.filter(o => orderKey(o) === orderKey(value) && o.active).sort((a, b) => b.revision - a.revision)[0];
  if (existing && existing.sourceRowHash === sourceRowHash) { touchConnection(state, c, now); return { order: existing, created: false }; }
  // The corrected revision replaces the old one everywhere, including code that reads `active` directly.
  if (existing) { existing.active = false; existing.updatedAt = now; }
  const order: OrderRecord = { id: randomUUID(), ...value, revision: (existing?.revision || 0) + 1, sourceRowHash, active: true, correctionOfId: existing?.id || null, ...(items ? { items } : {}), ...(synthetic ? { synthetic: true } : {}), createdAt: now, updatedAt: now };
  state.orders.push(order);
  const batch = streamBatch(state, c, now);
  batch.rowCount += 1; batch.validRowCount += 1;
  c.orderCount += 1;
  touchConnection(state, c, now);
  return { order, created: true };
}

/** A full or partial refund pushed by the POS (or the simulator); refunds never exceed the order. */
export function ingestPosRefund(state: DatabaseState, c: PosConnection, input: { external_adjustment_id: unknown; external_order_id: unknown; occurred_at: unknown; amount_minor: unknown }, now: string): RefundRecord {
  requireCondition(c.status === 'active', 'pos_connection_revoked', 403);
  const adjustmentId = typeof input.external_adjustment_id === 'string' ? input.external_adjustment_id.trim() : '';
  const externalOrderId = typeof input.external_order_id === 'string' ? input.external_order_id.trim() : '';
  requireCondition(adjustmentId && adjustmentId.length <= 120 && externalOrderId, 'pos_refund_invalid', 400);
  requireCondition(typeof input.occurred_at === 'string' && explicitTimestamp(input.occurred_at) && Date.parse(input.occurred_at) <= Date.parse(now) + 5 * 60_000, 'pos_refund_invalid', 400);
  requireCondition(Number.isSafeInteger(input.amount_minor) && (input.amount_minor as number) > 0, 'pos_refund_invalid', 400);
  const key = { tenantId: c.tenantId, storeId: c.storeId, source: c.source, externalOrderId };
  const order = state.orders.filter(o => orderKey(o) === orderKey(key) && o.active).sort((a, b) => b.revision - a.revision)[0];
  requireCondition(order, 'pos_refund_order_unknown', 404);
  const replay = state.refunds.find(r => r.tenantId === c.tenantId && r.storeId === c.storeId && r.source === c.source && r.externalAdjustmentId === adjustmentId);
  if (replay) return replay;
  const refunded = state.refunds.filter(r => orderKey(r) === orderKey(key)).reduce((sum, r) => sum + r.amountMinor, 0);
  if (refunded + (input.amount_minor as number) > order.amountPaidMinor) throw new DomainError('pos_refund_exceeds_order', 409);
  const refund: RefundRecord = { id: randomUUID(), tenantId: c.tenantId, storeId: c.storeId, source: c.source, externalAdjustmentId: adjustmentId, externalOrderId, occurredAt: new Date(input.occurred_at as string).toISOString(), amountMinor: input.amount_minor as number, sourceRowHash: sha256(JSON.stringify(input)), createdAt: now };
  state.refunds.push(refund);
  touchConnection(state, c, now);
  return refund;
}

/** Live sources: a connection that checked in within the grace window is complete up to `asOf`. Trust model:
 * whoever holds a push token (or keeps the till page open) vouches for completeness; this is documented to owners. */
export function liveCompleteThrough(state: DatabaseState, tenantId: string, storeId: string, source: string, asOf: string): string | null {
  const asOfMs = Date.parse(asOf);
  const live = (state.posConnections || []).some(c => c.tenantId === tenantId && c.storeId === storeId && c.source === source && c.status === 'active'
    && c.lastSeenAt && asOfMs - Date.parse(c.lastSeenAt) <= LIVE_SOURCE_GRACE_MS && asOfMs >= Date.parse(c.lastSeenAt)
    && state.imports.some(b => b.fileHash === 'stream:' + c.id && b.completeThrough && asOfMs - Date.parse(b.completeThrough) <= LIVE_SOURCE_GRACE_MS));
  return live ? asOf : null;
}
