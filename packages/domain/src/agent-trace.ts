/** Agent process trace: the real steps an agent turn, a work task or a daily report went through, appended
 * by the worker/route as each step starts or finishes. Nothing is pre-filled: a step that did not run is not
 * in the trace, so every request shows its own pipeline. The UI draws only these records. */

export type TraceStatus = 'wait' | 'running' | 'done' | 'need' | 'skip' | 'fail' | 'you';
export type TraceDetail = Record<string, string | number | boolean | null>;

/** Stages, in pipeline order; a step key is `<stage>.<name>`. */
export const TRACE_STAGES = ['input', 'guard', 'facts', 'report', 'agent', 'check', 'act', 'commit', 'you'] as const;
export type TraceStage = typeof TRACE_STAGES[number];

/** Steps of one conversational turn: understand → read the store → think → (check) → act. */
export const TURN_TRACE_KEYS = [
  'input.message', 'agent.context', 'agent.memory', 'agent.think', 'check.reply',
  'act.memory', 'act.answer', 'act.brief', 'act.tool', 'act.task', 'act.revise', 'act.propose', 'act.confirm', 'act.backfill'
] as const;
/** Steps a work task may record; only the ones that actually run are written. */
export const TASK_TRACE_KEYS = [
  'input.request', 'input.intent',
  'guard.queue', 'guard.permission',
  'facts.brand', 'facts.products', 'facts.metrics', 'facts.previous',
  'agent.draft',
  'check.schema', 'check.numbers', 'check.offers', 'check.languages',
  'commit.consistency', 'commit.version', 'commit.stale',
  'you.confirm'
] as const;
export const REPORT_TRACE_KEYS = [
  'input.request', 'guard.permission',
  'report.metrics', 'report.quality', 'report.rules', 'report.tasks',
  'commit.version', 'you.read'
] as const;
export type TraceKey = typeof TURN_TRACE_KEYS[number] | typeof TASK_TRACE_KEYS[number] | typeof REPORT_TRACE_KEYS[number];

export interface TraceStep { key: TraceKey; status: TraceStatus; detail?: TraceDetail; at?: string; ms?: number }

export const traceStage = (key: TraceKey): TraceStage => key.split('.')[0] as TraceStage;

/** Records a step: replaces it if already present (running → done), otherwise appends it in run order. */
export function setStep(trace: readonly TraceStep[], key: TraceKey, status: TraceStatus, detail?: TraceDetail, at = new Date().toISOString(), ms?: number): TraceStep[] {
  const next: TraceStep = { key, status, ...(detail ? { detail } : {}), at, ...(ms === undefined ? {} : { ms }) };
  return trace.some(s => s.key === key) ? trace.map(s => s.key === key ? next : s) : [...trace, next];
}

/** Trace for a task the moment it is queued. A task started from a conversation turn skips the input
 * steps: the turn already recorded what was asked and why a task was created. */
export function queuedTaskTrace(task: { kind: string; languages: readonly string[]; instruction: string; productIds: readonly string[] }, at = new Date().toISOString(), fromTurn = false): TraceStep[] {
  const revising = task.instruction.trim().length > 0;
  const input: TraceStep[] = fromTurn ? [] : [
    { key: 'input.request', status: 'done', detail: { mode: revising ? 'revise' : 'new' }, at },
    { key: 'input.intent', status: 'done', detail: { kind: task.kind, languages: task.languages.join(','), products: task.productIds.length }, at }
  ];
  return [...input, { key: 'guard.queue', status: 'running', at }];
}

/** Which step an error code belongs to, so a failure is shown where it actually happened. */
export function failedStepFor(code: string): TraceKey {
  if (code === 'task_permission_revoked') return 'guard.permission';
  if (code === 'generation_interrupted') return 'guard.queue';
  if (code === 'model_schema_invalid') return 'check.schema';
  if (code === 'unapproved_number_in_content') return 'check.numbers';
  if (code === 'unapproved_offer_in_content') return 'check.offers';
  if (code === 'facts_changed_during_generation') return 'commit.consistency';
  if (code === 'model_timeout') return 'commit.version';
  return 'agent.draft';
}

/** Marks where a run failed (appending that step if it never started) and stops anything still running. */
export function failTrace(trace: readonly TraceStep[], code: string, at = new Date().toISOString(), key: TraceKey = failedStepFor(code)): TraceStep[] {
  const stopped = trace.filter(s => s.status !== 'running' || s.key === key);
  return setStep(stopped, key, 'fail', { error: code }, at);
}
