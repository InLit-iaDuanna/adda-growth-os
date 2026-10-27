/** Owner dashboard: today in store time (live), hours of today, the last 14 days, best sellers, the live order
 * feed and where the data comes from. Charts are inline SVG built from tokens (no style attributes: the CSP
 * allows only nonce styles). Missing data is shown as missing with the ways to connect it, never as zero.
 * Serialized with Function#toString — self-contained, no imports. */
export function ownerDashboard(K: any): void {
  const { esc, t, api, scoped, state } = K;
  const O = K.o;
  const REFRESH_MS = 5000;

  const hm = (iso: string) => K.when(iso, { hour: '2-digit', minute: '2-digit' });
  const delta = (now: number | null, before: number | null) => {
    if (now === null || before === null) return '';
    if (!before) return now ? `<em class="delta up">${esc(t('dash.vsNew'))}</em>` : '';
    const change = Math.round((now - before) / before * 100);
    return `<em class="delta ${change >= 0 ? 'up' : 'down'}">${esc(t('dash.vsYesterday', { pct: (change > 0 ? '+' : '') + change + '%' }))}</em>`;
  };

  /** Vertical bars. `marks` highlights indices (e.g. the current hour); labels every `every` bars. */
  function bars(values: number[], labels: string[], opts: { marks?: number[]; every?: number; fmt: (v: number) => string; aria: string; height?: number }) {
    const W = 640, H = opts.height || 150, top = 16, bottom = 22, max = Math.max(1, ...values), n = values.length, gap = n > 20 ? 3 : 6;
    const bw = (W - gap * (n - 1)) / n;
    const rects = values.map((v, i) => {
      const h = v ? Math.max(2, (H - top - bottom) * v / max) : 0, x = i * (bw + gap), y = H - bottom - h;
      const mark = opts.marks?.includes(i);
      return `<g><title>${esc(labels[i] + ' · ' + opts.fmt(v))}</title><rect class="bar${mark ? ' is-mark' : ''}${v ? '' : ' is-zero'}" x="${x.toFixed(1)}" y="${(v ? y : H - bottom - 1).toFixed(1)}" width="${bw.toFixed(1)}" height="${(v ? h : 1).toFixed(1)}" rx="1.5"/>`
        + (mark && v ? `<text class="val" x="${(x + bw / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle">${esc(opts.fmt(v))}</text>` : '')
        + (i % (opts.every || 1) === 0 || mark ? `<text class="lbl${mark ? ' is-mark' : ''}" x="${(x + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(labels[i])}</text>` : '') + '</g>';
    }).join('');
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.aria)}" preserveAspectRatio="none">${rects}</svg>`;
  }

  /** Horizontal bars for best sellers. */
  function rank(items: any[]) {
    const W = 640, row = 30, max = Math.max(1, ...items.map(p => p.revenueMinor));
    const body = items.map((p, i) => {
      const w = Math.max(3, (W - 250) * p.revenueMinor / max), y = i * row;
      return `<g><text class="rk-name" x="0" y="${y + 19}">${esc(p.name)}</text><rect class="bar${i === 0 ? ' is-mark' : ''}" x="150" y="${y + 7}" width="${w.toFixed(1)}" height="16" rx="2"/><text class="rk-val" x="${(158 + w).toFixed(1)}" y="${y + 19}">${esc(K.money(p.revenueMinor))} · ×${p.qty}</text></g>`;
    }).join('');
    return `<svg class="chart rank" viewBox="0 0 ${W} ${items.length * row}" role="img" aria-label="${esc(t('dash.products'))}">${body}</svg>`;
  }

  /** Tabs of the dashboard area: live, analysis, and (demo stores) the simulator. */
  O.dashTabs = (active: string, simAllowed: boolean) => `<nav class="dash-tabs" aria-label="${esc(t('nav.ws.dashboard'))}">${[['live', '#page/dashboard'], ['analysis', '#page/dashboard/analysis'], ...(simAllowed ? [['sim', '#page/dashboard/sim']] : [])].map(([id, href]) => `<a href="${href}" ${id === active ? 'aria-current="page"' : ''}>${esc(t('dash.tab.' + id))}</a>`).join('')}</nav>`;

  function empty(d: any) {
    return `<section class="dash-empty"><p class="eyebrow">${esc(t('dash.today'))}</p><h2>${esc(t('dash.emptyTitle'))}</h2><p>${esc(t('dash.emptyBody'))}</p>
<div class="ways"><a class="way" href="/staff" target="_blank" rel="noopener"><b>${esc(t('dash.way.till'))}</b><span>${esc(t('dash.way.tillSub'))}</span></a><a class="way" href="#page/team"><b>${esc(t('dash.way.pos'))}</b><span>${esc(t('dash.way.posSub'))}</span></a>${d.simulatorAllowed ? `<a class="way is-sim" href="#page/dashboard/sim"><b>${esc(t('dash.way.sim'))}</b><span>${esc(t('dash.way.simSub'))}</span></a>` : ''}</div></section>`;
  }

  function quality(d: any) {
    const cls = d.quality === 'verified' ? 'pill-ok' : d.quality === 'provisional' ? 'pill-run' : 'pill-fail';
    const reason = d.missing_reason && K.has('ov.miss.' + d.missing_reason) ? t('ov.miss.' + d.missing_reason) : '';
    return `<span class="pill ${cls}">${esc(t('trace.quality.' + d.quality))}</span>${reason ? `<span class="muted"> ${esc(reason)}</span>` : ''}`;
  }

  function html(d: any) {
    const today = d.today, y = d.yesterday;
    d = { ...d, days: d.days.slice(-14) };
    if (!d.hasOrders) return empty(d);
    const money = K.moneyParts(today.revenueMinor);
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: d.timezone, hour: '2-digit', hourCycle: 'h23' }).format(new Date(d.asOf))) % 24;
    const ask = ['dash.ask.compare', 'dash.ask.peak', 'dash.ask.product', 'dash.ask.next'].map(k => `<button type="button" data-ask="${esc(t(k))}">${esc(t(k))}</button>`).join('');
    const live = d.simulator ? `<a class="sim-tag" href="#page/dashboard/sim">${esc(t('dash.simRunning', { scenario: t('sim.scenario.' + d.simulator.scenario), speed: d.simulator.speed }))}</a>` : '';
    return `<section class="dash-hero"><p class="eyebrow"><span class="live-dot"></span>${esc(t('dash.todayLive', { date: K.when(d.asOf, { month: 'long', day: 'numeric', weekday: 'long' }) }))}${today.lastOrderAt ? ` · ${esc(t('dash.lastOrder', { ago: K.ago(today.lastOrderAt) }))}` : ''}${live}</p>
<div class="hero-row"><div class="big"><small>${esc(t('dash.revenue'))}</small><b>${esc(money ? money.value : '0')}<span>${esc(money ? money.unit : state.currency || '')}</span></b>${delta(today.revenueMinor, y.sameTimeRevenueMinor)}</div>
<div class="kpi"><small>${esc(t('dash.orders'))}</small><b>${esc(String(today.orders))}</b>${delta(today.orders, y.sameTimeOrders)}</div>
<div class="kpi"><small>${esc(t('dash.aov'))}</small><b>${esc(today.averageMinor === null ? '—' : K.money(today.averageMinor))}</b></div>
<div class="kpi"><small>${esc(t('dash.members'))}</small><b>${esc(today.memberShare === null ? '—' : K.pct(today.memberShare))}</b></div></div>
<div class="ask"><span>${esc(t('dash.askAgent'))}</span>${ask}</div></section>
<div class="dash-grid">
<section class="card span2"><div class="card-head"><p class="card-title">${esc(t('dash.hours'))}</p><span class="muted">${esc(t('dash.yesterdayFull', { orders: y.orders ?? 0, revenue: K.money(y.revenueMinor) }))}</span></div>${bars(today.hours.map((h: any) => h.revenueMinor), today.hours.map((h: any) => String(h.hour).padStart(2, '0')), { marks: [hour], every: 3, fmt: (v: number) => K.money(v), aria: t('dash.hours') })}</section>
<section class="card span2"><div class="card-head"><p class="card-title">${esc(t('dash.days'))}</p><span class="muted">${esc(t('dash.daysSum', { orders: d.days.reduce((s: number, x: any) => s + x.orders, 0), revenue: K.money(d.days.reduce((s: number, x: any) => s + x.revenueMinor, 0)) }))}</span></div>${bars(d.days.map((x: any) => x.revenueMinor), d.days.map((x: any) => x.date.slice(5).replace('-', '/')), { marks: [d.days.length - 1], every: 2, fmt: (v: number) => K.money(v), aria: t('dash.days') })}</section>
<section class="card"><p class="card-title">${esc(t('dash.products'))}</p>${d.productsHaveItems && d.products.length ? rank(d.products) : `<p class="muted">${esc(t('dash.noItems'))}</p>`}</section>
<section class="card feed"><div class="card-head"><p class="card-title">${esc(t('dash.feed'))}</p><span class="live-dot"></span></div><ol>${d.feed.slice(0, 12).map((o: any) => `<li><time>${esc(hm(o.paidAt))}</time><span class="it">${esc(o.items.map((i: any) => i.name + ' ×' + i.qty).join('，') || o.externalOrderId)}</span>${o.member ? `<span class="tag">${esc(t('dash.member'))}</span>` : ''}${o.synthetic ? `<span class="tag sim">${esc(t('dash.simulated'))}</span>` : ''}<b>${esc(K.money(o.amountMinor))}</b></li>`).join('')}</ol></section>
<section class="card span2"><div class="card-head"><p class="card-title">${esc(t('dash.sources'))}</p>${quality(d)}</div>${d.sources.map((s: any) => `<div class="row"><div><p class="row-title">${esc(s.source)}${s.synthetic ? ` <span class="tag sim">${esc(t('dash.simulated'))}</span>` : ''}</p><p class="row-meta"><span>${esc(t('dash.sourceOrders', { n: s.orders }))}</span>${s.lastAt ? `<span>${esc(t('dash.lastOrder', { ago: K.ago(s.lastAt) }))}</span>` : ''}</p></div></div>`).join('')}<p class="muted"><a href="#page/team">${esc(t('dash.manageData'))}</a> · <a href="#page/dashboard/analysis">${esc(t('dash.allMetrics'))}</a></p></section>
</div>`;
  }

  O.pages.dashboard = async (token: number) => {
    O.title(t('nav.ws.dashboard'));
    const load = async () => {
      const [d, data] = await Promise.all([api(scoped('/api/dashboard')), K.can('brand:read') ? api(scoped('/api/pos/connections')).catch(() => null) : Promise.resolve(null)]);
      if (token !== O.epoch) return;
      d.simulatorAllowed = !!data?.simulator?.allowed;
      const view = document.getElementById('view');
      const next = O.dashTabs('live', d.simulatorAllowed) + `<div class="dash">${html(d)}</div>`;
      if (view && view.dataset.html !== next) { view.innerHTML = next; view.dataset.html = next; }
      O.timers.push(setTimeout(() => { if (token === O.epoch && !document.hidden) void load().catch(() => undefined); else if (token === O.epoch) O.timers.push(setTimeout(load, REFRESH_MS)); }, REFRESH_MS));
    };
    await load();
  };
}
