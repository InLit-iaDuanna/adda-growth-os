/** The store as the Agent sees it: one compact JSON snapshot of everything an experienced employee would know —
 * profile, approved facts, menu, sales (cumulative, today, 14-day trend, hours, products, latest orders), open work,
 * customers, campus activity and data connections. Every figure is computed by the server; the Agent only reads.
 * Missing data is labelled missing, never zero. */
import type { ActorContext, DatabaseState } from '../../domain/src/types';
import { calculateMetrics } from '../../domain/src/metric-service';
import { storeDashboard } from '../../domain/src/dashboard';
import { simulationMenu } from '../../domain/src/simulator';
import { taskDraftInput } from './task-agent';

const money = (minor: number | null | undefined, currency: string) => minor === null || minor === undefined ? null : `${(minor / 100).toFixed(2)} ${currency}`;
const pct = (ratio: number | null | undefined) => ratio === null || ratio === undefined ? null : `${Math.round(ratio * 1000) / 10}%`;

function localTime(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }).format(new Date(iso));
}

export function buildStoreContext(state: DatabaseState, actor: ActorContext, storeId: string, threadTaskId: string | null, now = new Date().toISOString()) {
  const store = state.stores.find(s => s.id === storeId && s.tenantId === actor.tenantId)!;
  const tz = store.timezone, cur = store.currency;
  const tenant = state.tenants.find(t => t.id === actor.tenantId);
  const brandInput = taskDraftInput(state, { tenantId: actor.tenantId, storeId, productIds: [], kind: 'copy', languages: [], goal: '', campaignId: '', sourceLinkId: '' } as any);
  const facts = state.brandFacts.filter(f => f.status === 'approved' && (f.revisionId === brandInput.brandRevisionId || brandInput.extraSources.some(e => e.revisionId === f.revisionId)));
  const menu = simulationMenu(state, actor.tenantId, storeId, now);
  const unpriced = state.products.filter(p => p.tenantId === actor.tenantId && p.storeId === storeId && p.status === 'active' && !menu.some(m => m.id === p.id));
  const metrics = calculateMetrics(state, actor, storeId, now);
  const sum = metrics.bundle.summary as Record<string, number | null>;
  const dash = storeDashboard(state, actor.tenantId, storeId, now);
  const has = dash.hasOrders;
  const scoped = <T extends { tenantId: string; storeId?: string | null }>(rows: T[]) => rows.filter(r => r.tenantId === actor.tenantId && (r.storeId === undefined || r.storeId === null || r.storeId === storeId));
  const tasks = scoped(state.workTasks || []).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const waiting = tasks.filter(t => t.status === 'ready' && t.revisionId && !state.contentRevisions.find(r => r.id === t.revisionId)?.currentApprovalId);
  const report = scoped(state.dailyReports).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const members = scoped(state.members);
  const weekAgo = Date.parse(now) - 7 * 86_400_000;
  const cases = scoped(state.supportCases).filter(c => c.status === 'open' || c.status === 'in_progress');
  const feedback = scoped(state.feedback).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)).slice(0, 3);
  const events = scoped(state.events).filter(e => e.status !== 'cancelled' && (!e.endsAt || e.endsAt >= now)).slice(0, 5);
  const threadTask = threadTaskId ? tasks.find(t => t.id === threadTaskId) : undefined;
  const threadDraft = threadTask && state.contentRevisions.find(r => r.id === threadTask.revisionId)?.packageData;
  const sim = scoped(state.simulatorRuns || []).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const window = (from: number, to: number) => { const days = dash.days.slice(from, to); return { orders: days.reduce((s, d) => s + d.orders, 0), revenueMinor: days.reduce((s, d) => s + d.revenueMinor, 0) }; };
  const change = (a: number, b: number) => b ? `${a >= b ? '+' : ''}${Math.round((a - b) / b * 1000) / 10}%` : null;
  const period = (w: { orders: number; revenueMinor: number }) => ({ orders: w.orders, revenue: money(w.revenueMinor, cur), average_order: w.orders ? money(Math.round(w.revenueMinor / w.orders), cur) : null });
  // Comparisons computed here, so the Agent quotes them instead of doing arithmetic it cannot verify.
  const last7 = window(7, 14), prev7 = window(0, 7), last3 = window(11, 14), prev3 = window(8, 11); // index 14 = today
  const compare = has ? {
    note: 'last_7_days = the 7 store days before today; full days only. A window with 0 orders and no data before it means no data, not no sales.',
    last_7_days: period(last7), previous_7_days: period(prev7), change_7d: { orders: change(last7.orders, prev7.orders), revenue: change(last7.revenueMinor, prev7.revenueMinor) },
    last_3_days: period(last3), previous_3_days: period(prev3), change_3d: { orders: change(last3.orders, prev3.orders), revenue: change(last3.revenueMinor, prev3.revenueMinor) },
    today_vs_yesterday_same_time: { orders: change(dash.today.orders ?? 0, dash.yesterday.sameTimeOrders ?? 0), revenue: change(dash.today.revenueMinor ?? 0, dash.yesterday.sameTimeRevenueMinor ?? 0) },
    best_day_14d: dash.days.slice(-14).reduce((best, d) => d.revenueMinor > best.revenueMinor ? d : best, dash.days[dash.days.length - 14]).date
  } : 'missing: no orders yet';
  return {
    now_local: `${localTime(now, tz)} (${tz})`,
    orders_come_from: 'the store till (cashier H5) in real time; demo stores can also run simulated sales from the dashboard',
    store: { name: store.name, timezone: tz, currency: cur, demo_store: tenant?.mode === 'demo' || tenant?.mode === 'test' },
    brand: facts.length ? facts.map(f => ({ key: f.key, value: f.value })) : 'missing: no approved brand facts yet (ask the owner to fill 门店资料)',
    menu: menu.length ? menu.map(m => ({ id: m.id, name: m.name, price: money(m.priceMinor, cur) })) : 'missing: no product with an approved price',
    menu_unpriced: unpriced.map(p => p.names.en || p.names['zh-CN'] || p.externalSku),
    business: {
      quality: metrics.freshness.quality, missing_reason: metrics.freshness.missingReason === 'orders_not_imported' ? 'no orders received from the till yet' : metrics.freshness.missingReason,
      note: 'cumulative = all observed orders so far, net of refunds; not "today"',
      cumulative: metrics.freshness.quality === 'missing' ? null : {
        net_revenue: money(sum.net_revenue_minor, cur), qualified_orders: sum.qualified_order_count, average_order_value: money(sum.average_order_value_minor === null ? null : Math.round(sum.average_order_value_minor as number), cur),
        member_revenue_share: pct(sum.member_revenue_share), repeat_30d_rate: pct(sum.repeat_30d_rate), conversion_7d_rate: pct(sum.conversion_7d_rate)
      },
      sources: metrics.sourceCoverage.map(s => ({ source: s.source, status: s.status, complete_through: s.completeThrough ? localTime(s.completeThrough, tz) : null }))
    },
    today: has ? {
      date: dash.today.date, revenue: money(dash.today.revenueMinor, cur), orders: dash.today.orders, average_order: money(dash.today.averageMinor, cur), member_share: pct(dash.today.memberShare),
      last_order_at: dash.today.lastOrderAt ? localTime(dash.today.lastOrderAt, tz) : null,
      yesterday_same_time: { revenue: money(dash.yesterday.sameTimeRevenueMinor, cur), orders: dash.yesterday.sameTimeOrders },
      yesterday_full_day: { revenue: money(dash.yesterday.revenueMinor, cur), orders: dash.yesterday.orders },
      by_hour: dash.today.hours.filter(h => h.orders).map(h => ({ hour: `${String(h.hour).padStart(2, '0')}:00`, orders: h.orders, revenue: money(h.revenueMinor, cur) }))
    } : 'missing: no orders yet',
    trend: has ? dash.days.slice(-14).map(d => ({ date: d.date, orders: d.orders, revenue: money(d.revenueMinor, cur) })) : 'missing',
    compare,
    products: dash.productsHaveItems ? dash.products.map(p => ({ name: p.name, qty_7d: p.qty, revenue_7d: money(p.revenueMinor, cur) })) : 'missing: orders carry no item lines (CSV import without items)',
    orders: dash.feed.slice(0, 10).map(o => ({ at: localTime(o.paidAt, tz), amount: money(o.amountMinor, cur), items: o.items.map(i => `${i.name}×${i.qty}`).join(', ') || null, member: o.member, source: o.source, simulated: o.synthetic })),
    work: {
      waiting_for_owner: waiting.slice(0, 5).map(t => t.goal.slice(0, 80)),
      recent_tasks: tasks.slice(0, 8).map(t => ({ goal: t.goal.slice(0, 80), kind: t.kind, status: t.status, draft_version: Math.max(0, t.version - 1) })),
      latest_brief: report ? { as_of: localTime(report.asOf, tz), status: report.status, hypotheses: report.hypotheses.map(h => h.text), todo: state.controlTasks.filter(c => report.taskIds.includes(c.id)).map(c => ({ title: c.title, status: c.status })) } : null
    },
    customers: { members: members.length, new_members_7d: members.filter(m => Date.parse(m.registeredAt) >= weekAgo).length, open_support_cases: cases.length, recent_feedback: feedback.map(f => f.evidenceExcerpt.slice(0, 160)) },
    campus: { upcoming_events: events.map(e => ({ name: e.name, starts: e.startsAt ? localTime(e.startsAt, tz) : null, registrations: e.registrationCount, capacity: e.capacity, status: e.status })), partners: state.partners.filter(p => p.tenantId === actor.tenantId).length },
    connections: {
      pos: (state.posConnections || []).filter(c => c.tenantId === actor.tenantId && c.storeId === storeId).map(c => ({ name: c.name, kind: c.kind, status: c.status, last_seen: c.lastSeenAt ? localTime(c.lastSeenAt, tz) : null, orders: c.orderCount })),
      simulator: sim ? { status: sim.status, scenario: sim.scenario, speed: sim.speed, orders_created: sim.ordersCreated } : null,
      recent_imports: scoped(state.imports).filter(b => !b.fileHash.startsWith('stream:')).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5).map(b => ({ kind: b.kind, source: b.source, status: b.status, rows: b.validRowCount }))
    },
    thread: threadTask ? { current_draft_task: { goal: threadTask.goal, kind: threadTask.kind, status: threadTask.status, languages: threadTask.languages, draft: threadDraft ? threadDraft.variants.map(v => ({ locale: v.locale, title: v.title, caption: v.caption.slice(0, 600) })) : null } } : { current_draft_task: null }
  };
}

/** The part of the context whose figures the server computed or the owner approved. Free text that customers,
 * POS item names, staff goals or earlier model output put in the prompt is left out, so a number planted there
 * (e.g. a feedback line "today's revenue 98,765") is still flagged when the Agent repeats it. */
export function trustedFigures(ctx: ReturnType<typeof buildStoreContext>): string {
  const { customers, campus, work, thread, products, orders, ...rest } = ctx; // compare/trend/today stay: all computed here
  return JSON.stringify({
    ...rest,
    customers: { members: customers.members, new_members_7d: customers.new_members_7d, open_support_cases: customers.open_support_cases },
    campus: { upcoming: campus.upcoming_events.map(e => ({ starts: e.starts, registrations: e.registrations, capacity: e.capacity })), partners: campus.partners },
    work: { waiting: work.waiting_for_owner.length, tasks: work.recent_tasks.map(t => t.draft_version), brief: work.latest_brief ? { as_of: work.latest_brief.as_of, todo: work.latest_brief.todo.length } : null },
    products: Array.isArray(products) ? products.map(p => ({ qty_7d: p.qty_7d, revenue_7d: p.revenue_7d })) : products,
    orders: orders.map(o => ({ at: o.at, amount: o.amount }))
  });
}

const NUMBER = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g;
const canonical = (value: string) => {
  const [whole, fraction = ''] = value.replace(/,/g, '').split('.');
  const decimal = fraction.replace(/0+$/, '');
  return (whole.replace(/^0+(?=\d)/, '') || '0') + (decimal ? '.' + decimal : '');
};
const asciiDigits = (text: string) => text.replace(/[০-৯]/g, d => String(d.charCodeAt(0) - 0x09e6));

/** Figures in a reply that appear nowhere in what the Agent was given. Small counts (0–10) are always fine. */
export function unverifiedNumbers(reply: string, sources: string[]): string[] {
  const known = new Set(sources.flatMap(s => (asciiDigits(s).match(NUMBER) || []).map(canonical)));
  const found = (asciiDigits(reply).match(NUMBER) || []).map(canonical);
  return [...new Set(found.filter(n => !known.has(n) && !(Number(n) <= 10 && Number.isInteger(Number(n)))))].slice(0, 10);
}
