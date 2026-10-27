/** Agent work as one status line, in the manner of the Claude desktop app: while the Agent works the line says
 * what it is doing right now ("正在思考…") with a live timer; when it is done it collapses to "用了 12 秒 · 5 步".
 * Click it to see every step it actually took, in order, with what it found and how long it took. Nothing is
 * pre-drawn: each request shows only its own steps. Serialized with Function#toString — self-contained. */
export function agentMap(K: any): void {
  const { esc, t, has } = K;
  const O = K.o = K.o || { pages: {}, submit: {}, click: {}, change: {}, timers: [] as any[], submitPrefix: [] as any[] };
  O.mapOpen = O.mapOpen || {};
  const LANG_SHORT: Record<string, string> = { en: 'loc.short.en', 'zh-CN': 'loc.short.zh-CN', bn: 'loc.short.bn' };

  const seconds = (ms: number) => t('trace.seconds', { n: ms < 10000 ? (ms / 1000).toFixed(1) : String(Math.round(ms / 1000)) });
  const languages = (list: unknown) => String(list || '').split(',').filter(Boolean).map(l => t(LANG_SHORT[l] || l)).join(' · ');
  const label = (step: any) => {
    const k = step.key;
    if (k === 'act.confirm') return t('trace.step.act.confirm.' + (step.status === 'done' ? 'done' : step.status === 'skip' ? 'skip' : 'fail'));
    return has('trace.step.' + k) ? t('trace.step.' + k) : k;
  };

  /** What one step found, in the reader's language. */
  function detail(step: any): string {
    const d = step.detail || {}, k = step.key, s = step.status;
    if (s === 'fail') return K.codeText(d.error || 'generation_failed');
    if (s === 'running') return has('trace.d.' + k + '.running') ? t('trace.d.' + k + '.running') : '';
    if (k === 'input.request') return t('trace.d.input.request.' + (d.mode || 'new'));
    if (k === 'input.intent') return t('trace.d.input.intent', { kind: has('kind.' + d.kind) ? t('kind.' + d.kind) : d.kind, languages: languages(d.languages) });
    if (k === 'input.message') return t('trace.d.input.message', { n: d.chars ?? 0, language: t(LANG_SHORT[d.language] || 'loc.short.en') });
    if (k === 'agent.context') return d.orders === null || d.orders === undefined ? (d.sections ? t('trace.d.agent.context', d) : t('trace.d.agent.context.none')) : t('trace.d.agent.context.today', { orders: d.orders, revenue: d.revenue || '—' });
    if (k === 'agent.memory') return t('trace.d.agent.memory', { store: d.store ?? 0, person: d.person ?? 0, convo: (d.earlier ?? 0) + (d.recent ?? 0) });
    if (k === 'guard.permission') return has('role.' + d.role) ? t('role.' + d.role) : String(d.role || '');
    if (k === 'agent.think') {
      const used = String(d.used || '').split(',').filter(Boolean).map((u: string) => has('trace.used.' + u) ? t('trace.used.' + u) : u).join('、');
      const decision = has('trace.decision.' + d.decision) ? t('trace.decision.' + d.decision) : '';
      return [decision && t('trace.d.decision', { decision }), used && t('trace.d.used', { used }), d.engine === 'rules' ? t('trace.engine.rules') : '', d.per_day !== undefined && t('trace.d.agent.think.done', d)].filter(Boolean).join(' · ');
    }
    if (k === 'check.reply') return d.unverified ? t('trace.d.check.reply.need', { n: d.unverified }) : d.numbers ? t('trace.d.check.reply.done', { n: d.numbers }) : t('trace.d.check.reply.none');
    if (k === 'act.memory') return [d.text ? '「' + d.text + '」' : '', d.added ? t('trace.d.memory.added', { n: d.added }) : '', d.updated ? t('trace.d.memory.updated', { n: d.updated }) : '', d.forgotten ? t('trace.d.memory.forgotten', { n: d.forgotten }) : ''].filter(Boolean).join(' · ');
    if (k === 'act.propose') return t('trace.d.act.propose', { n: d.ops ?? 1 }) + (d.rejected ? ' · ' + t('trace.d.act.propose.rejected', { n: d.rejected }) : '');
    if (k === 'act.confirm') return d.applied ? t('trace.d.act.confirm', { n: d.applied }) : '';
    if (k === 'act.brief' && s === 'done') return t('trace.d.act.brief.done', { tasks: d.tasks ?? 0, status: has('trace.quality.' + d.status) ? t('trace.quality.' + d.status) : String(d.status || '') });
    if (k === 'act.tool') return has('chat.tool.' + d.tool) ? t('chat.tool.' + d.tool) : String(d.tool || '');
    if (k === 'act.task') return t('trace.d.act.task', { kind: has('kind.' + d.kind) ? t('kind.' + d.kind) : d.kind, languages: languages(d.languages) });
    if (k === 'facts.metrics') return t('trace.d.facts.metrics.done', { quality: has('trace.quality.' + d.quality) ? t('trace.quality.' + d.quality) : d.quality });
    if (k === 'agent.draft' && s === 'done') return d.engine === 'agent' ? '' : t('trace.d.agent.draft.done.template', { s: '' }).replace(/\s*·\s*$/, '');
    if (k === 'check.numbers' && !d.found) return t('trace.d.check.numbers.none');
    if (k === 'check.languages') return s === 'need' ? t('trace.d.check.languages.need') : languages(d.languages);
    if (k === 'you.confirm') return t('trace.d.you.confirm', { version: O.mapVersion || '' });
    const specific = 'trace.d.' + k + '.' + s;
    return has(specific) ? t(specific, d) : has('trace.d.' + k) ? t('trace.d.' + k, d) : '';
  }

  /** Where the work stands, for the status line. */
  O.traceSummary = (trace: any[]) => {
    const failed = trace.find(s => s.status === 'fail' && s.key !== 'act.confirm');
    const times = trace.map(s => Date.parse(s.at)).filter(Number.isFinite);
    const start = times.length ? Math.min(...times) : Date.now();
    if (failed) return { state: 'failed', text: t('trace.state.failed', { step: label(failed) }) };
    if (trace.some(s => s.key === 'guard.queue' && s.status === 'running') || (trace.length === 1 && trace[0].key === 'input.message')) return { state: 'queued', text: t(O.workerAlive === false ? 'trace.state.workerDown' : 'trace.state.queued'), since: start };
    const running = [...trace].reverse().find(s => s.status === 'running' || s.status === 'wait');
    if (running) return { state: 'running', text: has('trace.now.' + running.key) ? t('trace.now.' + running.key) : t('trace.now.default'), since: start };
    // The owner's later decision on a proposal is not part of the Agent's working time.
    const end = Math.max(start, ...trace.filter(s => s.key !== 'act.confirm').map(s => Date.parse(s.at)).filter(Number.isFinite));
    return { state: 'done', text: t('trace.state.done', { n: trace.length, elapsed: seconds(end - start) }) };
  };

  /** Live timers tick in place, without re-rendering the line. */
  O.tickTimers = () => {
    document.querySelectorAll<HTMLElement>('[data-since]').forEach(node => { node.textContent = seconds(Date.now() - Number(node.dataset.since)); });
  };

  /** opts: { id, open, version, foot: [[label, value]] } */
  O.mapHtml = (trace: any[], opts: any = {}) => {
    if (!trace?.length) return '';
    O.mapVersion = opts.version;
    const sum = O.traceSummary(trace);
    const id = opts.id || '';
    const open = id && id in O.mapOpen ? O.mapOpen[id] : !!opts.open;
    const steps = trace.map(s => {
      const d = detail(s);
      return `<li class="st is-${esc(s.status)}" data-stage="${esc(s.key.split('.')[0])}" data-key="${esc(s.key)}"><i aria-hidden="true"></i><b>${esc(label(s))}${d ? `<small>${esc(d)}</small>` : ''}</b><em>${s.ms ? esc(seconds(s.ms)) : ''}</em></li>`;
    }).join('');
    const live = sum.state === 'running' || sum.state === 'queued';
    const icon = live ? '<span class="spin" aria-hidden="true"></span>' : sum.state === 'failed' ? '<span class="bad" aria-hidden="true"></span>' : '<span class="ok" aria-hidden="true"></span>';
    const time = live ? `<span class="time" data-since="${sum.since}">${esc(seconds(Date.now() - sum.since))}</span>` : '';
    const foot = (opts.foot || []).map(([l, v]: [string, string]) => `${esc(l)} ${esc(v)}`).join(' · ');
    return `<details class="steps is-${esc(sum.state)}" ${open ? 'open' : ''} ${id ? `data-map="${esc(id)}"` : ''}><summary>${icon}<span class="now">${esc(sum.text)}</span>${time}<span class="chev" aria-hidden="true"></span></summary>`
      + `<ol aria-label="${esc(t('trace.title'))}">${steps}</ol>${foot ? `<p class="foot">${foot}</p>` : ''}</details>`;
  };

  // Keep the reader's choice when live updates re-render the line.
  document.addEventListener('toggle', event => {
    const el = event.target as HTMLElement;
    if (el instanceof HTMLDetailsElement && el.dataset.map) O.mapOpen[el.dataset.map] = el.open;
  }, true);
}
