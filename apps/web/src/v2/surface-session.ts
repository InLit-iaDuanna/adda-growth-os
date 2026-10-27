import { langSwitch } from './document';
import { loginHtml } from './login';

/** Session, store switch and event delegation for the single-column cashier and review surfaces.
 * Surface modules register `K.o.render()`, `K.o.submit[...]`, `K.o.click[...]` before this runs. */
export function surfaceSession(K: any): void {
  const { $, esc, t, api, state } = K;
  const O = K.o;
  O.epoch = 0;
  O.view = (html: string) => { $('view').innerHTML = html; };
  O.title = (text: string) => { document.title = text + ' · ADDA'; };
  O.setCount = () => undefined;
  O.route = async () => {
    const token = ++O.epoch;
    $('view').innerHTML = `<p class="loading">${esc(t('shell.loading'))}</p>`;
    try { await O.render(token); }
    catch (e: any) { if (token !== O.epoch) return; if (e?.status === 401) { location.reload(); return; } $('view').innerHTML = `<p class="notice notice-err" role="alert">${esc(K.errorText(e))}</p><button class="btn btn-ghost" data-action="retry">${esc(t('shell.retry'))}</button>`; }
  };
  O.click.retry = () => O.route();
  K.onLang(() => { if (state.me && O.allowed()) void O.route(); });

  async function session() {
    state.me = await api('/api/me');
    $('signin').hidden = true; $('app').hidden = false;
    $('user-name').textContent = state.me.user.display_name;
    if (!O.allowed()) { $('view').innerHTML = `<p class="notice notice-err">${esc(t(O.deniedKey))}</p><a class="btn btn-ghost" href="/assistant">${esc(t('shell.openAssistant'))}</a>`; return; }
    const saved = K.storeGet('adda-store');
    state.storeId = state.me.store_ids.includes(saved) ? saved : state.me.store_ids[0];
    const store = state.me.stores.find((s: any) => s.id === state.storeId);
    state.currency = store?.currency; state.timezone = store?.timezone;
    const sel = $('store-switch') as HTMLSelectElement;
    sel.innerHTML = state.me.stores.map((s: any) => `<option value="${esc(s.id)}" ${s.id === state.storeId ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
    await O.route();
  }

  document.addEventListener('submit', event => {
    const form = event.target as HTMLFormElement;
    event.preventDefault();
    if (form.id === 'signin-form') {
      void K.run(async () => {
        const { f, val } = K.form(form);
        $('signin-error').textContent = '';
        const r = await api('/api/auth/login', 'POST', { email: val('email'), password: String(f.get('password') || '') });
        state.me = { csrf_token: r.csrf_token }; await session();
      }, (e: any) => { $('signin-error').textContent = K.errorText(e); });
      return;
    }
    const handler = O.submit[form.id] || O.submitPrefix.find(([key]: [string]) => form.dataset[key] !== undefined)?.[1];
    if (!handler) return;
    K.lock(form.querySelector('button:not([type=button])'));
    void K.run(() => handler(form), (e: any) => K.flash(form.closest('section, form') as HTMLElement, K.errorText(e)));
  });
  document.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
    const handler = button && O.click[button.dataset.action!];
    if (!handler) return;
    K.lock(button);
    void K.run(async () => { await handler(button); }, (e: any) => K.flash($('view'), K.errorText(e)));
  });
  document.addEventListener('input', event => { if ((event.target as HTMLElement).closest('#view form')) state.dirty = true; });
  window.addEventListener('beforeunload', e => { if (state.dirty) { e.preventDefault(); e.returnValue = ''; } });

  $('store-switch').addEventListener('change', () => {
    const sel = $('store-switch') as HTMLSelectElement;
    if (state.dirty && !confirm(t('shell.discardSwitch'))) { sel.value = state.storeId; return; }
    state.dirty = false; state.storeId = sel.value; K.storeSet('adda-store', state.storeId);
    const store = state.me.stores.find((s: any) => s.id === state.storeId); state.currency = store?.currency; state.timezone = store?.timezone;
    void O.route();
  });
  $('signout').addEventListener('click', () => {
    if (state.dirty && !confirm(t('shell.discardSignout'))) return;
    void K.run(async () => { await api('/api/auth/logout', 'POST', {}); state.dirty = false; location.reload(); });
  });
  $('demo-login').addEventListener('click', () => {
    const form = $('signin-form') as HTMLFormElement;
    (form.elements.namedItem('email') as HTMLInputElement).value = O.demoEmail;
    (form.elements.namedItem('password') as HTMLInputElement).value = 'demo-only-password';
    form.requestSubmit();
  });

  void (async () => {
    try { const h = await api('/api/healthz'); $('demo-login').hidden = !(h.demo_login ?? h.demo); $('mode-bar').hidden = !h.demo; $('onboarding').hidden = !(h.has_business_data === false && (h.missing_configuration || []).length); }
    catch { /* informational */ }
    try { await session(); } catch { state.me = null; $('signin').hidden = false; $('app').hidden = true; }
  })();
}

/** Shared markup for the single-column surfaces; `titleKey`/`subKey` are dictionary keys. */
export function surfaceBody(titleKey: string, subKey: string, mainClass: string): string {
  return loginHtml(titleKey, langSwitch())
    + `<div id="app" hidden><div id="mode-bar" class="mode-bar" data-i18n="shell.demoBar" hidden></div><header class="surface-top"><a class="brand" href="/assistant">ADDA</a><div class="r">${langSwitch()}<select id="store-switch" data-i18n-aria="shell.store"></select><span id="user-name"></span><button id="signout" class="btn-text btn-sm" type="button" data-i18n="shell.signout"></button></div></header>`
    + `<div class="${mainClass}"><h1 class="page-title" data-i18n="${titleKey}"></h1><p class="page-sub" data-i18n="${subKey}"></p><main id="view" tabindex="-1"><p class="loading" data-i18n="shell.loading"></p></main></div></div>`;
}
