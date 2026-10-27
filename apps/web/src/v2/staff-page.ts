import { clientKit } from './client-kit';
import { clientScript, mergeDicts, renderV2, type RenderedPage } from './document';
import { commonDict } from './i18n/common';
import { surfaceDict } from './i18n/surfaces';
import { loginCss } from './login';
import { staffCss } from './surface-styles';
import { surfaceBody, surfaceSession } from './surface-session';

export const staffI18n = mergeDicts(commonDict, surfaceDict);

/** Cashier H5 — the store's till, on a phone (one column) or a counter terminal (wide: menu left, customer QR
 * orders and the current order right). Tap products, settle: every checkout is an authoritative order (priced by the
 * server from approved prices) that flows straight into the dashboard and the Agent. Same-day refunds. Coupons and
 * event check-ins stay below; they never create revenue on their own. */
export function renderStaffPage(): RenderedPage {
  return renderV2({
    surface: 'staff', title: 'ADDA · Cashier', css: loginCss + staffCss, dict: staffI18n, defaultLang: 'zh-CN',
    body: surfaceBody('st.title', 'st.sub', 'desk'),
    script: clientScript(clientKit, staffApp, surfaceSession)
  });
}

export function staffApp(K: any): void {
  const { esc, t, api, scoped, can, toast, state } = K;
  const O = K.o = { pages: {}, submit: {}, click: {}, submitPrefix: [] as any[] } as any;
  O.deniedKey = 'st.denied';
  O.demoEmail = 'cashier@demo.adda.local';
  const fld = (label: string, control: string) => `<label class="fld"><span>${esc(label)}</span>${control}</label>`;

  const HEARTBEAT_MS = 60_000, QUEUE_MS = 5_000;
  let cart: Record<string, number> = {};
  let reg: any = null;

  function cartHtml() {
    const lines = Object.entries(cart).filter(([, q]) => q > 0).map(([id, q]) => ({ m: reg.menu.find((x: any) => x.id === id), q })).filter(l => l.m);
    const total = lines.reduce((s, l) => s + l.m.priceMinor * l.q, 0);
    return `<div class="cart" id="cart">${lines.length ? `<ul>${lines.map(l => `<li><span>${esc(l.m.name)}</span><span class="qty"><button type="button" data-action="cart-dec" data-id="${esc(l.m.id)}" aria-label="−">−</button><b>${l.q}</b><button type="button" data-action="cart-inc" data-id="${esc(l.m.id)}" aria-label="+">+</button></span><b>${esc(K.money(l.m.priceMinor * l.q))}</b></li>`).join('')}</ul>` : `<p class="muted">${esc(t('till.cartEmpty'))}</p>`}
<div class="pay"><label class="fld"><span>${esc(t('till.member'))}</span>${reg.members ? `<select name="member_id" id="till-member"><option value="">${esc(t('till.noMember'))}</option>${reg.members.map((m: any) => `<option value="${esc(m.id)}">${esc(m.label)}</option>`).join('')}</select>` : `<input id="till-member-code" maxlength="120" autocomplete="off" placeholder="${esc(t('till.memberCode'))}">`}</label>
<button class="btn btn-primary pay-btn" type="button" data-action="till-pay" ${lines.length ? '' : 'disabled'}><span>${esc(t('till.pay'))}</span><b>${esc(K.money(total))}</b></button></div></div>`;
  }

  /** Customer QR orders: pay at the counter (settle), then made → ready → collected. */
  function queueHtml() {
    if (!reg.ordering && !reg.queue?.length) return '';
    const next: Record<string, [string, string]> = { pending: ['queue-settle', 'till.q.settle'], paid: ['queue-ready', 'till.q.ready'], ready: ['queue-done', 'till.q.done'] };
    const rows = (reg.queue || []).map((o: any) => `<li class="q is-${esc(o.status)}"><div class="q-h"><b class="q-code">${esc(o.code)}</b><span class="pill ${o.status === 'pending' ? 'pill-run' : o.status === 'ready' ? 'pill-ok' : 'pill-idle'}">${esc(t('till.q.st.' + o.status))}</span><span class="q-t">${esc(K.when(o.createdAt, { hour: '2-digit', minute: '2-digit' }))}</span></div>
<p class="q-items">${esc(o.items.map((i: any) => i.name + ' ×' + i.qty).join('，'))}</p>${o.pickupName || o.note || o.memberCode ? `<p class="q-meta">${[o.pickupName, o.memberCode && t('till.q.member', { code: o.memberCode }), o.note].filter(Boolean).map((x: string) => esc(x)).join(' · ')}</p>` : ''}
<div class="q-a"><b>${esc(K.money(o.totalMinor))}</b>${o.status === 'pending' ? `<button class="btn btn-text btn-sm" type="button" data-action="queue-cancel" data-id="${esc(o.id)}">${esc(t('till.q.cancel'))}</button>` : ''}<button class="btn ${o.status === 'pending' ? 'btn-primary' : 'btn-ghost'} btn-sm" type="button" data-action="${next[o.status][0]}" data-id="${esc(o.id)}">${esc(t(next[o.status][1]))}</button></div></li>`).join('');
    return `<section class="queue" id="queue"><p class="side-h">${esc(t('till.q.title'))}<span>${(reg.queue || []).filter((o: any) => o.status === 'pending').length || ''}</span></p>${rows ? `<ol>${rows}</ol>` : `<p class="muted q-empty">${esc(t('till.q.empty'))}</p>`}</section>`;
  }

  function tillHtml() {
    const today = reg.today;
    const stats = `<div class="till-top"><div><small>${esc(t('till.todayOrders'))}</small><b>${today.orders ?? 0}</b></div><div><small>${esc(t('till.todayRevenue'))}</small><b>${esc(today.revenueMinor === null ? '—' : K.money(today.revenueMinor))}</b></div></div>`;
    const menu = reg.menu.length ? `<section class="menu-grid" aria-label="${esc(t('till.menu'))}">${reg.menu.map((m: any) => `<button type="button" class="item" data-action="cart-inc" data-id="${esc(m.id)}"><span>${esc(m.name)}</span><b>${esc(K.money(m.priceMinor))}</b>${cart[m.id] ? `<i>${cart[m.id]}</i>` : ''}</button>`).join('')}</section>` : `<p class="notice">${esc(t('till.noMenu'))}</p>`;
    const recent = `<section class="card recent"><p class="card-title">${esc(t('till.recent'))}</p>${reg.recent.length ? reg.recent.map((o: any) => `<div class="row"><div><p class="row-title">${esc(o.items.map((i: any) => i.name + ' ×' + i.qty).join('，'))}</p><p class="row-meta"><span class="mono">${esc(o.externalOrderId)}</span><span>${esc(K.when(o.paidAt, { hour: '2-digit', minute: '2-digit' }))}</span></p></div><b>${esc(K.money(o.amountMinor))}</b>${o.refunded ? `<span class="pill pill-idle">${esc(t('till.refunded'))}</span>` : `<button class="btn btn-text btn-sm" type="button" data-action="till-refund" data-id="${esc(o.id)}">${esc(t('till.refund'))}</button>`}</div>`).join('') : `<p class="empty">${esc(t('till.noRecent'))}</p>`}</section>`;
    // Phone: one column. Counter terminal (wide screen): menu on the left, queue + current order on the right.
    return `<div class="pos"><div class="pos-main">${stats}${menu}${recent}</div><aside class="pos-side">${queueHtml()}<section class="current"><p class="side-h">${esc(t('till.current'))}</p>${reg.menu.length ? cartHtml() : ''}<div id="till-result"></div></section></aside></div>`;
  }

  O.render = async (token: number) => {
    O.title(t('st.title'));
    const [register, events] = await Promise.all([api(scoped('/api/pos/register')), api(scoped('/api/events')).catch(() => ({ items: [] }))]);
    if (token !== O.epoch) return;
    reg = register; state.currency = reg.currency || state.currency;
    const open = events.items.filter((e: any) => e.status === 'open');
    O.view(`<div id="till">${tillHtml()}</div>
<details class="card"><summary class="card-title">${esc(t('till.more'))}</summary>
<p class="card-title">${esc(t('st.verify'))}</p><form id="coupon-reserve">${fld(t('st.couponToken'), `<input name="coupon_token" required maxlength="200" autocomplete="off" placeholder="${esc(t('st.couponPh'))}">`)}${fld(t('st.posRef'), `<input name="pos_order_ref" maxlength="120" value="${esc(O.lastOrder || '')}">`)}<button class="btn btn-primary">${esc(t('st.verifyBtn'))}</button></form><div id="reserve-result" class="result"></div>
<p class="card-title">${esc(t('st.match'))}</p><form id="coupon-match"><div class="fld-row">${fld(t('st.couponId'), `<input name="coupon_id" id="match-coupon" required maxlength="120" value="${esc(O.lastCoupon || '')}">`)}${fld(t('st.posOrder'), `<input name="pos_order_ref" id="match-order" required maxlength="120" value="${esc(O.lastOrder || '')}">`)}</div><input type="hidden" name="order_source" value="pos_register"><button class="btn btn-ghost">${esc(t('st.matchBtn'))}</button></form>
${open.length ? `<p class="card-title">${esc(t('st.checkin'))}</p><form id="checkin">${fld(t('st.event'), `<select name="event_id">${open.map((e: any) => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('')}</select>`)}${fld(t('st.registration'), '<input name="registration_id" required maxlength="120">')}<button class="btn btn-ghost">${esc(t('st.checkinBtn'))}</button></form>` : ''}</details>`);
    // While the till is open it vouches that every sale is in, so today's figures count as complete.
    clearInterval(O.beat); O.beat = setInterval(() => { if (!document.hidden) void api('/api/pos/register/heartbeat', 'POST', { store_id: state.storeId }).catch(() => undefined); }, HEARTBEAT_MS);
    void api('/api/pos/register/heartbeat', 'POST', { store_id: state.storeId }).catch(() => undefined);
    // Customer QR orders arrive on their own; refresh the queue without touching the order being rung up.
    clearInterval(O.queueBeat); O.queueBeat = setInterval(() => {
      if (document.hidden || !reg?.ordering) return;
      void api(scoped('/api/pos/register')).then((r: any) => { const before = JSON.stringify(reg.queue); reg = r; if (JSON.stringify(r.queue) !== before) { const q = document.getElementById('queue'); if (q) q.outerHTML = queueHtml(); } }).catch(() => undefined);
    }, QUEUE_MS);
  };
  const queueStep = (step: string) => async (b: HTMLElement) => {
    const r = await api('/api/pos/queue/' + encodeURIComponent(b.dataset.id!) + '/' + step, 'POST', { store_id: state.storeId });
    reg = r.register; redraw();
    if (step === 'settle') toast(t('till.q.settled'));
  };
  O.click['queue-settle'] = queueStep('settle');
  O.click['queue-ready'] = queueStep('ready');
  O.click['queue-done'] = queueStep('done');
  O.click['queue-cancel'] = async (b: HTMLElement) => { if (confirm(t('till.q.cancelConfirm'))) await queueStep('cancel')(b); };
  const redraw = () => { const box = document.getElementById('till'); if (box && reg) box.innerHTML = tillHtml(); };
  O.click['cart-inc'] = (b: HTMLElement) => { cart[b.dataset.id!] = Math.min(99, (cart[b.dataset.id!] || 0) + 1); redraw(); };
  O.click['cart-dec'] = (b: HTMLElement) => { cart[b.dataset.id!] = Math.max(0, (cart[b.dataset.id!] || 0) - 1); redraw(); };
  O.click['till-pay'] = async () => {
    const items = Object.entries(cart).filter(([, q]) => q > 0).map(([product_id, qty]) => ({ product_id, qty }));
    const member = (document.getElementById('till-member') as HTMLSelectElement | null)?.value || undefined;
    const memberCode = (document.getElementById('till-member-code') as HTMLInputElement | null)?.value.trim() || undefined;
    O.payKey = O.payKey || K.uuid(); // kept until success, so a retry after a network error is the same order
    const r = await api('/api/pos/checkout', 'POST', { store_id: state.storeId, items, member_id: member, member_code: memberCode, request_key: O.payKey });
    O.payKey = null; cart = {}; reg = r.register; O.lastOrder = r.order.externalOrderId; redraw();
    const box = document.getElementById('till-result');
    if (box) box.innerHTML = `<p class="notice notice-ok" role="status">${esc(t('till.paid', { order: r.order.externalOrderId, amount: K.money(r.order.amountMinor) }))}</p>`;
    const ref = document.getElementById('match-order') as HTMLInputElement | null; if (ref) ref.value = r.order.externalOrderId;
  };
  O.click['till-refund'] = async (b: HTMLElement) => {
    if (!confirm(t('till.refundConfirm'))) return;
    const r = await api('/api/pos/register/refund', 'POST', { store_id: state.storeId, order_id: b.dataset.id });
    reg = r.register; redraw(); toast(t('till.refundDone'));
  };
  O.allowed = () => can('pos:checkout');

  O.submit['coupon-reserve'] = async (form: HTMLFormElement) => {
    const { val } = K.form(form), box = document.getElementById('reserve-result')!;
    try {
      const r = await api(scoped('/api/redemptions/reserve'), 'POST', { store_id: state.storeId, coupon_token: val('coupon_token'), ...(val('pos_order_ref') ? { pos_order_ref: val('pos_order_ref') } : {}) });
      O.lastCoupon = r.coupon.id; state.dirty = false; form.reset();
      (document.getElementById('match-coupon') as HTMLInputElement).value = r.coupon.id;
      box.innerHTML = `<p class="notice notice-ok">${esc(t('st.reserved', { status: K.has('status.' + r.coupon.status) ? t('status.' + r.coupon.status) : r.coupon.status }))}</p><p class="mono">${esc(r.coupon.id)}</p>`;
    } catch (e: any) { box.innerHTML = `<p class="notice notice-err" role="alert">${esc(K.errorText(e))}</p>`; }
  };
  O.submit['coupon-match'] = async (form: HTMLFormElement) => {
    const { val } = K.form(form);
    await api(scoped('/api/redemptions/' + encodeURIComponent(val('coupon_id')) + '/match-pos'), 'POST', { store_id: state.storeId, pos_order_ref: val('pos_order_ref'), order_source: val('order_source') });
    state.dirty = false; form.reset(); toast(t('st.matched'));
  };
  O.submit.checkin = async (form: HTMLFormElement) => {
    const { val } = K.form(form);
    const r = await api(scoped('/api/events/' + encodeURIComponent(val('event_id')) + '/checkins'), 'POST', { registration_id: val('registration_id'), method: 'staff_confirmed' });
    state.dirty = false; (form.elements.namedItem('registration_id') as HTMLInputElement).value = '';
    toast(t('st.checkedIn', { a: r.counts.checked_in, b: r.counts.registered }));
  };
}
