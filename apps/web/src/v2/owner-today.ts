/** Owner workspace — Overview: observed metrics, daily report with ≤3 priority tasks, task composer. */
export function ownerToday(K: any): void {
  const { esc, t, api, scoped, can, toast, state } = K;
  const O = K.o;
  const KEY: Record<string, string> = { net_revenue_minor: 'net_revenue', qualified_order_count: 'orders', identity_coverage: 'identity', average_order_value_minor: 'avg_order', repeat_30d_rate: 'retention_30d', conversion_7d_rate: 'conversion_7d', member_revenue_share: 'member_share' };
  const day = (iso: string) => K.when(iso, { month: 'short', day: 'numeric' });

  const stat = (label: string, value: string, unit = '', sub = '') => `<div class="stat"><p class="stat-l">${esc(label)}</p><p class="stat-v">${esc(value)}${unit ? `<small>${esc(unit)}</small>` : ''}</p><p class="stat-d">${esc(sub)}</p></div>`;
  const na = (label: string, sub: string) => `<div class="stat"><p class="stat-l">${esc(label)}</p><p class="stat-v na">${esc(t('ov.na'))}</p><p class="stat-d warn">${esc(sub)}</p></div>`;

  O.statsHtml = (m: any) => {
    const s = m?.summary;
    if (!s) {
      const reason = K.has('ov.miss.' + m?.missing_reason) ? t('ov.miss.' + m.missing_reason) : t('ov.noData');
      return `<div class="stats">${na(t('ov.netRevenue'), reason)}${na(t('ov.orders'), reason)}${na(t('ov.conversion'), reason)}${na(t('ov.retention'), reason)}</div>`;
    }
    const money = K.moneyParts(s.net_revenue_minor);
    const observed = (s.complete_through ? t('ov.observedTo', { date: day(s.complete_through) }) : t('ov.observedSoFar')) + (s.quality === 'verified' ? '' : t('ov.provisionalSuffix'));
    return `<div class="stats">${money ? stat(t('ov.netRevenue'), money.value, money.unit, observed) : na(t('ov.netRevenue'), t('ov.noRevenue'))}`
      + stat(t('ov.orders'), String(s.qualified_order_count ?? '—'), '', t('ov.ordersSub'))
      + (s.mature_7d_registration_cohort_count ? stat(t('ov.conversion'), K.pct(s.conversion_7d_rate), '', t('ov.convSub', { a: s.converted_7d_count, b: s.mature_7d_registration_cohort_count })) : na(t('ov.conversion'), t('ov.convNa')))
      + (s.mature_30d_cohort_count ? stat(t('ov.retention'), K.pct(s.repeat_30d_rate), '', t('ov.retSub', { a: s.repeat_30d_count, b: s.mature_30d_cohort_count })) : na(t('ov.retention'), t('ov.retNa')))
      + '</div>';
  };

  function reportHtml(report: any, tasks: any[]) {
    const generate = can('report:read') ? `<button class="btn btn-ghost btn-sm" data-action="report-generate">${esc(t(report ? 'rep.refresh' : 'rep.generate'))}</button>` : '';
    if (!report) return `<section class="report"><div class="report-h"><div><h3>${esc(t('rep.title'))}</h3><p>${esc(t('rep.empty'))}</p></div>${generate}</div></section>`;
    const keyOf = (id: string) => { const m = report.metrics.find((x: any) => x.id === id); return m ? (KEY[m.metricKey] || m.metricKey) : id; };
    const cls: Record<string, string> = { verified: 'pill-ok', provisional: 'pill-run', missing: 'pill-fail' };
    const obs = report.observations.map((o: any) => `<div class="obs">${(o.metricRefs || []).slice(0, 1).map((r: string) => `<span class="key" title="${esc(r)}">${esc(keyOf(r))}</span>`).join('') || '<span class="n">—</span>'}<span>${esc(o.text)}</span></div>`).join('') || `<p class="empty">${esc(t('rep.noObs'))}</p>`;
    const hyp = report.hypotheses.map((h: any, i: number) => `<div class="obs"><span class="n">H${i + 1}</span><span>${esc(h.text)}</span></div>`).join('');
    const todo = tasks.slice(0, 3).map((x: any, i: number) => {
      const mine = x.owner_user_id === state.me.user.id, done = x.status === 'done';
      return `<div class="todo"><div class="todo-b"><p class="todo-t">${esc(x.title)}</p><p class="row-meta"><span>${esc(t('rep.due', { date: day(x.due_at) }))}</span><span>${esc(t('rep.owner', { who: mine ? t('rep.you') : x.owner_user_id }))}</span>${x.target_metric ? `<span>${esc(t('rep.target', { metric: x.target_metric }))}</span>` : ''}${(x.guardrails || []).length ? `<span>${esc(x.guardrails.join(' · '))}</span>` : ''}</p>${mine && !done ? `<form class="fld-row" data-ctask="${esc(x.id)}"><label class="fld"><span>${esc(t('rep.evidence'))}</span><input name="evidence" required maxlength="2000" placeholder="${esc(t('rep.evidencePh'))}"></label><div class="fld"><span>&nbsp;</span><button class="btn btn-ghost btn-sm">${esc(t('rep.markDone'))}</button></div></form>` : ''}</div><span class="${done ? 'pill pill-ok' : 'prio prio-' + (i + 1)}">${done ? esc(t('status.done')) : 'P' + (i + 1)}</span></div>`;
    }).join('');
    return `<section class="report"><div class="report-h"><div><h3>${esc(t('rep.titleDate', { date: day(report.as_of) }))}</h3><p>${esc(t('rep.sub', { v: report.version }) + (report.restated_from ? t('rep.restated') : ''))}</p></div><div class="chips"><span class="pill ${cls[report.status] || 'pill-idle'}">${esc(K.has('status.' + report.status) ? t('status.' + report.status) : report.status)}</span>${generate}</div></div>`
      + `<div class="report-s"><p class="label">${esc(t('rep.observations'))}</p>${obs}</div>`
      + (hyp ? `<div class="report-s"><p class="label">${esc(t('rep.hypotheses'))}</p>${hyp}</div>` : '')
      + `<div class="report-s"><p class="label">${esc(t('rep.tasks'))}</p>${todo || `<p class="empty">${esc(t('rep.noTasks'))}</p>`}</div></section>`;
  }

  function composer() {
    if (!can('campaign:create')) return '';
    const mode = t(O.settings?.mode === 'compatible' ? 'cmp.modeCompatible' : O.settings?.mode === 'codebuddy' ? 'cmp.modeCodebuddy' : 'cmp.modeTemplate');
    const single = O.profile?.products?.length === 1 ? [O.profile.products[0].id] : [];
    return `<form class="compose" id="task-create"><p class="label">${esc(t('cmp.label'))}</p><textarea name="goal" required maxlength="4000" aria-label="${esc(t('cmp.label'))}" placeholder="${esc(t('cmp.placeholder'))}"></textarea>
<div class="compose-opts"><div><p class="label">${esc(t('cmp.type'))}</p><div class="chips" role="radiogroup" aria-label="${esc(t('cmp.type'))}">${['auto', 'copy', 'plan', 'analysis'].map((v, i) => `<button type="button" class="chip" data-kind="${v}" aria-pressed="${i === 0}">${esc(t('kind.' + v))}</button>`).join('')}</div></div><div><p class="label">${esc(t('cmp.languages'))}</p>${O.languageChecks()}</div></div>
<details class="variant"><summary class="label">${esc(t('cmp.products'))}</summary>${O.productChecks(single)}</details>
<div class="compose-row"><button class="btn btn-primary">${esc(t('cmp.submit'))}</button><span class="hint">${esc(mode)} · ${esc(t('cmp.hint'))}</span></div></form>`;
  }

  O.pages.today = async (token: number) => {
    O.title(new Intl.DateTimeFormat(K.locale(), { dateStyle: 'medium', timeZone: state.timezone }).format(new Date()));
    const [metrics, reports] = await Promise.all([
      api(scoped('/api/metrics')).catch((e: any) => ({ error: e })),
      can('report:read') ? api(scoped('/api/reports/daily')) : Promise.resolve({ items: [], tasks: [] })
    ]);
    if (token !== O.epoch) return;
    const latest = [...(reports.items || [])].sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at)))[0];
    O.view(`${metrics.error ? `<p class="notice notice-err">${esc(K.errorText(metrics.error))}</p>` : O.statsHtml(metrics)}${reportHtml(latest, reports.tasks || [])}${composer()}<div class="page-head"><h2>${esc(t('cmp.recent'))}</h2><a class="btn btn-ghost btn-sm" href="#tasks">${esc(t('common.viewAll'))}</a></div>${O.taskCards(O.tasks.slice(0, 4))}`);
    O.setCount('today', (reports.tasks || []).filter((x: any) => x.status !== 'done').length);
  };

  O.click['report-generate'] = async () => { await api('/api/reports/daily', 'POST', { store_id: state.storeId }); await O.route(); toast(t('rep.updated')); };
  O.click.kind = (button: HTMLElement) => { button.closest('[role=radiogroup]')!.querySelectorAll('[data-kind]').forEach(b => b.setAttribute('aria-pressed', String(b === button))); };
  O.submit['task-create'] = async (form: HTMLFormElement) => {
    const { val, all } = K.form(form);
    const kind = form.querySelector('[data-kind][aria-pressed=true]')?.getAttribute('data-kind') || 'auto';
    await O.createTask({ store_id: state.storeId, goal: val('goal'), kind, languages: all('languages'), product_ids: all('product_ids') });
  };
  O.submitPrefix.push(['ctask', async (form: HTMLFormElement) => {
    await api('/api/control-tasks/' + encodeURIComponent(form.dataset.ctask!) + '/complete', 'POST', { evidence: K.form(form).val('evidence') });
    state.dirty = false; await O.route(); toast(t('rep.doneToast'));
  }]);
}
