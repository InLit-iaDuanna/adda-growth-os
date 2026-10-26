import { clientKit } from './client-kit';
import { clientScript, mergeDicts, renderV2, type RenderedPage } from './document';
import { commonDict } from './i18n/common';
import { surfaceDict } from './i18n/surfaces';
import { loginCss } from './login';
import { staffCss } from './surface-styles';
import { surfaceBody, surfaceSession } from './surface-session';

export const staffI18n = mergeDicts(commonDict, surfaceDict);

/** Cashier desk: reserve a coupon, match it to an imported POS order, confirm event check-ins.
 * None of these create revenue; only the authoritative POS import does. */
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
  O.allowed = () => can('campaign:create') || state.me?.role === 'CASHIER';
  O.deniedKey = 'st.denied';
  O.demoEmail = 'cashier@demo.adda.local';
  const fld = (label: string, control: string) => `<label class="fld"><span>${esc(label)}</span>${control}</label>`;

  O.render = async (token: number) => {
    O.title(t('st.title'));
    const events = await api(scoped('/api/events')).catch(() => ({ items: [] }));
    if (token !== O.epoch) return;
    const open = events.items.filter((e: any) => e.status === 'open');
    O.view(`<section class="card"><p class="card-title">${esc(t('st.verify'))}</p><form id="coupon-reserve">${fld(t('st.couponToken'), `<input name="coupon_token" required maxlength="200" autocomplete="off" placeholder="${esc(t('st.couponPh'))}">`)}${fld(t('st.posRef'), '<input name="pos_order_ref" maxlength="120">')}<button class="btn btn-primary">${esc(t('st.verifyBtn'))}</button></form><div id="reserve-result" class="result"></div></section>
<section class="card"><p class="card-title">${esc(t('st.match'))}</p><form id="coupon-match"><div class="fld-row">${fld(t('st.couponId'), `<input name="coupon_id" id="match-coupon" required maxlength="120" value="${esc(O.lastCoupon || '')}">`)}${fld(t('st.posOrder'), '<input name="pos_order_ref" required maxlength="120">')}</div>${fld(t('st.orderSource'), '<input name="order_source" required maxlength="80" value="manual_csv">')}<button class="btn btn-ghost">${esc(t('st.matchBtn'))}</button></form></section>
<section class="card"><p class="card-title">${esc(t('st.checkin'))}</p>${open.length ? `<form id="checkin">${fld(t('st.event'), `<select name="event_id">${open.map((e: any) => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('')}</select>`)}${fld(t('st.registration'), '<input name="registration_id" required maxlength="120">')}<button class="btn btn-ghost">${esc(t('st.checkinBtn'))}</button></form><p class="muted">${esc(t('st.checkinNote'))}</p>` : `<p class="empty">${esc(t('st.noOpenEvents'))}</p>`}</section>`);
  };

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
