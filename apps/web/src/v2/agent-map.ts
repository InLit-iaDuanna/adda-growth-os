/** Agent process map as a pipeline: the steps the server recorded, in the order they ran, one after another.
 * A greeting is four steps; a draft is longer — every request draws its own path, nothing is pre-drawn.
 * Collapsed to a one-line chain when finished, open while running; the reader's open/close choice is kept
 * across live updates. Serialized with Function#toString — self-contained, no imports. */
export function agentMap(K: any): void {
  const { esc, t, has } = K;
  const O = K.o = K.o || { pages: {}, submit: {}, click: {}, change: {}, timers: [] as any[], submitPrefix: [] as any[] };
  O.mapOpen = O.mapOpen || {};
  const LANG_SHORT: Record<string, string> = { en: 'loc.short.en', 'zh-CN': 'loc.short.zh-CN', bn: 'loc.short.bn' };

  const seconds = (ms: number) => t('trace.seconds', { n: ms < 10000 ? (ms / 1000).toFixed(1) : String(Math.round(ms / 1000)) });
  const languages = (list: unknown) => String(list || '').split(',').filter(Boolean).map(l => t(LANG_SHORT[l] || l)).join(' · ');
  const label = (key: string) => has('trace.step.' + key) ? t('trace.step.' + key) : key;

  /** Detail line for one step, in the reader's language. */
  function detail(step: any): string {
    const d = step.detail || {}, k = step.key, s = step.status;
    if (s === 'fail') return K.codeText(d.error || 'generation_failed');
    if (s === 'running') return has('trace.d.' + k + '.running') ? t('trace.d.' + k + '.running') : t('trace.d.running');
    if (k === 'input.request') return t('trace.d.input.request.' + (d.mode || 'new'));
    if (k === 'input.intent') return t('trace.d.input.intent', { kind: has('kind.' + d.kind) ? t('kind.' + d.kind) : d.kind, languages: languages(d.languages) });
    if (k === 'input.message') return t('trace.d.input.message', { n: d.chars ?? 0, language: t(LANG_SHORT[d.language] || 'loc.short.en') });
    if (k === 'guard.permission') return has('role.' + d.role) ? t('role.' + d.role) : String(d.role || '');
    if (k === 'agent.think') {
      const used = String(d.used || '').split(',').filter(Boolean).map((u: string) => has('trace.used.' + u) ? t('trace.used.' + u) : u).join('·');
      const decision = has('trace.decision.' + d.decision) ? t('trace.decision.' + d.decision) : '';
      return [t(d.engine === 'rules' ? 'trace.engine.rules' : 'trace.engine.agent') + (step.ms ? ' · ' + seconds(step.ms) : ''), decision, used && t('trace.d.used', { used }), d.per_day !== undefined && t('trace.d.agent.think.done', d)].filter(Boolean).join(' · ');
    }
    if (k === 'check.reply') return d.unverified ? t('trace.d.check.reply.need', { n: d.unverified }) : d.numbers ? t('trace.d.check.reply.done', { n: d.numbers }) : t('trace.d.check.reply.none');
    if (k === 'act.brief' && s === 'done') return t('trace.d.act.brief.done', { tasks: d.tasks ?? 0, status: has('trace.quality.' + d.status) ? t('trace.quality.' + d.status) : String(d.status || '') });
    if (k === 'act.tool') return has('chat.tool.' + d.tool) ? t('chat.tool.' + d.tool) : String(d.tool || '');
    if (k === 'act.task') return t('trace.d.act.task', { kind: has('kind.' + d.kind) ? t('kind.' + d.kind) : d.kind, languages: languages(d.languages) });
    if (k === 'facts.metrics') return t('trace.d.facts.metrics.done', { quality: has('trace.quality.' + d.quality) ? t('trace.quality.' + d.quality) : d.quality });
    if (k === 'agent.draft' && s === 'done') return t('trace.d.agent.draft.done.' + (d.engine === 'agent' ? 'agent' : 'template'), { s: seconds(step.ms || 0) });
    if (k === 'check.numbers' && !d.found) return t('trace.d.check.numbers.none');
    if (k === 'check.languages') return s === 'need' ? t('trace.d.check.languages.need') : languages(d.languages);
    if (k === 'you.confirm') return t('trace.d.you.confirm', { version: O.mapVersion || '' });
    const specific = 'trace.d.' + k + '.' + s;
    return has(specific) ? t(specific, d) : has('trace.d.' + k) ? t('trace.d.' + k, d) : '';
  }

  /** Overall summary for the header. */
  O.traceSummary = (trace: any[]) => {
    const failed = trace.find(s => s.status === 'fail');
    const times = trace.map(s => Date.parse(s.at)).filter(Number.isFinite);
    const start = times.length ? Math.min(...times) : Date.now();
    if (failed) return { state: 'failed', text: t('trace.state.failed', { step: label(failed.key) }) };
    if (trace.some(s => s.key === 'guard.queue' && s.status === 'running') || (trace.length === 1 && trace[0].key === 'input.message')) return { state: 'queued', text: t(O.workerAlive === false ? 'trace.state.workerDown' : 'trace.state.queued'), since: start };
    if (trace.some(s => s.status === 'running' || s.status === 'wait')) return { state: 'running', text: '', since: start };
    const end = times.length ? Math.max(...times) : start;
    return { state: 'done', text: t('trace.state.done', { n: trace.length, elapsed: seconds(end - start) }) };
  };

  /** Live elapsed counters tick without re-rendering the map (re-rendering would restart its animations). */
  O.tickTimers = () => {
    document.querySelectorAll<HTMLElement>('[data-since]').forEach(node => {
      node.textContent = t('trace.state.running', { elapsed: seconds(Date.now() - Number(node.dataset.since)) });
    });
  };

  /** The path this request took, by stage: "理解 → 读店 → 思考 → 起草 → 校验 → 保存 → 你". */
  function chain(trace: any[]): string {
    const stages: string[] = [];
    for (const s of trace) {
      const stage = s.key === 'agent.draft' ? 'draft' : s.key === 'agent.context' ? 'context' : s.key.split('.')[0];
      if (stages[stages.length - 1] !== stage) stages.push(stage);
    }
    return stages.map(s => t('trace.chain.' + s)).join(' → ');
  }

  /** opts: { id, open, version, foot: [[label, value]] } */
  O.mapHtml = (trace: any[], opts: any = {}) => {
    if (!trace?.length) return '';
    O.mapVersion = opts.version;
    const sum = O.traceSummary(trace);
    const id = opts.id || '';
    const open = id && id in O.mapOpen ? O.mapOpen[id] : (opts.open ?? sum.state !== 'done');
    const steps = trace.map((s, i) => {
      const d = detail(s);
      return `<li class="ps is-${esc(s.status)}${i === trace.length - 1 ? ' last' : ''}" data-stage="${esc(s.key.split('.')[0])}"><i aria-hidden="true"></i><div><b>${esc(label(s.key))}</b>${d ? `<small>${esc(d)}</small>` : ''}</div></li>`;
    }).join('');
    const status = sum.state === 'running' || sum.state === 'queued'
      ? `<span class="s live"${sum.state === 'running' ? ` data-since="${sum.since}"` : ''}>${esc(sum.state === 'queued' ? sum.text : t('trace.state.running', { elapsed: seconds(Date.now() - sum.since) }))}</span>`
      : `<span class="s ${sum.state === 'failed' ? 'bad' : ''}">${esc(sum.text)}</span>`;
    const foot = (opts.foot || []).map(([l, v]: [string, string]) => `<span>${esc(l)} <b>${esc(v)}</b></span>`).join('');
    return `<details class="pipe is-${esc(sum.state)}" ${open ? 'open' : ''} ${id ? `data-map="${esc(id)}"` : ''}><summary class="pipe-h"><span class="t">${esc(t('trace.title'))}</span><span class="chain">${esc(chain(trace))}</span>${status}</summary>`
      + `<ol class="pipe-steps" aria-label="${esc(t('trace.title'))}">${steps}</ol>${foot ? `<div class="run-foot">${foot}</div>` : ''}</details>`;
  };

  // Keep the reader's choice when live updates re-render the map.
  document.addEventListener('toggle', event => {
    const el = event.target as HTMLElement;
    if (el instanceof HTMLDetailsElement && el.dataset.map) O.mapOpen[el.dataset.map] = el.open;
  }, true);
}
