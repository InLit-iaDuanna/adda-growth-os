/** Demo cash-register simulator. The Agent (or, offline, a rule table) designs a day's rhythm — orders per hour,
 * typical baskets from the real menu, member share, refund rate — and the worker turns that plan into orders
 * in real time through the normal POS ingestion path. Demo/test tenants only; every order is marked synthetic. */
import type { DatabaseState } from './types';
import type { TraceStep } from './agent-trace';
import { activeDuring, requireCondition } from './validation';

export const SIM_SCENARIOS = ['weekday', 'weekend', 'exam_week', 'rainy', 'campus_event'] as const;
export type SimScenario = typeof SIM_SCENARIOS[number];
export const SIM_SPEEDS = [1, 5, 20] as const;
export const SIM_BACKFILL_DAYS = [0, 1, 7, 14] as const; // 1 = today so far; 7 = today and the six days before
/** Every run ends on its own; there is no open-ended option. */
export const SIM_DURATIONS_MIN = [30, 120, 480] as const;

export interface SimPlan {
  hourlyOrders: number[];
  baskets: Array<{ weight: number; items: Array<{ productId: string; qty: number }> }>;
  memberShare: number; refundRate: number; notes: string[];
}

export interface SimulatorRun {
  id: string; tenantId: string; storeId: string; connectionId: string;
  scenario: SimScenario; speed: number; backfillDays: number; durationMin: number;
  status: 'planning' | 'running' | 'stopped' | 'failed';
  plan: SimPlan | null; engine: 'agent' | 'rules' | null; trace: TraceStep[];
  lease: string | null; deadline: string | null;
  startedAt: string; lastTickAt: string | null; stopAt: string | null;
  seq: number; ordersCreated: number; revenueMinor: number; refunds: number;
  error: string | null; createdBy: string; createdAt: string; updatedAt: string;
}

export interface MenuItem { id: string; name: string; priceMinor: number }

export function simulationMenu(state: DatabaseState, tenantId: string, storeId: string, at = new Date().toISOString()): MenuItem[] {
  return state.products.filter(p => p.tenantId === tenantId && p.storeId === storeId && p.status === 'active').flatMap(p => {
    const price = state.priceVersions.find(v => v.id === p.currentPriceVersionId && v.status === 'approved' && v.amountMinor !== null && activeDuring(at, v.validFrom, v.validTo));
    return price ? [{ id: p.id, name: p.names.en || p.names['zh-CN'] || Object.values(p.names)[0] || p.externalSku, priceMinor: price.amountMinor! }] : [];
  }).slice(0, 60);
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Checks a model-designed plan against the menu: only known products, bounded volumes and rates. */
export function validateSimPlan(raw: any, menu: MenuItem[]): SimPlan {
  const ids = new Set(menu.map(m => m.id));
  requireCondition(raw && Array.isArray(raw.hourly_orders) && raw.hourly_orders.length === 24 && raw.hourly_orders.every((n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0 && (n as number) <= 300), 'simulator_plan_invalid', 422);
  requireCondition(raw.hourly_orders.some((n: number) => n > 0), 'simulator_plan_invalid', 422);
  const baskets = (Array.isArray(raw.baskets) ? raw.baskets : []).filter((b: any) => b && Number.isSafeInteger(b.weight) && b.weight > 0 && Array.isArray(b.items) && b.items.length > 0
    && b.items.every((i: any) => i && ids.has(i.product_id) && Number.isSafeInteger(i.qty) && i.qty >= 1 && i.qty <= 6));
  requireCondition(baskets.length > 0, 'simulator_plan_invalid', 422);
  requireCondition(typeof raw.member_share === 'number' && typeof raw.refund_rate === 'number', 'simulator_plan_invalid', 422);
  return {
    hourlyOrders: raw.hourly_orders,
    baskets: baskets.slice(0, 30).map((b: any) => ({ weight: Math.min(100, b.weight), items: b.items.map((i: any) => ({ productId: i.product_id, qty: i.qty })) })),
    memberShare: clamp(raw.member_share, 0, 0.9), refundRate: clamp(raw.refund_rate, 0, 0.1),
    notes: (Array.isArray(raw.notes) ? raw.notes : []).filter((n: unknown) => typeof n === 'string').slice(0, 10).map((n: string) => n.slice(0, 300))
  };
}

const BASE_CURVE = [0, 0, 0, 0, 0, 0, 0, 1, 3, 5, 6, 8, 12, 13, 9, 8, 11, 13, 10, 8, 7, 5, 2, 0];
const SCENARIO_FACTOR: Record<SimScenario, { volume: number; evening: number; members: number }> = {
  weekday: { volume: 1, evening: 1, members: 0.3 }, weekend: { volume: 1.35, evening: 1.2, members: 0.25 },
  exam_week: { volume: 1.15, evening: 1.6, members: 0.4 }, rainy: { volume: 0.7, evening: 0.9, members: 0.45 },
  campus_event: { volume: 1.6, evening: 1.3, members: 0.35 }
};

/** Offline plan: a typical tea-shop day shaped by the scenario, baskets drawn from the real menu. */
export function rulesPlan(menu: MenuItem[], scenario: SimScenario): SimPlan {
  const f = SCENARIO_FACTOR[scenario];
  const hourlyOrders = BASE_CURVE.map((n, hour) => Math.round(n * f.volume * (hour >= 18 ? f.evening : 1)));
  const baskets = menu.slice(0, 12).flatMap((m, i) => [{ weight: 10 - Math.min(i, 8), items: [{ productId: m.id, qty: 1 }] }, ...(i < 4 ? [{ weight: 3, items: [{ productId: m.id, qty: 2 }] }] : [])]);
  if (menu.length > 1) baskets.push({ weight: 4, items: [{ productId: menu[0].id, qty: 1 }, { productId: menu[1].id, qty: 1 }] });
  return { hourlyOrders, baskets, memberShare: f.members, refundRate: 0.02, notes: ['规则生成的典型日节奏（离线）'] };
}

/** Small seeded PRNG so a run's draws are reproducible from its id and sequence. */
export function rng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i += 1) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
  return () => { h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

export function poisson(lambda: number, random: () => number): number {
  if (lambda <= 0) return 0;
  if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * (random() + random() + random() - 1.5) * 2));
  const limit = Math.exp(-lambda); let k = 0, p = 1;
  do { k += 1; p *= random(); } while (p > limit);
  return k - 1;
}

export function pickBasket(plan: SimPlan, random: () => number) {
  const total = plan.baskets.reduce((s, b) => s + b.weight, 0);
  let roll = random() * total;
  for (const b of plan.baskets) { roll -= b.weight; if (roll <= 0) return b; }
  return plan.baskets[plan.baskets.length - 1];
}

/** Store-local hour for an instant. */
export function localHour(iso: string, timezone: string): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hourCycle: 'h23' }).format(new Date(iso))) % 24;
}
