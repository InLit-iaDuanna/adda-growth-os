/** Owner workspace — session, navigation, routing and event delegation. Loaded last. */
export function ownerRouter(K: any): void {
  const { $, esc, t, api, scoped, can, state } = K;
  const O = K.o;
  O.epoch = 0; O.tasks = []; O.lastHash = '';

  O.view = (html: string) => { $('view').innerHTML = html; };
  O.title = (text: string) => { $('page-title').textContent = text; document.title = text + ' · ADDA'; };
  O.setCount = (id: string, n: number) => { const el = document.querySelector<HTMLElement>(`[data-count="${id}"]`); if (el) { el.textContent = String(n); el.hidden = !n; } };
  O.reloadProfile = async () => {
    const storeId = state.storeId, profile = await api(scoped('/api/assistant/store'));
    if (storeId !== state.storeId) return; // a newer store switch won; never mix two stores' profiles
    O.profile = profile; state.currency = profile.store.currency; state.timezone = profile.store.timezone;
  };
  const roleLabel = () => { if (!state.me?.role) return; $('user-role').textContent = t('role.' + state.me.role) + (O.demo ? ' · ' + t('role.demo') : ''); };

  async function route() {
    O.timers.forEach((x: any) => clearTimeout(x)); O.timers = [];
    const token = ++O.epoch, hash = location.hash || '#today';
    O.lastHash = hash;
    const [page, id] = hash.slice(1).split('/');
    const navId = page === 'task' ? 'tasks' : page === 'content' && id ? (O.backLink === '#content' ? 'content' : 'approvals') : page;
    document.querySelectorAll<HTMLElement>('[data-nav]').forEach(a => { if (a.dataset.nav === navId) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (!state.me) return;
    $('view').innerHTML = `<p class="loading">${esc(t('shell.loading'))}</p>`;
    try {
      if (!O.profile || O.profile.store.id !== state.storeId) await O.reloadProfile();
      if (token !== O.epoch) return;
      if (['today', 'tasks', 'task'].includes(page)) O.tasks = (await api(scoped('/api/work-tasks'))).items;
      if (token !== O.epoch) return;
      if (page === 'task' && id) await O.pages.task(id, token);
      else if (page === 'content' && id) { O.backLink = O.backLink || '#approvals'; await O.pages.revision(id, token); }
      else {
        const allowed = document.querySelector<HTMLElement>(`[data-nav="${page}"]:not([hidden])`);
        const target = allowed && O.pages[page] ? page : 'today';
        if (target === 'approvals' || target === 'content') { O.backLink = '#' + target; O.revisionTab = 0; }
        await O.pages[target](token);
      }
      $('view').focus({ preventScroll: true });
    } catch (e: any) {
      if (token !== O.epoch) return;
      if (e?.status === 401) { location.reload(); return; }
      $('view').innerHTML = `<p class="notice notice-err" role="alert">${esc(K.errorText(e))}</p><button class="btn btn-ghost" data-action="retry">${esc(t('shell.retry'))}</button>`;
    }
  }
  O.route = route;
  O.click.retry = () => route();
  K.onLang(() => { roleLabel(); if (state.me) void route(); });

  async function session() {
    state.me = await api('/api/me');
    if (state.me.role === 'CASHIER') { location.replace('/staff'); return; }
    if (state.me.role === 'LOCAL_REVIEWER') { location.replace('/review'); return; }
    const saved = K.storeGet('adda-store');
    state.storeId = state.me.store_ids.includes(saved) ? saved : state.me.store_ids[0];
    if (!state.storeId) { $('signin-error').textContent = t('shell.noStore'); return; }
    $('signin').hidden = true; $('app').hidden = false;
    $('user-name').textContent = state.me.user.display_name;
    roleLabel();
    document.querySelectorAll<HTMLElement>('[data-permission]').forEach(a => { a.hidden = !can(a.dataset.permission); });
    $('new-task').hidden = !can('campaign:create');
    const sel = $('store-switch') as HTMLSelectElement;
    sel.innerHTML = state.me.stores.map((s: any) => `<option value="${esc(s.id)}" ${s.id === state.storeId ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
    if (can('settings:manage')) O.settings = await api(scoped('/api/assistant/model')).catch(() => null);
    if (can('brand:approve')) api(scoped('/api/content')).then((r: any) => O.setCount('approvals', O.pendingOf(r.items).length)).catch(() => undefined);
    await route();
  }

  /* ── event delegation ── */
  document.addEventListener('submit', event => {
    const form = event.target as HTMLFormElement;
    event.preventDefault();
    if (form.id === 'signin-form') { void K.run(signin, (e: any) => { $('signin-error').textContent = K.errorText(e); }); return; }
    const handler = O.submit[form.id] || O.submitPrefix.find(([key]: [string]) => form.dataset[key] !== undefined)?.[1];
    if (!handler) return;
    K.lock(form.querySelector('button:not([type=button])'));
    void K.run(() => handler(form), (e: any) => K.flash(form.closest('section, form') as HTMLElement, K.errorText(e)));
  });
  async function signin() {
    const form = $('signin-form') as HTMLFormElement, { f, val } = K.form(form);
    $('signin-error').textContent = '';
    const r = await api('/api/auth/login', 'POST', { email: val('email'), password: String(f.get('password') || '') });
    state.me = { csrf_token: r.csrf_token };
    await session();
  }
  document.addEventListener('click', event => {
    const target = event.target as HTMLElement;
    const kind = target.closest<HTMLElement>('[data-kind]');
    if (kind) { O.click.kind(kind); return; }
    const button = target.closest<HTMLElement>('[data-action]');
    const handler = button && O.click[button.dataset.action!];
    if (!handler) return;
    K.lock(button);
    void K.run(async () => { await handler(button); }, (e: any) => K.flash($('view'), K.errorText(e)));
  });
  document.addEventListener('change', event => {
    const input = event.target as HTMLInputElement;
    if (input.dataset.fill && input.files?.[0]) { void input.files[0].text().then(text => { ($(input.dataset.fill!) as HTMLTextAreaElement).value = text; state.dirty = true; }).catch(() => K.toast(t('err.generic'), true)); return; }
    if (input.dataset.partner) void O.change.partner(input);
  });
  document.addEventListener('input', event => { if ((event.target as HTMLElement).closest('#view form')) state.dirty = true; });

  $('store-switch').addEventListener('change', () => {
    const sel = $('store-switch') as HTMLSelectElement;
    if (state.dirty && !confirm(t('shell.discardSwitch'))) { sel.value = state.storeId; return; }
    state.dirty = false; state.storeId = sel.value; K.storeSet('adda-store', state.storeId); O.profile = null;
    history.replaceState(null, '', '#today'); void route();
  });
  $('signout').addEventListener('click', () => {
    if (state.dirty && !confirm(t('shell.discardSignout'))) return;
    void K.run(async () => { await api('/api/auth/logout', 'POST', {}); state.dirty = false; location.replace(location.pathname); });
  });
  $('demo-login').addEventListener('click', () => {
    const form = $('signin-form') as HTMLFormElement;
    (form.elements.namedItem('email') as HTMLInputElement).value = 'owner@demo.adda.local';
    (form.elements.namedItem('password') as HTMLInputElement).value = 'demo-only-password';
    form.requestSubmit();
  });
  window.addEventListener('beforeunload', e => { if (state.dirty) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('hashchange', () => {
    if (location.hash === O.lastHash) return;
    if (state.dirty && !confirm(t('shell.discardLeave'))) { history.replaceState(null, '', O.lastHash); return; }
    state.dirty = false; void route();
  });

  void (async () => {
    try {
      const health = await api('/api/healthz');
      O.demo = health.demo;
      $('demo-login').hidden = !(health.demo_login ?? health.demo);
      $('mode-bar').hidden = !health.demo;
      $('onboarding').hidden = !(health.has_business_data === false && (health.missing_configuration || []).length);
    } catch { /* healthz is informational; sign-in still works */ }
    try { await session(); } catch { state.me = null; $('signin').hidden = false; $('app').hidden = true; }
  })();
}
