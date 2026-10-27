/** Store dashboard figures from authoritative orders: today in store time, the last 14 store days, hours of
 * today, products and the live order feed. Qualification matches the metric engine (current revision, active,
 * paid, positive after refunds). Missing data stays missing: with no orders every figure is null, not 0. */
import type { DatabaseState } from './types';
import type { OrderRecord } from './imports';
import { currentOrders, orderKey } from './order-identity';

export interface DayPoint { date: string; revenueMinor: number; orders: number }
export interface ProductPoint { productId: string | null; name: string; qty: number; revenueMinor: number }
export interface FeedOrder { id: string; externalOrderId: string; paidAt: string; amountMinor: number; netMinor: number; source: string; member: boolean; synthetic: boolean; items: Array<{ name: string; qty: number }> }

export interface StoreDashboard {
  timezone: string; currency: string; asOf: string; hasOrders: boolean;
  today: { date: string; revenueMinor: number | null; orders: number | null; averageMinor: number | null; memberShare: number | null; lastOrderAt: string | null; hours: Array<{ hour: number; revenueMinor: number; orders: number }> };
  yesterday: { revenueMinor: number | null; orders: number | null; sameTimeRevenueMinor: number | null; sameTimeOrders: number | null };
  days: DayPoint[];
  products: ProductPoint[];
  productsHaveItems: boolean;
  feed: FeedOrder[];
  sources: Array<{ source: string; orders: number; lastAt: string | null; synthetic: boolean }>;
}

const DAY_MS = 86_400_000;

function localParts(iso: string, timezone: string): { date: string; hour: number; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find(p => p.type === type)?.value || '00';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) % 24, minutes: Number(get('hour')) % 24 * 60 + Number(get('minute')) };
}

/** Qualified orders with their net value after refunds, as of `asOf`. */
export function qualifiedOrders(state: DatabaseState, tenantId: string, storeId: string, asOf: string): Array<{ order: OrderRecord; net: number }> {
  const cutoff = Date.parse(asOf);
  const refunds = new Map<string, number>();
  const seen = new Set<string>();
  for (const r of state.refunds) {
    if (r.tenantId !== tenantId || r.storeId !== storeId || Date.parse(r.occurredAt) > cutoff) continue;
    const id = JSON.stringify([r.tenantId, r.storeId, r.source, r.externalAdjustmentId]);
    if (seen.has(id)) continue;
    seen.add(id);
    refunds.set(orderKey(r), (refunds.get(orderKey(r)) || 0) + r.amountMinor);
  }
  return currentOrders(state.orders.filter(o => o.tenantId === tenantId && o.storeId === storeId))
    .filter(o => o.active && o.status === 'paid' && Date.parse(o.paidAt) <= cutoff)
    .map(order => ({ order, net: Math.max(0, order.amountPaidMinor - Math.min(order.amountPaidMinor, refunds.get(orderKey(order)) || 0)) }))
    .filter(x => x.net > 0);
}

export function storeDashboard(state: DatabaseState, tenantId: string, storeId: string, asOf = new Date().toISOString()): StoreDashboard {
  const store = state.stores.find(s => s.id === storeId && s.tenantId === tenantId);
  const timezone = store?.timezone || 'Asia/Dhaka', currency = store?.currency || '';
  const rows = qualifiedOrders(state, tenantId, storeId, asOf).map(x => ({ ...x, local: localParts(x.order.paidAt, timezone) }));
  // "Has data" means orders arrived at all; fully refunded orders still make today's figure a real zero.
  const hasOrders = state.orders.some(o => o.tenantId === tenantId && o.storeId === storeId && Date.parse(o.paidAt) <= Date.parse(asOf));
  const now = localParts(asOf, timezone);
  const yesterdayDate = localParts(new Date(Date.parse(asOf) - DAY_MS).toISOString(), timezone).date;
  const todayRows = rows.filter(r => r.local.date === now.date);
  const yesterdayRows = rows.filter(r => r.local.date === yesterdayDate);
  const sum = (list: typeof rows) => list.reduce((total, r) => total + r.net, 0);
  const hours = Array.from({ length: 24 }, (_, hour) => { const inHour = todayRows.filter(r => r.local.hour === hour); return { hour, revenueMinor: sum(inHour), orders: inHour.length }; });
  const days: DayPoint[] = [];
  // 15 store days (today last): the dashboard draws 14; the Agent compares the 7 full days before today with the 7 before.
  for (let back = 14; back >= 0; back -= 1) {
    const date = localParts(new Date(Date.parse(asOf) - back * DAY_MS).toISOString(), timezone).date;
    const inDay = rows.filter(r => r.local.date === date);
    days.push({ date, revenueMinor: sum(inDay), orders: inDay.length });
  }
  const weekStart = Date.parse(asOf) - 7 * DAY_MS;
  const products = new Map<string, ProductPoint>();
  let productsHaveItems = false;
  for (const r of rows) {
    if (Date.parse(r.order.paidAt) < weekStart || !r.order.items?.length) continue;
    productsHaveItems = true;
    for (const item of r.order.items) {
      const key = item.productId || item.name;
      const point = products.get(key) || { productId: item.productId, name: item.name, qty: 0, revenueMinor: 0 };
      point.qty += item.qty; point.revenueMinor += item.qty * item.unitMinor;
      products.set(key, point);
    }
  }
  const all = currentOrders(state.orders.filter(o => o.tenantId === tenantId && o.storeId === storeId && Date.parse(o.paidAt) <= Date.parse(asOf)));
  const netById = new Map(rows.map(r => [r.order.id, r.net]));
  const feed = [...all].sort((a, b) => b.paidAt.localeCompare(a.paidAt)).slice(0, 20).map((o): FeedOrder => ({
    id: o.id, externalOrderId: o.externalOrderId, paidAt: o.paidAt, amountMinor: o.amountPaidMinor, netMinor: netById.get(o.id) ?? 0, source: o.source,
    member: !!o.memberId, synthetic: !!o.synthetic, items: (o.items || []).map(i => ({ name: i.name, qty: i.qty }))
  }));
  const bySource = new Map<string, { source: string; orders: number; lastAt: string | null; synthetic: boolean }>();
  for (const o of all) {
    const s = bySource.get(o.source) || { source: o.source, orders: 0, lastAt: null, synthetic: false };
    s.orders += 1; s.synthetic = s.synthetic || !!o.synthetic;
    if (!s.lastAt || o.paidAt > s.lastAt) s.lastAt = o.paidAt;
    bySource.set(o.source, s);
  }
  const todayRevenue = sum(todayRows);
  const sameTime = yesterdayRows.filter(r => r.local.minutes <= now.minutes);
  return {
    timezone, currency, asOf, hasOrders,
    today: {
      date: now.date, revenueMinor: hasOrders ? todayRevenue : null, orders: hasOrders ? todayRows.length : null,
      averageMinor: todayRows.length ? Math.round(todayRevenue / todayRows.length) : null,
      memberShare: todayRows.length ? todayRows.filter(r => r.order.memberId).length / todayRows.length : null,
      lastOrderAt: rows.length ? rows.map(r => r.order.paidAt).sort().at(-1)! : null, hours
    },
    yesterday: { revenueMinor: hasOrders ? sum(yesterdayRows) : null, orders: hasOrders ? yesterdayRows.length : null, sameTimeRevenueMinor: hasOrders ? sum(sameTime) : null, sameTimeOrders: hasOrders ? sameTime.length : null },
    days, products: [...products.values()].sort((a, b) => b.revenueMinor - a.revenueMinor).slice(0, 8), productsHaveItems, feed,
    sources: [...bySource.values()].sort((a, b) => (b.lastAt || '').localeCompare(a.lastAt || ''))
  };
}
