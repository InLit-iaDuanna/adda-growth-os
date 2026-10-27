/** Till and simulator: the store's own cashier H5 (orders are settled there — no CSV import), optional external
 * POS connections with a push API (token shown exactly once), and the demo simulator shown as a dashboard tab.
 * Serialized with Function#toString — self-contained, no imports. */
export function ownerConnections(K: any): void {
  const { esc, t, api, scoped, can, toast, state } = K;
  const O = K.o;
  const REFRESH_MS = 3000;
  let shownToken: { id: string; token: string } | null = null;

  const curl = (token: string) => `curl -X POST ${location.origin}/api/pos/v1/orders \\
  -H "Authorization: Bearer ${token}" -H "Content-Type: application/json" \\
  -d '{"orders":[{"external_order_id":"T-0001","paid_at":"${new Date().toISOString()}","amount_minor":18000,
       "items":[{"name":"Milk tea","qty":1,"unit_minor":18000}]}],
       "complete_through":"${new Date().toISOString()}"}'`;

  /** The cashier H5 is the store's own till: every checkout there is an order. */
  function till(data: any) {
    const reg = data.connections.find((c: any) => c.kind === 'register' && c.status === 'active');
    const url = location.origin + '/staff';
    return `<section class="card till"><div class="card-head"><p class="card-title">${esc(t('till.title'))}</p><span class="pill ${reg?.lastSeenAt && Date.now() - Date.parse(reg.lastSeenAt) < 120000 ? 'pill-ok' : 'pill-idle'}">${esc(reg?.lastSeenAt && Date.now() - Date.parse(reg.lastSeenAt) < 120000 ? t('till.online') : t('till.offline'))}</span></div>
<p class="muted">${esc(t('till.hint'))}</p><div class="till-link"><code>${esc(url)}</code><button class="btn btn-ghost btn-sm" type="button" data-action="till-copy" data-url="${esc(url)}">${esc(t('task.copyLink'))}</button><a class="btn btn-primary btn-sm" href="/staff" target="_blank" rel="noopener">${esc(t('till.open'))}</a></div>
<p class="row-meta"><span>${esc(t('data.orders', { n: reg?.orderCount || 0 }))}</span><span>${esc(reg?.lastSeenAt ? t('data.lastSeen', { ago: K.ago(reg.lastSeenAt) }) : t('data.neverSeen'))}</span></p></section>`;
  }

  function connections(data: any) {
    const owner = can('integration:manage');
    const rows = data.connections.filter((c: any) => c.kind === 'push_api').map((c: any) => `<div class="row conn"><div><p class="row-title">${esc(c.name)} <span class="tag${c.kind === 'simulator' ? ' sim' : ''}">${esc(t('data.kind.' + c.kind))}</span></p><p class="row-meta"><span>${esc(t('data.source'))} <code>${esc(c.source)}</code></span>${c.tokenHint ? `<span>${esc(t('data.token'))} <code>${esc(c.tokenHint)}</code></span>` : ''}<span>${esc(t('data.orders', { n: c.orderCount }))}</span><span>${esc(c.lastSeenAt ? t('data.lastSeen', { ago: K.ago(c.lastSeenAt) }) : t('data.neverSeen'))}</span></p></div><span class="pill ${c.status === 'active' ? 'pill-ok' : 'pill-idle'}">${esc(t('data.status.' + c.status))}</span>${owner && c.status === 'active' && c.kind === 'push_api' ? `<button class="btn btn-text btn-sm" type="button" data-action="pos-revoke" data-id="${esc(c.id)}">${esc(t('data.revoke'))}</button>` : ''}</div>`).join('');
    const token = shownToken ? `<div class="token-once" role="status"><p class="label">${esc(t('data.tokenOnce'))}</p><code class="tok">${esc(shownToken.token)}</code><button class="btn btn-ghost btn-sm" type="button" data-action="pos-copy">${esc(t('task.copy'))}</button><p class="muted">${esc(t('data.example'))}</p><pre>${esc(curl(shownToken.token))}</pre></div>` : '';
    return `<details class="card ext"${shownToken || data.connections.some((c: any) => c.kind === 'push_api') ? ' open' : ''}><summary class="card-title">${esc(t('data.pos'))}</summary><p class="muted">${esc(t('data.posHint'))}</p>${rows || `<p class="empty">${esc(t('data.noConn'))}</p>`}${token}
${owner ? `<form id="pos-create" class="inline-form"><input name="name" required maxlength="60" placeholder="${esc(t('data.namePh'))}" aria-label="${esc(t('data.name'))}"><button class="btn btn-primary">${esc(t('data.create'))}</button></form>` : `<p class="muted">${esc(t('data.ownerOnly'))}</p>`}
<details class="spec"><summary>${esc(t('data.spec'))}</summary><ul><li><code>POST /api/pos/v1/orders</code> — ${esc(t('data.spec.orders'))}</li><li><code>POST /api/pos/v1/refunds</code> — ${esc(t('data.spec.refunds'))}</li><li><code>POST /api/pos/v1/heartbeat</code> — ${esc(t('data.spec.heartbeat'))}</li></ul><p class="muted">${esc(t('data.spec.rules'))}</p></details></details>`;
  }

  function planBars(plan: any) {
    const W = 480, H = 60, max = Math.max(1, ...plan.hourlyOrders), bw = W / 24;
    return `<svg class="chart mini" viewBox="0 0 ${W} ${H + 14}" role="img" aria-label="${esc(t('sim.plan'))}">${plan.hourlyOrders.map((n: number, h: number) => `<g><title>${String(h).padStart(2, '0')}:00 · ${n}</title><rect class="bar" x="${(h * bw + 1).toFixed(1)}" y="${(H - H * n / max).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${Math.max(n ? 2 : 0, H * n / max).toFixed(1)}" rx="1"/>${h % 6 === 0 ? `<text class="lbl" x="${(h * bw + bw / 2).toFixed(1)}" y="${H + 12}" text-anchor="middle">${String(h).padStart(2, '0')}</text>` : ''}</g>`).join('')}</svg>`;
  }

  function simulator(data: any) {
    const sim = data.simulator;
    if (!sim.allowed) return `<section class="card"><p class="card-title">${esc(t('sim.title'))}</p><p class="muted">${esc(t('sim.demoOnly'))}</p></section>`;
    const run = sim.run, active = run && ['planning', 'running'].includes(run.status);
    const opt = (name: string, values: any[], label: (v: any) => string, selected: any) => `<label class="fld"><span>${esc(t('sim.f.' + name))}</span><select name="${name}">${values.map(v => `<option value="${esc(String(v))}" ${v === selected ? 'selected' : ''}>${esc(label(v))}</option>`).join('')}</select></label>`;
    const status = run ? `<div class="sim-status is-${esc(run.status)}"><p><span class="live-dot"></span><b>${esc(t('sim.status.' + run.status))}</b> · ${esc(t('sim.scenario.' + run.scenario))} · ×${run.speed}${run.engine ? ' · ' + esc(t(run.engine === 'agent' ? 'trace.engine.agent' : 'trace.engine.rules')) : ''}</p>
<div class="sim-nums"><div><small>${esc(t('sim.orders'))}</small><b>${run.ordersCreated}</b></div><div><small>${esc(t('sim.revenue'))}</small><b>${esc(K.money(run.revenueMinor))}</b></div><div><small>${esc(t('sim.refunds'))}</small><b>${run.refunds}</b></div><div><small>${esc(t('sim.until'))}</small><b>${esc(run.stopAt ? K.when(run.stopAt, { hour: '2-digit', minute: '2-digit' }) : run.status === 'running' ? t('sim.untilStopped') : '—')}</b></div></div>
${run.error ? `<p class="notice notice-err">${esc(K.codeText(run.error))}</p>` : ''}${run.trace?.length ? O.mapHtml(run.trace, { id: 'sim-' + run.id }) : ''}
${run.plan ? `<p class="label">${esc(t('sim.plan'))}</p>${planBars(run.plan)}${run.plan.notes?.length ? `<ul class="hyp">${run.plan.notes.map((n: string) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}` : ''}</div>` : '';
    return `<section class="card sim"><div class="card-head"><p class="card-title">${esc(t('sim.title'))}</p><span class="tag sim">${esc(t('dash.simulated'))}</span></div><p class="muted">${esc(t('sim.hint'))}</p>
${sim.menu ? '' : `<p class="notice">${esc(t('sim.needMenu'))} <a href="#page/settings">${esc(t('nav.ws.settings'))}</a></p>`}
${status}
${active ? `<div class="acts"><button class="btn btn-ghost" type="button" data-action="sim-stop">${esc(t('sim.stop'))}</button><a class="btn btn-text" href="#page/dashboard">${esc(t('sim.watch'))}</a></div>`
  : sim.menu ? `<form id="sim-start"><div class="fld-row">${opt('scenario', sim.scenarios, v => t('sim.scenario.' + v), 'weekday')}${opt('speed', sim.speeds, v => t('sim.speed', { n: v }), 20)}${opt('backfill_days', sim.backfill_days, v => t('sim.backfill.' + v), 7)}${opt('duration_min', sim.durations, v => v ? t('sim.minutes', { n: v }) : t('sim.untilStopped'), 120)}${opt('engine', sim.ai ? ['agent', 'rules'] : ['rules'], v => t(v === 'agent' ? 'sim.engine.agent' : 'sim.engine.rules'), sim.ai ? 'agent' : 'rules')}</div><button class="btn btn-primary">${esc(t('sim.start'))}</button></form>` : ''}</section>`;
  }

  /** Till + external registers, for the store-management page. */
  O.tillHtml = (data: any) => till(data) + connections(data);

  /** Dashboard tab: the demo simulator. Live part refreshes while it runs; forms are never wiped mid-edit. */
  O.pages.sim = async (token: number) => {
    O.title(t('nav.ws.dashboard'));
    const load = async () => {
      const data = await api(scoped('/api/pos/connections'));
      if (token !== O.epoch) return;
      const view = document.getElementById('view');
      if (!view) return;
      const html = O.dashTabs('sim', data.simulator?.allowed) + simulator(data);
      if (view.dataset.html !== html && !state.dirty) { view.innerHTML = html; view.dataset.html = html; }
      const run = data.simulator?.run;
      if (run && ['planning', 'running'].includes(run.status)) O.timers.push(setTimeout(() => { if (token === O.epoch) void load().catch(() => undefined); }, REFRESH_MS));
    };
    await load();
  };

  O.submit['pos-create'] = async (form: HTMLFormElement) => {
    const r = await api('/api/pos/connections', 'POST', { store_id: state.storeId, name: K.form(form).val('name') });
    shownToken = { id: r.connection.id, token: r.token };
    state.dirty = false; await O.route(); toast(t('data.created'));
  };
  O.click['till-copy'] = async (b: HTMLElement) => { await K.copyText(b.dataset.url!); toast(t('common.copied')); };
  O.click['pos-copy'] = async () => { if (shownToken) { await K.copyText(shownToken.token); toast(t('common.copied')); } };
  O.click['pos-revoke'] = async (b: HTMLElement) => {
    if (!confirm(t('data.revokeConfirm'))) return;
    await api('/api/pos/connections/' + encodeURIComponent(b.dataset.id!) + '/revoke', 'POST', {});
    if (shownToken?.id === b.dataset.id) shownToken = null;
    await O.route(); toast(t('data.revoked'));
  };
  O.submit['sim-start'] = async (form: HTMLFormElement) => {
    const { val } = K.form(form);
    await api('/api/simulator/start', 'POST', { store_id: state.storeId, scenario: val('scenario'), speed: Number(val('speed')), backfill_days: Number(val('backfill_days')), duration_min: Number(val('duration_min')), engine: val('engine') });
    state.dirty = false; await O.route(); toast(t('sim.started'));
  };
  O.click['sim-stop'] = async () => { await api('/api/simulator/stop', 'POST', { store_id: state.storeId }); await O.route(); toast(t('sim.stopped')); };
}
