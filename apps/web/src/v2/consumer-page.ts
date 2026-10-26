import { clientKit } from './client-kit';
import { clientScript, escapeHtml, langSwitch, mergeDicts, renderV2, type RenderedPage } from './document';
import { commonDict } from './i18n/common';
import { surfaceDict } from './i18n/surfaces';
import { consumerCss } from './surface-styles';

export interface ApprovedCopy { locale: string; title: string; caption: string; cta: string }
const consumerI18n = mergeDicts(commonDict, surfaceDict);

/** Customer H5 reached through a campaign source link. Registration needs the link token; marketing
 * consent is a separate opt-in; coupons are reserved, never counted as sales until POS import. */
export function renderConsumerV2(storeSlug: string, sourceLabel = '', sourceToken = '', approvedCopy: ApprovedCopy[] = []): RenderedPage {
  const e = escapeHtml;
  const copy = approvedCopy.map(v => `<article class="copy" lang="${e(v.locale)}" data-locale="${e(v.locale)}"><h3>${e(v.title)}</h3><p class="text">${e(v.caption)}</p><p class="text muted">${e(v.cta)}</p></article>`).join('');
  return renderV2({
    surface: 'consumer', title: 'ADDA · Milk Tea & Coffee', css: consumerCss, dict: consumerI18n, defaultLang: 'en',
    body: `<main class="cons" id="cons" data-slug="${e(storeSlug)}" data-token="${e(sourceToken)}">
<header class="hero"><div class="hero-top"><div class="hero-brand"><b>ADDA</b><small data-i18n="shell.tagline"></small></div>${langSwitch()}</div>
<h1>Good Drinks,<br><em>Better Adda</em> ♡</h1><p id="intro"></p>${sourceLabel ? `<span class="source">${e(sourceLabel)}</span>` : ''}<p class="endorse" data-i18n="cs.endorse"></p></header>
<div class="cons-b"><p id="mode" class="notice" data-i18n="cs.demo" hidden></p>${copy ? `<section>${copy}</section>` : ''}
<section id="offers-step" hidden><div id="offers"></div><div id="coupon" class="coupon" hidden><p class="label" data-i18n="cs.coupon"></p><b id="coupon-token"></b></div></section>
<form id="join" hidden><h2 class="sect" data-i18n="cs.join"></h2><label class="fld"><span data-i18n="cs.contact"></span><input id="contact" required maxlength="320" autocomplete="email"></label><label class="check"><input id="optin" type="checkbox"><span data-i18n="cs.consent"></span></label><label class="fld" id="channel-wrap" hidden><span data-i18n="cs.channel"></span><select id="channel"><option value="" data-i18n="cs.select"></option><option value="whatsapp">WhatsApp</option><option value="sms">SMS</option><option value="email">Email</option></select></label><button class="btn btn-green btn-block" data-i18n="cs.join"></button></form>
<form id="verify" hidden><h2 class="sect" data-i18n="cs.verify"></h2><p class="consent" id="verify-note"></p><label class="fld"><span data-i18n="cs.code"></span><input id="code" inputmode="numeric" required maxlength="20"></label><button class="btn btn-green" data-i18n="cs.verifyBtn"></button></form>
<p id="result" class="notice notice-ok" role="status"></p><p id="error" class="notice notice-err" role="alert"></p>
<footer class="foot" id="member-controls" hidden><p id="storage-note" data-i18n="cs.storage"></p><button type="button" class="btn-text" id="revoke" data-i18n="cs.revoke"></button> · <button type="button" class="btn-text" id="forget" data-i18n="cs.forget"></button></footer></div></main>`,
    script: clientScript(clientKit, consumerApp)
  });
}

export function consumerApp(K: any): void {
  const { $, esc, t, state } = K;
  const root = $('cons'), slug = root.dataset.slug!, token = root.dataset.token || '';
  const key = 'adda-member:' + slug + ':' + token;
  let memberId = '', memberToken = '', status = '', error = '', verified = false, demo = false, offers: any[] = [], coupon = '';
  const issued: Record<string, string> = {};

  function remember() { try { sessionStorage.setItem(key, JSON.stringify({ memberId, memberToken, issued })); } catch { $('storage-note').textContent = t('cs.noStorage'); } }
  async function send(path: string, body: unknown) {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(K.has('err.' + b.error_code) ? t('err.' + b.error_code) : b.message || b.error_code || t('cs.error'));
    return b;
  }
  function render() {
    $('intro').textContent = t(token ? 'cs.intro' : 'cs.missing');
    const articles = Array.from(document.querySelectorAll<HTMLElement>('[data-locale]'));
    const hasLang = articles.some(a => a.dataset.locale === state.lang);
    articles.forEach(a => { a.hidden = hasLang ? a.dataset.locale !== state.lang : a.dataset.locale !== 'en' && articles.some(x => x.dataset.locale === 'en'); });
    $('join').hidden = !token || !!memberId;
    $('verify').hidden = !memberId || verified;
    $('verify-note').textContent = t(demo ? 'cs.test' : 'cs.blocked');
    $('offers-step').hidden = !token;
    $('offers').innerHTML = offers.length
      ? offers.map(o => `<div class="offer"><p class="label">${esc(t('cs.offers'))}</p><h2>${esc(o.name)}</h2>${o.terms ? `<p>${esc(o.terms)}</p>` : ''}<button class="btn btn-green" data-offer="${esc(o.id)}" ${issued[o.id] ? 'disabled' : ''}>${esc(t(memberId ? 'cs.issue' : 'cs.join'))}</button></div>`).join('')
      : `<p class="empty">${esc(t('cs.noOffers'))}</p>`;
    $('coupon').hidden = !coupon; $('coupon-token').textContent = coupon;
    const msg: Record<string, string> = { joined: 'cs.joined', verified: 'cs.verified', blocked: 'cs.blocked', revoked: 'cs.revoked' };
    $('result').textContent = status && msg[status] ? t(msg[status]) : '';
    $('error').textContent = error;
    $('member-controls').hidden = !memberId;
    $('mode').hidden = !demo;
  }
  K.onLang(render);
  async function loadOffers() {
    if (!token) return;
    try { const r = await fetch('/api/public/offers?source_token=' + encodeURIComponent(token)); const b = await r.json(); offers = r.ok ? b.items || [] : []; }
    catch { offers = []; }
    const first = Object.values(issued)[0]; if (first) coupon = first;
    render();
  }
  const fail = (e: unknown) => { error = e instanceof Error ? e.message : t('cs.error'); render(); };
  const ok = (next: string) => { status = next; error = ''; render(); };

  $('optin').addEventListener('change', () => { $('channel-wrap').hidden = !($('optin') as HTMLInputElement).checked; });
  $('join').addEventListener('submit', (ev: Event) => { ev.preventDefault(); const b = $('join').querySelector('button') as HTMLButtonElement; if (b.disabled) return; b.disabled = true; void (async () => {
    try {
      const optin = ($('optin') as HTMLInputElement).checked, channel = ($('channel') as HTMLSelectElement).value;
      if (optin && !channel) throw new Error(t('cs.channelRequired'));
      const lang = state.lang === 'bn' ? 'bn' : 'en';
      const r = await send('/api/members/register', { source_token: token, contact: ($('contact') as HTMLInputElement).value, marketing_opt_in: optin, channel: optin ? channel : null, language: lang, notice_version: 'adda-mate-v1' });
      memberId = r.member.id; memberToken = r.member_token; remember(); ok('joined'); await loadOffers();
    } catch (e) { fail(e); } finally { b.disabled = false; }
  })(); });
  $('verify').addEventListener('submit', (ev: Event) => { ev.preventDefault(); void (async () => {
    try { const r = await send('/api/members/verify', { member_id: memberId, member_token: memberToken, code: ($('code') as HTMLInputElement).value }); verified = Boolean(r.contact_verified); ok(verified ? 'verified' : 'blocked'); } catch (e) { fail(e); }
  })(); });
  $('offers').addEventListener('click', (ev: Event) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-offer]'); if (!b || b.disabled) return;
    if (!memberId) { $('join').scrollIntoView({ behavior: 'smooth' }); return; }
    b.disabled = true;
    void (async () => { try { const r = await send('/api/public/coupons/issue', { source_token: token, member_id: memberId, member_token: memberToken, offer_id: b.dataset.offer }); coupon = issued[b.dataset.offer!] = r.coupon.token; remember(); error = ''; render(); } catch (e) { b.disabled = false; fail(e); } })();
  });
  $('revoke').addEventListener('click', () => { void Promise.all(['email', 'sms', 'whatsapp'].map(channel => send('/api/consents/revoke', { member_id: memberId, member_token: memberToken, channel, notice_version: 'adda-mate-v1' }))).then(() => ok('revoked')).catch(fail); });
  $('forget').addEventListener('click', () => { try { sessionStorage.removeItem(key); } catch { /* nothing stored */ } location.reload(); });

  void (async () => {
    try { const h = await (await fetch('/api/healthz')).json(); demo = h.mode !== 'production'; } catch { demo = false; }
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (saved && typeof saved.memberId === 'string' && typeof saved.memberToken === 'string') {
        const s = await send('/api/public/member-state', { member_id: saved.memberId, member_token: saved.memberToken });
        memberId = saved.memberId; memberToken = saved.memberToken; verified = Boolean(s.contact_verified); status = verified ? 'verified' : 'joined';
        for (const [id, v] of Object.entries(saved.issued || {})) if (typeof v === 'string') issued[id] = v;
      }
    } catch { try { sessionStorage.removeItem(key); } catch { /* ignore */ } }
    await loadOffers(); render();
  })();
}
