/** Store operations shared by the owner's own forms and by Agent proposals the owner confirmed. Every operation
 * has one entry here: who may run it, how its arguments are checked and resolved against the current state,
 * and how it is applied — inside the caller's `mutate`, together with its audit event. The audit metadata says
 * how it was asked for: `via: 'manual'` (the owner's form) or `via: 'agent'` with the proposal id. */
import { randomUUID } from 'node:crypto';
import { hasBrandPermission, hasPermission } from './auth';
import type { ActorContext, DatabaseState } from './types';
import { SIM_BACKFILL_DAYS, SIM_DURATIONS_MIN, SIM_SCENARIOS, SIM_SPEEDS, simulationMenu, type SimScenario, type SimulatorRun } from './simulator';
import { DomainError, requireCondition } from './validation';

export const STORE_OPS = ['member.create', 'product.create', 'product.price', 'product.status', 'ordering.set', 'simulator.start', 'simulator.stop'] as const;
export type StoreOpName = typeof STORE_OPS[number];
export type OpArgs = Record<string, string | number | boolean | null>;
/** One resolved operation: its arguments are complete and self-describing (names and old values included),
 * so the confirmation card and the audit log can show exactly what will change. */
export interface StoreOp { name: StoreOpName; args: OpArgs }
export type OpVia = { via: 'manual' } | { via: 'agent'; proposalId: string };

export const SIMULATOR_SOURCE = 'pos_simulator';
const MEMBER_CODE = /^[A-Za-z0-9][A-Za-z0-9_-]{1,39}$/;
/** Long digit runs look like phone or card numbers; member names never need them. */
const LOOKS_PERSONAL = /\d{7,}|@/;
const MAX_PRICE_MINOR = 10_000_000;

const text = (value: unknown, max: number) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const productName = (p: { names: Record<string, string> }) => p.names.en || p.names['zh-CN'] || Object.values(p.names)[0] || '';
const isDemo = (state: DatabaseState, tenantId: string) => ['demo', 'test'].includes(state.tenants.find(t => t.id === tenantId)?.mode || '');

function audit(state: DatabaseState, actor: ActorContext, storeId: string, action: string, resourceType: string, resourceId: string, metadata: Record<string, unknown>, via: OpVia, now: string) {
  state.auditEvents.push({ id: randomUUID(), tenantId: actor.tenantId, storeId, actorUserId: actor.userId, action, resourceType, resourceId, metadata: { ...metadata, via: via.via, ...(via.via === 'agent' ? { proposal_id: via.proposalId } : {}) }, createdAt: now });
}

/** Money as typed by a person or the model: "180", "180.5", "180.50", or minor units as an integer. */
export function parsePrice(value: unknown): number {
  const minor = typeof value === 'number' && Number.isSafeInteger(value) ? value
    : typeof value === 'string' && /^\d{1,7}(\.\d{1,2})?$/.test(value.trim()) ? Math.round(Number(value.trim()) * 100) : NaN;
  requireCondition(Number.isSafeInteger(minor) && minor > 0 && minor <= MAX_PRICE_MINOR, 'price_invalid', 400);
  return minor;
}

function storeProduct(state: DatabaseState, actor: ActorContext, storeId: string, args: Record<string, unknown>) {
  const byId = typeof args.product_id === 'string' && args.product_id ? state.products.find(p => p.id === args.product_id && p.tenantId === actor.tenantId && p.storeId === storeId) : undefined;
  const wanted = text(args.product_name, 120).toLowerCase();
  const byName = !byId && wanted ? state.products.filter(p => p.tenantId === actor.tenantId && p.storeId === storeId && Object.values(p.names).some(n => n.toLowerCase() === wanted)) : [];
  requireCondition(byName.length <= 1, 'product_ambiguous', 409);
  const product = byId || byName[0];
  requireCondition(product, 'product_not_found', 404);
  return product;
}

function currentPrice(state: DatabaseState, productId: string) {
  const p = state.products.find(x => x.id === productId);
  const v = p && state.priceVersions.find(x => x.id === p.currentPriceVersionId);
  return v && v.status === 'approved' ? v.amountMinor : null;
}

/** A new approved price version, the same effect as the owner's menu form (and repository.addPriceVersion). */
function approvePrice(state: DatabaseState, actor: ActorContext, productId: string, amountMinor: number, currency: string, citation: string, now: string) {
  const versions = state.priceVersions.filter(v => v.productId === productId);
  const version = { id: randomUUID(), tenantId: actor.tenantId, productId, version: Math.max(0, ...versions.map(v => v.version)) + 1, currency, amountMinor, validFrom: now, validTo: null, status: 'approved' as const, sourceCitation: citation, createdBy: actor.userId, createdAt: now };
  state.priceVersions.push(version);
  const product = state.products.find(p => p.id === productId)!;
  product.currentPriceVersionId = version.id; product.needsInput = product.needsInput.filter(n => n !== 'price'); product.updatedAt = now;
  for (const ref of state.brandReferences) if (ref.productPriceRefs.some(r => r.productId === productId && r.priceVersionId !== version.id)) { ref.status = 'stale'; ref.invalidatedAt = now; ref.invalidationReason = 'price_version_changed'; }
  return version;
}

interface OpSpec {
  allowed(actor: ActorContext): boolean;
  /** Checks and completes the arguments against the current state; throws a DomainError when it cannot run. */
  resolve(state: DatabaseState, actor: ActorContext, storeId: string, args: Record<string, unknown>): OpArgs;
  apply(state: DatabaseState, actor: ActorContext, storeId: string, args: OpArgs, via: OpVia, now: string): OpArgs;
}

const OPS: Record<StoreOpName, OpSpec> = {
  'member.create': {
    allowed: actor => hasPermission(actor, 'outreach:create'),
    resolve(state, actor, storeId, args) {
      const code = text(args.code, 40), name = text(args.name, 60);
      requireCondition(MEMBER_CODE.test(code), 'member_code_invalid', 400);
      requireCondition(!LOOKS_PERSONAL.test(name), 'member_name_invalid', 400);
      requireCondition(!state.members.some(m => m.tenantId === actor.tenantId && m.storeId === storeId && m.externalMemberId.toLowerCase() === code.toLowerCase()), 'member_code_taken', 409);
      return { code, name: name || null };
    },
    apply(state, actor, storeId, args, via, now) {
      // Registration only: no contact and no marketing consent — consent is a separate, explicit event.
      const member = { id: randomUUID(), tenantId: actor.tenantId, storeId, externalMemberId: String(args.code), displayName: (args.name as string) || null, registeredAt: now, language: null, contact: null, contactHmac: null, publicAccessTokenHash: null, isSynthetic: isDemo(state, actor.tenantId), contactVerified: false, verificationProof: null, verificationExpiresAt: null, createdAt: now };
      state.members.push(member);
      audit(state, actor, storeId, 'member.created', 'member', member.id, { code: member.externalMemberId }, via, now);
      return { member_id: member.id, code: member.externalMemberId };
    }
  },
  'product.create': {
    allowed: actor => hasBrandPermission(actor, 'product:write') && hasBrandPermission(actor, 'brand:approve'),
    resolve(state, actor, storeId, args) {
      const name = text(args.product_name ?? args.name, 120);
      requireCondition(name, 'product_name_required', 400);
      requireCondition(!state.products.some(p => p.tenantId === actor.tenantId && p.storeId === storeId && Object.values(p.names).some(n => n.toLowerCase() === name.toLowerCase())), 'product_exists', 409);
      const store = state.stores.find(s => s.id === storeId)!;
      return { product_name: name, price: parsePrice(args.price), currency: store.currency };
    },
    apply(state, actor, storeId, args, via, now) {
      const product = { id: randomUUID(), tenantId: actor.tenantId, storeId, externalSku: 'operator-' + randomUUID(), names: { en: String(args.product_name) }, status: 'active' as const, needsInput: [], currentPriceVersionId: null, createdAt: now, updatedAt: now };
      state.products.push(product);
      approvePrice(state, actor, product.id, Number(args.price), String(args.currency), via.via === 'agent' ? '店主确认的 Agent 提议' : '店主表单确认', now);
      audit(state, actor, storeId, 'product.created', 'product', product.id, { name: args.product_name, price_minor: args.price }, via, now);
      return { product_id: product.id };
    }
  },
  'product.price': {
    allowed: actor => hasBrandPermission(actor, 'product:write') && hasBrandPermission(actor, 'brand:approve'),
    resolve(state, actor, storeId, args) {
      const product = storeProduct(state, actor, storeId, args), price = parsePrice(args.price), old = currentPrice(state, product.id);
      requireCondition(old !== price, 'price_unchanged', 409);
      return { product_id: product.id, product_name: productName(product), price, old_price: old, currency: state.stores.find(s => s.id === storeId)!.currency };
    },
    apply(state, actor, storeId, args, via, now) {
      const version = approvePrice(state, actor, String(args.product_id), Number(args.price), String(args.currency), via.via === 'agent' ? '店主确认的 Agent 提议' : '店主表单确认', now);
      audit(state, actor, storeId, 'product.price_version.created', 'price_version', version.id, { product_id: args.product_id, price_minor: args.price, old_price_minor: args.old_price }, via, now);
      return { price_version_id: version.id };
    }
  },
  'product.status': {
    allowed: actor => hasBrandPermission(actor, 'product:write'),
    resolve(state, actor, storeId, args) {
      requireCondition(typeof args.available === 'boolean', 'product_status_invalid', 400);
      const product = storeProduct(state, actor, storeId, args);
      requireCondition((product.status === 'active') !== args.available, 'product_status_unchanged', 409);
      return { product_id: product.id, product_name: productName(product), available: args.available as boolean };
    },
    apply(state, actor, storeId, args, via, now) {
      const product = state.products.find(p => p.id === args.product_id)!;
      product.status = args.available ? 'active' : 'inactive'; product.updatedAt = now;
      audit(state, actor, storeId, args.available ? 'product.listed' : 'product.delisted', 'product', product.id, { name: args.product_name }, via, now);
      return {};
    }
  },
  'ordering.set': {
    allowed: actor => hasPermission(actor, 'settings:manage'),
    resolve(state, _actor, storeId, args) {
      requireCondition(typeof args.enabled === 'boolean', 'ordering_invalid', 400);
      const store = state.stores.find(s => s.id === storeId)!;
      const note = args.note === undefined ? store.ordering?.note ?? null : text(args.note, 200) || null;
      requireCondition(!!store.ordering?.enabled !== args.enabled || (store.ordering?.note ?? null) !== note, 'ordering_unchanged', 409);
      return { enabled: args.enabled as boolean, note };
    },
    apply(state, actor, storeId, args, via, now) {
      const store = state.stores.find(s => s.id === storeId)!;
      store.ordering = { enabled: !!args.enabled, note: (args.note as string) || null, updatedAt: now, updatedBy: actor.userId };
      audit(state, actor, storeId, args.enabled ? 'ordering.enabled' : 'ordering.disabled', 'store', storeId, { note: args.note }, via, now);
      return {};
    }
  },
  'simulator.start': {
    allowed: actor => hasBrandPermission(actor, 'import:write'),
    resolve(state, actor, storeId, args) {
      // Simulated sales are for demo and test tenants only; a production store never receives synthetic orders.
      requireCondition(isDemo(state, actor.tenantId), 'simulator_demo_only', 403);
      requireCondition(simulationMenu(state, actor.tenantId, storeId).length > 0, 'simulator_menu_required', 409);
      return {
        scenario: SIM_SCENARIOS.includes(args.scenario as SimScenario) ? args.scenario as string : 'weekday',
        speed: (SIM_SPEEDS as readonly number[]).includes(args.speed as number) ? args.speed as number : 1,
        backfill_days: (SIM_BACKFILL_DAYS as readonly number[]).includes(args.backfill_days as number) ? args.backfill_days as number : 0,
        duration_min: (SIM_DURATIONS_MIN as readonly number[]).includes(args.duration_min as number) ? args.duration_min as number : 120,
        engine: args.engine === 'agent' ? 'agent' : 'rules'
      };
    },
    apply(state, actor, storeId, args, via, now) {
      state.posConnections ??= []; state.simulatorRuns ??= [];
      for (const r of state.simulatorRuns.filter(r => r.storeId === storeId && ['planning', 'running'].includes(r.status))) { r.status = 'stopped'; r.updatedAt = now; }
      let c = state.posConnections.find(x => x.storeId === storeId && x.kind === 'simulator' && x.status === 'active');
      if (!c) { c = { id: randomUUID(), tenantId: actor.tenantId, storeId, name: '模拟收银机 · Simulator', kind: 'simulator', source: SIMULATOR_SOURCE, tokenHash: null, tokenHint: null, status: 'active', lastSeenAt: null, orderCount: 0, createdBy: actor.userId, createdAt: now, updatedAt: now }; state.posConnections.push(c); }
      const run: SimulatorRun = { id: randomUUID(), tenantId: actor.tenantId, storeId, connectionId: c.id, scenario: args.scenario as SimScenario, speed: Number(args.speed), backfillDays: Number(args.backfill_days), durationMin: Number(args.duration_min), status: 'planning', plan: null, engine: args.engine as 'agent' | 'rules', trace: [], lease: null, deadline: null, startedAt: now, lastTickAt: null, stopAt: null, seq: 0, ordersCreated: 0, revenueMinor: 0, refunds: 0, error: null, createdBy: actor.userId, createdAt: now, updatedAt: now };
      state.simulatorRuns.push(run);
      audit(state, actor, storeId, 'simulator.started', 'simulator_run', run.id, { scenario: run.scenario, speed: run.speed, backfill_days: run.backfillDays, duration_min: run.durationMin }, via, now);
      return { run_id: run.id };
    }
  },
  'simulator.stop': {
    allowed: actor => hasBrandPermission(actor, 'import:write'),
    resolve(state, actor, storeId) {
      requireCondition((state.simulatorRuns || []).some(r => r.tenantId === actor.tenantId && r.storeId === storeId && ['planning', 'running'].includes(r.status)), 'simulator_not_running', 409);
      return {};
    },
    apply(state, actor, storeId, _args, via, now) {
      const runs = (state.simulatorRuns || []).filter(r => r.tenantId === actor.tenantId && r.storeId === storeId && ['planning', 'running'].includes(r.status));
      for (const r of runs) { r.status = 'stopped'; r.updatedAt = now; }
      audit(state, actor, storeId, 'simulator.stopped', 'store', storeId, { runs: runs.length }, via, now);
      return {};
    }
  }
};

export const opAllowed = (actor: ActorContext, name: StoreOpName) => OPS[name].allowed(actor);

/** Checks permission and arguments against the current state. */
export function resolveOp(state: DatabaseState, actor: ActorContext, storeId: string, name: unknown, args: Record<string, unknown>): StoreOp {
  requireCondition(STORE_OPS.includes(name as StoreOpName), 'op_unknown', 400);
  const op = name as StoreOpName;
  if (!OPS[op].allowed(actor)) throw new DomainError('op_forbidden', 403);
  return { name: op, args: OPS[op].resolve(state, actor, storeId, args) };
}

/** Re-resolves and applies one operation; call inside a mutate. */
export function runOp(state: DatabaseState, actor: ActorContext, storeId: string, op: StoreOp, via: OpVia, now: string): OpArgs {
  const fresh = resolveOp(state, actor, storeId, op.name, op.args);
  return OPS[fresh.name].apply(state, actor, storeId, fresh.args, via, now);
}
