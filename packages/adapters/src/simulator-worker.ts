/** Worker side of the demo cash-register simulator: plans a run (the Agent designs the day's rhythm from the real
 * menu; offline, a rule table does), optionally back-fills history, then each tick turns the plan into orders at
 * the current hour's rate through the normal POS ingestion path. */
import { randomUUID } from 'node:crypto';
import type { AppConfig } from './config';
import { JsonRepository } from '../../db/src/repository';
import type { DatabaseState } from '../../domain/src/types';
import type { MemberRecord } from '../../domain/src/imports';
import { ingestPosOrder, ingestPosRefund, touchConnection, type PosConnection } from '../../domain/src/pos';
import { localHour, pickBasket, poisson, rng, rulesPlan, simulationMenu, validateSimPlan, type MenuItem, type SimPlan, type SimulatorRun } from '../../domain/src/simulator';
import { failTrace, setStep } from '../../domain/src/agent-trace';
import { DomainError, requireCondition } from '../../domain/src/validation';
import { runCodeBuddyRole } from './codebuddy';

const MAX_TICK_MS = 120_000;
const MAX_ORDERS_PER_TICK = 10;
const MAX_BACKFILL_ORDERS = 6000;
const MEMBER_POOL = 40;
const HOUR_MS = 3_600_000;

/** A small pool of clearly synthetic members so the member share of simulated orders has someone to point at. */
function ensureMemberPool(state: DatabaseState, run: SimulatorRun, now: string): MemberRecord[] {
  const pool = state.members.filter(m => m.tenantId === run.tenantId && m.storeId === run.storeId && m.isSynthetic && m.externalMemberId.startsWith('SIM-M-'));
  for (let i = pool.length; i < MEMBER_POOL; i += 1) {
    const member: MemberRecord = { id: randomUUID(), tenantId: run.tenantId, storeId: run.storeId, externalMemberId: `SIM-M-${String(i + 1).padStart(3, '0')}`, displayName: null, registeredAt: new Date(Date.parse(now) - (5 + i * 2) * 86_400_000).toISOString(), language: null, contact: null, contactHmac: null, publicAccessTokenHash: null, isSynthetic: true, contactVerified: false, verificationProof: null, verificationExpiresAt: null, createdAt: now };
    state.members.push(member); pool.push(member);
  }
  return pool;
}

function placeOrder(state: DatabaseState, run: SimulatorRun, conn: PosConnection, plan: SimPlan, menu: MenuItem[], members: MemberRecord[], paidAt: string, now: string, random: () => number) {
  const basket = pickBasket(plan, random);
  const items = basket.items.flatMap(i => { const m = menu.find(x => x.id === i.productId); return m ? [{ product_id: m.id, name: m.name, qty: i.qty, unit_minor: m.priceMinor }] : []; });
  if (!items.length) return;
  const amount = items.reduce((s, i) => s + i.qty * i.unit_minor, 0);
  run.seq += 1;
  const externalOrderId = `SIM-${run.id.slice(0, 8)}-${String(run.seq).padStart(6, '0')}`;
  const member = random() < plan.memberShare && members.length ? members[Math.floor(random() * members.length)] : null;
  const { created } = ingestPosOrder(state, conn, { external_order_id: externalOrderId, paid_at: paidAt, amount_minor: amount, items, member_id: member?.id ?? null }, now, true);
  if (!created) return;
  run.ordersCreated += 1; run.revenueMinor += amount;
  if (random() < plan.refundRate) {
    const full = random() < 0.5, refund = full ? amount : Math.max(1, Math.round(amount / 2 / 100) * 100);
    const occurredAt = new Date(Math.min(Date.parse(paidAt) + 5 * 60_000, Date.parse(now))).toISOString();
    ingestPosRefund(state, conn, { external_adjustment_id: externalOrderId + '-R', external_order_id: externalOrderId, occurred_at: occurredAt, amount_minor: refund }, now);
    run.refunds += 1; run.revenueMinor -= refund;
  }
}

/** Orders for [fromMs, toMs) at the plan's hourly rate × speed; weekends are a little busier in back-fill. */
function generate(state: DatabaseState, run: SimulatorRun, conn: PosConnection, menu: MenuItem[], fromMs: number, toMs: number, now: string, speed: number, cap: number) {
  const plan = run.plan!, timezone = state.stores.find(s => s.id === run.storeId)?.timezone || 'Asia/Dhaka';
  const members = ensureMemberPool(state, run, now);
  const random = rng(run.id + ':' + run.seq + ':' + fromMs);
  let made = 0;
  for (let start = fromMs; start < toMs && made < cap; start = Math.min(toMs, Math.floor(start / HOUR_MS) * HOUR_MS + HOUR_MS)) {
    const end = Math.min(toMs, Math.floor(start / HOUR_MS) * HOUR_MS + HOUR_MS);
    const iso = new Date(start).toISOString();
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' }).format(new Date(start));
    const dayFactor = speed === 1 && ['Fri', 'Sat'].includes(weekday) ? 1.25 : 1;
    const lambda = plan.hourlyOrders[localHour(iso, timezone)] * speed * dayFactor * (end - start) / HOUR_MS;
    const count = Math.min(cap - made, poisson(lambda, random));
    const times = Array.from({ length: count }, () => start + Math.floor(random() * (end - start))).sort((a, b) => a - b);
    for (const t of times) { placeOrder(state, run, conn, plan, menu, members, new Date(t).toISOString(), now, random); made += 1; }
  }
  return made;
}

async function planRun(repository: JsonRepository, config: AppConfig, run: SimulatorRun, state: DatabaseState, lease: string) {
  const menu = simulationMenu(state, run.tenantId, run.storeId);
  let trace = setStep(run.trace, 'facts.products', menu.length ? 'done' : 'need', { products: menu.length });
  try {
    requireCondition(menu.length, 'simulator_menu_required', 409);
    const store = state.stores.find(s => s.id === run.storeId)!;
    const started = Date.now();
    let plan: SimPlan;
    if (run.engine === 'agent') {
      trace = setStep(trace, 'agent.think', 'running', { engine: 'agent' });
      await repository.mutate(s => { const r = s.simulatorRuns?.find(x => x.id === run.id); if (r && r.lease === lease) r.trace = trace; });
      const result = await runCodeBuddyRole(config, { role: 'sales_simulator', conversationId: `sim-${run.id}`, prompt: JSON.stringify({
        store: { name: store.name, timezone: store.timezone, currency: store.currency, setting: 'milk tea shop next to a university campus in Dhaka' },
        scenario: run.scenario, menu: menu.map(m => ({ product_id: m.id, name: m.name, price_minor: m.priceMinor })),
        instructions: 'Design one realistic day: hourly_orders = expected orders for each local hour 0..23 (0 when closed); baskets = typical purchases using only the given product_id values, weight = relative frequency; member_share and refund_rate as fractions (0..1). Reflect the scenario (e.g. exam week = late evening peak, rainy = fewer walk-ins). Keep totals plausible for one small shop (roughly 60-250 orders a day). notes = short Chinese explanations of the rhythm.'
      }) });
      requireCondition(result.ok || result.errorCode !== 'auth_required', 'agent_login_required', 503);
      requireCondition(result.ok, 'codebuddy_provider_failed', 503);
      plan = validateSimPlan(result.value, menu);
    } else plan = rulesPlan(menu, run.scenario);
    trace = setStep(trace, 'agent.think', 'done', { engine: run.engine!, per_day: plan.hourlyOrders.reduce((a, b) => a + b, 0) }, undefined, Date.now() - started);
    trace = setStep(trace, 'check.schema', 'done', { variants: plan.baskets.length });
    await repository.mutate(current => {
      const r = current.simulatorRuns?.find(x => x.id === run.id);
      if (!r || r.lease !== lease || r.status !== 'planning') return;
      const conn = current.posConnections?.find(c => c.id === r.connectionId);
      requireCondition(conn && conn.status === 'active', 'pos_connection_revoked', 409);
      r.plan = plan;
      const now = new Date().toISOString(), nowMs = Date.parse(now);
      if (r.backfillDays > 0) {
        const tz = current.stores.find(s => s.id === r.storeId)?.timezone || 'Asia/Dhaka';
        const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now));
        const minutesToday = Number(parts.find(p => p.type === 'hour')!.value) % 24 * 60 + Number(parts.find(p => p.type === 'minute')!.value);
        const from = nowMs - (r.backfillDays - 1) * 86_400_000 - minutesToday * 60_000;
        const made = generate(current, r, conn, menu, from, nowMs, now, 1, MAX_BACKFILL_ORDERS);
        trace = setStep(trace, 'act.backfill', 'done', { days: r.backfillDays, orders: made });
      }
      touchConnection(current, conn, now, now);
      r.trace = trace; r.status = 'running'; r.lease = null; r.deadline = null; r.lastTickAt = now; r.updatedAt = now;
      r.stopAt = r.durationMin ? new Date(nowMs + r.durationMin * 60_000).toISOString() : null;
    });
  } catch (error) {
    const code = error instanceof DomainError ? error.code : 'simulator_failed';
    await repository.mutate(current => { const r = current.simulatorRuns?.find(x => x.id === run.id); if (r && r.lease === lease) { r.status = 'failed'; r.error = code; r.lease = null; r.trace = failTrace(trace, code, undefined, 'agent.think'); r.updatedAt = new Date().toISOString(); } });
  }
}

/** Plans at most one new run, then advances every running run to now. Returns the work done. */
export async function processSimulatorOnce(repository: JsonRepository, config: AppConfig): Promise<number> {
  const snapshot = await repository.load();
  const runs = snapshot.simulatorRuns || [];
  if (!runs.some(r => r.status === 'planning' || r.status === 'running')) return 0;
  const claim = await repository.mutate(state => {
    const nowMs = Date.now();
    for (const r of state.simulatorRuns || []) if (r.status === 'planning' && r.lease && r.deadline && Date.parse(r.deadline) < nowMs) { r.status = 'failed'; r.error = 'simulator_interrupted'; r.lease = null; }
    const run = (state.simulatorRuns || []).find(r => r.status === 'planning' && !r.lease);
    if (!run) return null;
    run.lease = randomUUID(); run.deadline = new Date(nowMs + config.codebuddyTimeoutMs + 60_000).toISOString();
    return { run: structuredClone(run), state: structuredClone(state), lease: run.lease };
  });
  if (claim) { await planRun(repository, config, claim.run, claim.state, claim.lease); return 1; }
  let made = 0;
  await repository.mutate(state => {
    const now = new Date().toISOString(), nowMs = Date.parse(now);
    for (const r of (state.simulatorRuns || []).filter(x => x.status === 'running' && x.plan)) {
      const conn = state.posConnections?.find(c => c.id === r.connectionId);
      if (!conn || conn.status !== 'active') { r.status = 'stopped'; r.error = 'pos_connection_revoked'; r.updatedAt = now; continue; }
      // A store that left demo mode never receives another synthetic order.
      const mode = state.tenants.find(t => t.id === r.tenantId)?.mode;
      if (mode !== 'demo' && mode !== 'test') { r.status = 'stopped'; r.error = 'simulator_demo_only'; r.updatedAt = now; continue; }
      const from = Math.max(r.lastTickAt ? Date.parse(r.lastTickAt) : nowMs, nowMs - MAX_TICK_MS);
      const until = r.stopAt ? Math.min(nowMs, Date.parse(r.stopAt)) : nowMs;
      const menu = simulationMenu(state, r.tenantId, r.storeId, now);
      if (until > from && menu.length) made += generate(state, r, conn, menu, from, until, now, r.speed, MAX_ORDERS_PER_TICK);
      touchConnection(state, conn, now, now);
      r.lastTickAt = now; r.updatedAt = now;
      if (r.stopAt && nowMs >= Date.parse(r.stopAt)) r.status = 'stopped';
    }
  });
  return made;
}
