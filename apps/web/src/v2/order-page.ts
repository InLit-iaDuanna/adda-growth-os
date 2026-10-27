import { clientKit } from './client-kit';
import { clientScript, escapeHtml, langSwitch, mergeDicts, renderV2, type RenderedPage } from './document';
import { commonDict } from './i18n/common';
import { surfaceDict } from './i18n/surfaces';

const orderI18n = mergeDicts(commonDict, surfaceDict);

/** Customer QR ordering, phone first: one column of drinks with steppers, a sticky basket bar, a short checkout
 * sheet, then a pickup number that follows the order live (waiting to pay → being made → ready). */
const orderCss = `
.od{max-width:560px;margin:0 auto;min-height:100dvh;display:flex;flex-direction:column;background:var(--paper)}
.od-h{padding:18px 20px 14px;display:flex;align-items:center;gap:12px}
.od-h .mark{width:34px;height:34px;border-radius:10px;background:var(--green);position:relative;flex-shrink:0}
.od-h .mark::after{content:"";position:absolute;inset:11px;border-radius:50%;background:var(--yellow-b)}
.od-h div{flex:1;min-width:0}
.od-h b{display:block;font-family:var(--serif);font-size:20px;font-weight:600;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.od-h small{display:block;font-size:12px;color:var(--ink-3)}
.od-note{margin:0 20px 12px;font-size:12.5px;color:var(--ink-2);background:var(--white);border:1px solid var(--line);border-radius:12px;padding:10px 12px}
.od-demo{margin:0 20px 12px}
.od-list{list-style:none;padding:0 12px 120px;flex:1}
.od-item{display:flex;align-items:center;gap:14px;background:var(--white);border:1px solid var(--line);border-radius:16px;padding:14px 14px 14px 16px;margin-bottom:10px;box-shadow:var(--shadow-1)}
.od-item .nm{flex:1;min-width:0}
.od-item .nm b{display:block;font-size:15.5px;font-weight:600}
.od-item .nm small{font-size:13px;color:var(--ink-3)}
.step{display:flex;align-items:center;gap:6px}
.step button{width:34px;height:34px;border-radius:50%;border:1px solid var(--line-2);background:var(--white);font-size:18px;line-height:1;cursor:pointer;color:var(--ink)}
.step button.add{background:var(--ink);border-color:var(--ink);color:var(--white)}
.step span{min-width:20px;text-align:center;font-weight:700;font-variant-numeric:tabular-nums}
.od-bar{position:fixed;left:50%;transform:translateX(-50%);bottom:max(14px,env(safe-area-inset-bottom));width:min(536px,calc(100% - 24px));display:flex;align-items:center;gap:12px;background:var(--ink);color:var(--white);border-radius:18px;padding:10px 10px 10px 18px;box-shadow:var(--shadow-2)}
.od-bar .sum{flex:1}.od-bar .sum b{display:block;font-size:17px}.od-bar .sum small{font-size:12px;opacity:.7}
.od-bar .btn{background:var(--clay);color:var(--white);padding:12px 18px;border-radius:12px}
.sheet{position:fixed;inset:0;background:rgba(31,30,27,.35);display:flex;align-items:flex-end;justify-content:center;z-index:30}
.sheet form{width:min(560px,100%);background:var(--paper);border-radius:22px 22px 0 0;padding:20px 20px max(20px,env(safe-area-inset-bottom));animation:adda-up .2s ease-out}
.sheet h2{font-family:var(--serif);font-size:22px;font-weight:600;margin-bottom:6px}
.sheet .lines{font-size:13px;color:var(--ink-2);margin-bottom:14px}
.sheet .lines li{display:flex;justify-content:space-between;padding:4px 0;list-style:none}
.sheet .tot{display:flex;justify-content:space-between;font-weight:700;border-top:1px solid var(--line);padding-top:8px;margin-top:4px}
.sheet .acts{display:flex;gap:10px;margin-top:6px}.sheet .acts .btn{flex:1;padding:13px}
.ticket{margin:8px 16px 24px;background:var(--white);border:1px solid var(--line);border-radius:22px;box-shadow:var(--shadow-2);padding:24px 22px;text-align:center}
.ticket small{display:block;font-size:12px;color:var(--ink-3);letter-spacing:.4px}
.ticket .code{font-family:var(--serif);font-size:64px;font-weight:600;letter-spacing:1px;line-height:1.1;margin:4px 0 8px}
.ticket .msg{font-size:15px;font-weight:600;margin-bottom:16px}
.track{display:flex;justify-content:space-between;gap:6px;margin:0 0 18px;padding:0}
.track li{list-style:none;flex:1;font-size:11.5px;color:var(--ink-4);padding-top:10px;border-top:3px solid var(--line)}
.track li.on{color:var(--ink);border-top-color:var(--green-m);font-weight:600}
.ticket ul.lines{text-align:left;font-size:13.5px;color:var(--ink-2);border-top:1px solid var(--line);padding-top:12px}
.ticket ul.lines li{display:flex;justify-content:space-between;list-style:none;padding:3px 0}
.ticket .tot{display:flex;justify-content:space-between;font-weight:700;margin-top:6px}
.closed{margin:20px;text-align:center;background:var(--white);border:1px solid var(--line);border-radius:18px;padding:30px 20px}
.closed h2{font-family:var(--serif);font-size:24px;font-weight:600;margin-bottom:6px}
@keyframes adda-up{from{transform:translateY(30px);opacity:.4}to{transform:none;opacity:1}}
`;

export function renderOrderPage(storeSlug: string): RenderedPage {
  return renderV2({
    surface: 'consumer', title: 'ADDA · Order', css: orderCss, dict: orderI18n, defaultLang: 'zh-CN',
    body: `<main class="od" id="od" data-slug="${escapeHtml(storeSlug)}"><header class="od-h"><span class="mark" aria-hidden="true"></span><div><b id="od-store">ADDA</b><small data-i18n="od.sub"></small></div>${langSwitch()}</header><div id="od-view"><p class="loading" data-i18n="shell.loading"></p></div></main>`,
    script: clientScript(clientKit, orderApp)
  });
}

export function orderApp(K: any): void {
  const { $, esc, t, state } = K;
  const slug = $('od').dataset.slug!, key = 'adda-order:' + slug;
  const POLL_MS = 4000;
  let menu: any = null, cart: Record<string, number> = {}, placed: any = null, timer: any = null, sheet = false, error = '';
  /** Kept until the order is placed, so a retry after a network error does not order twice. */
  let requestKey = '';

  const saved = () => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
  const save = (v: any) => { try { if (v) localStorage.setItem(key, JSON.stringify(v)); else localStorage.removeItem(key); } catch { /* private mode: the ticket stays on screen */ } };
  async function call(path: string, body?: unknown) {
    const r = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(K.has('err.' + b.error_code) ? t('err.' + b.error_code) : t('err.generic'));
    return b;
  }
  const lines = () => Object.entries(cart).filter(([, q]) => q > 0).map(([id, q]) => ({ m: menu.menu.find((x: any) => x.id === id), q })).filter(l => l.m);
  const total = () => lines().reduce((s, l) => s + l.m.priceMinor * l.q, 0);

  function menuHtml() {
    if (!menu.open) return `<section class="closed"><h2>${esc(t('od.closed'))}</h2><p class="muted">${esc(t('od.closedSub'))}</p></section>`;
    if (!menu.menu.length) return `<section class="closed"><h2>${esc(t('od.empty'))}</h2></section>`;
    const items = menu.menu.map((m: any) => `<li class="od-item"><div class="nm"><b>${esc(m.name)}</b><small>${esc(K.money(m.priceMinor))}</small></div><div class="step">${cart[m.id] ? `<button type="button" data-dec="${esc(m.id)}" aria-label="−">−</button><span>${cart[m.id]}</span>` : ''}<button type="button" class="add" data-inc="${esc(m.id)}" aria-label="+">+</button></div></li>`).join('');
    const n = lines().reduce((s, l) => s + l.q, 0);
    const bar = n ? `<div class="od-bar"><div class="sum"><b>${esc(K.money(total()))}</b><small>${esc(t('od.count', { n }))}</small></div><button type="button" class="btn" data-checkout>${esc(t('od.checkout'))}</button></div>` : '';
    const form = sheet ? `<div class="sheet" data-sheet><form id="od-form"><h2>${esc(t('od.confirm'))}</h2><ul class="lines">${lines().map(l => `<li><span>${esc(l.m.name)} ×${l.q}</span><span>${esc(K.money(l.m.priceMinor * l.q))}</span></li>`).join('')}<li class="tot"><span>${esc(t('od.total'))}</span><span>${esc(K.money(total()))}</span></li></ul>
<label class="fld"><span>${esc(t('od.name'))}</span><input name="pickup_name" maxlength="30" autocomplete="nickname" placeholder="${esc(t('od.namePh'))}"></label>
<label class="fld"><span>${esc(t('od.member'))}</span><input name="member_code" maxlength="40" autocomplete="off" placeholder="${esc(t('od.memberPh'))}"></label>
<label class="fld"><span>${esc(t('od.note'))}</span><input name="note" maxlength="140" placeholder="${esc(t('od.notePh'))}"></label>
${error ? `<p class="notice notice-err" role="alert">${esc(error)}</p>` : ''}<p class="muted">${esc(t('od.payAtCounter'))}</p><div class="acts"><button type="button" class="btn btn-ghost" data-close>${esc(t('od.back'))}</button><button class="btn btn-primary">${esc(t('od.place'))}</button></div></form></div>` : '';
    return `${menu.note ? `<p class="od-note">${esc(menu.note)}</p>` : ''}${menu.store.demo ? `<p class="notice od-demo">${esc(t('od.demo'))}</p>` : ''}<ul class="od-list">${items}</ul>${bar}${form}`;
  }

  function ticketHtml() {
    const o = placed.order, s = o.status;
    const steps = ['pending', 'paid', 'ready'], at = steps.indexOf(s === 'done' ? 'ready' : s);
    const msg = t('od.st.' + s);
    return `<section class="ticket" aria-live="polite"><small>${esc(t('od.pickup'))}</small><p class="code">${esc(o.code)}</p><p class="msg">${esc(msg)}</p>
${['cancelled', 'expired'].includes(s) ? '' : `<ol class="track">${steps.map((x, i) => `<li class="${i <= at ? 'on' : ''}">${esc(t('od.track.' + x))}</li>`).join('')}</ol>`}
<ul class="lines">${o.items.map((i: any) => `<li><span>${esc(i.name)} ×${i.qty}</span><span>${esc(K.money(i.unitMinor * i.qty))}</span></li>`).join('')}<li class="tot"><span>${esc(t('od.total'))}</span><span>${esc(K.money(o.totalMinor))}</span></li></ul>
${o.pickupName ? `<p class="muted">${esc(t('od.name'))}：${esc(o.pickupName)}</p>` : ''}</section>
<p class="closed" ${['done', 'cancelled', 'expired'].includes(s) ? '' : 'hidden'}><button type="button" class="btn btn-primary" data-again>${esc(t('od.again'))}</button></p>`;
  }

  function render() {
    if (menu) { $('od-store').textContent = menu.store.name; state.currency = menu.store.currency; document.title = menu.store.name + ' · ' + t('od.sub'); }
    $('od-view').innerHTML = placed ? ticketHtml() : menu ? menuHtml() : `<p class="loading">${esc(t('shell.loading'))}</p>`;
  }
  async function follow() {
    clearTimeout(timer);
    if (!placed || ['done', 'cancelled', 'expired'].includes(placed.order.status)) return;
    timer = setTimeout(async () => {
      try { const r = await call(`/api/public/orders/${encodeURIComponent(placed.order.id)}?token=${encodeURIComponent(placed.token)}`); placed.order = r.order; save({ id: r.order.id, token: placed.token }); render(); }
      catch { /* keep the last known state and try again */ }
      void follow();
    }, POLL_MS);
  }

  document.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    const inc = el.closest<HTMLElement>('[data-inc]'), dec = el.closest<HTMLElement>('[data-dec]');
    if (inc) { cart[inc.dataset.inc!] = Math.min(20, (cart[inc.dataset.inc!] || 0) + 1); render(); return; }
    if (dec) { cart[dec.dataset.dec!] = Math.max(0, (cart[dec.dataset.dec!] || 0) - 1); render(); return; }
    if (el.closest('[data-checkout]')) { sheet = true; error = ''; render(); return; }
    if (el.closest('[data-close]') || el.matches('[data-sheet]')) { sheet = false; render(); return; }
    if (el.closest('[data-again]')) { placed = null; save(null); cart = {}; render(); }
  });
  document.addEventListener('submit', e => {
    e.preventDefault();
    const form = e.target as HTMLFormElement, f = new FormData(form);
    const btn = form.querySelector<HTMLButtonElement>('button:not([type=button])'); if (btn) btn.disabled = true;
    requestKey = requestKey || K.uuid();
    void call('/api/public/orders', { slug, items: lines().map(l => ({ product_id: l.m.id, qty: l.q })), pickup_name: String(f.get('pickup_name') || ''), member_code: String(f.get('member_code') || ''), note: String(f.get('note') || ''), request_key: requestKey })
      .then(r => { placed = { order: r.order, token: r.token }; save({ id: r.order.id, token: r.token }); sheet = false; cart = {}; requestKey = ''; render(); void follow(); })
      .catch(err => { error = err.message; render(); });
  });
  K.onLang(render);

  void (async () => {
    const last = saved();
    if (last?.id && last?.token) {
      try { const r = await call(`/api/public/orders/${encodeURIComponent(last.id)}?token=${encodeURIComponent(last.token)}`); if (!['done', 'cancelled', 'expired'].includes(r.order.status)) placed = { order: r.order, token: last.token }; else save(null); }
      catch { save(null); }
    }
    try { menu = await call('/api/public/menu?slug=' + encodeURIComponent(slug)); } catch { menu = { store: { name: 'ADDA', currency: 'BDT', demo: false }, open: false, menu: [] }; }
    render(); void follow();
  })();
}
