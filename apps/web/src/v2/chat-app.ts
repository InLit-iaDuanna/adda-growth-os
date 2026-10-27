/** Assistant shell: session, workspace navigation (conversation ⇄ pages), thread list, message stream with keyed
 * re-rendering, live polling of Agent turns and generations, composer, and in-thread tool cards that host the
 * workspace modules. Loaded last. Serialized with Function#toString — self-contained, no imports. */
export function chatApp(K: any): void {
  const { $, esc, t, api, scoped, can, toast, state } = K;
  const O = K.o;
  /** Pages the Agent or a chip can open as a card in the conversation. */
  const TOOLS: Record<string, { page: string; permission: string }> = {
    dashboard: { page: 'dashboard', permission: 'report:read' }, analysis: { page: 'metrics', permission: 'report:read' },
    tasks: { page: 'tasks', permission: 'campaign:read' }, members: { page: 'members', permission: 'outreach:read' },
    reviews: { page: 'reviews', permission: 'report:read' }, settings: { page: 'settings', permission: 'brand:read' },
    team: { page: 'team', permission: 'settings:manage' }
  };
  const PAGE_TOOL: Record<string, string> = { dashboard: 'dashboard', metrics: 'analysis', tasks: 'tasks', approvals: 'tasks', members: 'members', reviews: 'reviews', settings: 'settings', team: 'team' };
  /** The rail: the conversation first (the main way in), then the workspace pages. */
  const NAV: Array<{ id: string; permission: string }> = [
    { id: 'chat', permission: 'report:read' }, { id: 'dashboard', permission: 'report:read' }, { id: 'tasks', permission: 'campaign:read' },
    { id: 'members', permission: 'outreach:read' }, { id: 'reviews', permission: 'report:read' }, { id: 'settings', permission: 'brand:read' },
    { id: 'team', permission: 'settings:manage' }
  ];
  /** Hashes that stay on the page side when followed from a page (module links such as `#content/<id>`). */
  const PAGE_IDS = new Set(['dashboard', 'tasks', 'approvals', 'content', 'members', 'reviews', 'settings', 'team', 'metrics', 'task', 'sim']);
  const CHIPS: Array<{ id: string; intent?: string; prefill?: string; permission: string }> = [
    { id: 'brief', intent: 'brief', permission: 'report:read' },
    { id: 'copy', prefill: 'copy', permission: 'campaign:create' }, { id: 'plan', prefill: 'plan', permission: 'campaign:create' }, { id: 'analysis', prefill: 'analysis', permission: 'campaign:create' },
    ...['tasks', 'members', 'reviews'].map(id => ({ id, intent: 'tool:' + id, permission: TOOLS[id].permission }))
  ];
  O.epoch = 0; O.tasks = []; O.lastHash = ''; O.taskById = {}; O.mode = 'chat';
  const autoOpened = new Set<string>();
  const chat: Record<string, any> = { threadId: null, threads: [], messages: [], html: new Map<string, string>(), pollDelay: 1200, pollTimer: null, toolToken: 0 };

  /* ── hooks the reused workspace modules expect ── */
  O.view = (html: string) => { const v = document.getElementById('view'); if (v) v.innerHTML = html; };
  O.title = (text: string) => { const n = document.getElementById(O.mode === 'page' ? 'thread-title' : 'tool-title'); if (n) n.textContent = text; if (O.mode === 'page') document.title = text + ' · ADDA'; };
  O.setCount = (id: string, n: number) => { const el = document.querySelector<HTMLElement>(`[data-count="${id}"]`); if (el) { el.textContent = String(n); el.hidden = !n; } };
  O.reloadProfile = async () => {
    const storeId = state.storeId, profile = await api(scoped('/api/assistant/store'));
    if (storeId !== state.storeId) return;
    O.profile = profile; state.currency = profile.store.currency; state.timezone = profile.store.timezone;
  };
  O.route = async () => { if (O.mode === 'page') { await renderPage(); refreshCounts(); return; } await loadThread(); await renderTool(); refreshCounts(); };

  /* ── workspace navigation ── */
  function renderNav() {
    $('ws-nav').innerHTML = NAV.filter(n => can(n.permission)).map(n => `<a href="${n.id === 'chat' ? '#' : '#page/' + n.id}" data-nav="${n.id}" ${O.mode === 'chat' && n.id === 'chat' || O.mode === 'page' && O.page === n.id ? 'aria-current="page"' : ''}><span>${esc(t('nav.ws.' + n.id))}</span>${n.id === 'tasks' ? '<span class="n" data-count="approvals" hidden></span>' : ''}</a>`).join('');
  }
  function showChat() {
    if (O.mode === 'chat') return;
    O.mode = 'chat'; O.page = null; O.epoch += 1;
    O.timers.forEach((x: any) => clearTimeout(x)); O.timers = [];
    document.body.classList.remove('mode-page'); $('workspace').hidden = true; $('workspace').innerHTML = '';
    renderNav(); render(); document.title = 'ADDA';
  }
  /** A workspace page (`#page/<id>`, or a module's own link such as `#content/<id>` while on a page). */
  async function renderPage() {
    const [head, a, b] = location.hash.slice(1).split('/');
    const page = head === 'page' ? a : head, id = head === 'page' ? b : a;
    const nav = NAV.find(n => n.id === page);
    if (nav && !can(nav.permission)) { toast(t('err.forbidden'), true); location.hash = ''; return; }
    if (O.mode !== 'page') { closeTool(false); }
    O.mode = 'page'; O.page = page === 'task' || page === 'content' || page === 'approvals' ? 'tasks' : page === 'metrics' ? 'dashboard' : page;
    document.body.classList.add('mode-page'); document.body.classList.remove('rail-open');
    const host = $('workspace'); host.hidden = false;
    const token = ++O.epoch; O.lastHash = location.hash;
    O.timers.forEach((x: any) => clearTimeout(x)); O.timers = [];
    renderNav();
    host.innerHTML = `<div class="wsc"><div id="view" class="page-body" tabindex="-1"><p class="loading">${esc(t('shell.loading'))}</p></div></div>`;
    $('thread-title').textContent = t('nav.ws.' + (O.page || 'dashboard'));
    try {
      if (!O.profile || O.profile.store.id !== state.storeId) await O.reloadProfile();
      if (token !== O.epoch) return;
      if (page === 'task' && id) await O.pages.task(id, token);
      else if (page === 'content' && id) { O.backLink = O.backLink || '#page/tasks'; await O.pages.revision(id, token); }
      else if (page === 'dashboard' && id === 'analysis') await O.pages.metrics(token);
      else if (page === 'dashboard' && id === 'sim') await O.pages.sim(token);
      else { if (page === 'approvals' || page === 'content' || page === 'tasks') { O.backLink = '#page/tasks'; O.revisionTab = 0; } await O.pages[page === 'approvals' ? 'tasks' : page](token); }
      host.scrollTop = 0;
    } catch (e: any) {
      if (token !== O.epoch) return;
      if (e?.status === 401) { location.reload(); return; }
      O.view(`<p class="notice notice-err" role="alert">${esc(K.errorText(e))}</p>`);
    }
  }
  /** Hash routing: `#page/…` is a page; module links (`#approvals`, `#content/<id>`) stay where the reader is. */
  async function routeHash() {
    const head = location.hash.slice(1).split('/')[0];
    if (head === 'page' || (O.mode === 'page' && PAGE_IDS.has(head))) { await renderPage(); return; }
    showChat(); await renderTool();
  }

  /* ── thread list ── */
  async function loadThreads() {
    chat.threads = (await api(scoped('/api/assistant/threads'))).items;
    const today = new Date().toDateString();
    const row = (x: any) => `<a href="#" data-thread="${esc(x.id)}" ${x.id === chat.threadId ? 'aria-current="page"' : ''}><span class="dot is-${esc(x.state)}"></span><span class="ttl">${esc(x.title || t('chat.untitled'))}</span></a>`;
    const groups = [[t('chat.today'), chat.threads.filter((x: any) => new Date(x.updatedAt).toDateString() === today)], [t('chat.earlier'), chat.threads.filter((x: any) => new Date(x.updatedAt).toDateString() !== today)]] as Array<[string, any[]]>;
    $('threads').innerHTML = chat.threads.length ? groups.filter(([, list]) => list.length).map(([label, list]) => `<h6>${esc(label)}</h6>${list.map(row).join('')}`).join('') : `<p class="faint">${esc(t('chat.empty'))}</p>`;
  }

  /* ── message stream ── */
  /** The latest live message: the newest generation of the thread's draft, or the newest Agent turn. */
  function liveTaskMessageId() {
    const tasks = chat.messages.filter((m: any) => (m.kind === 'task' || m.kind === 'turn') && (m.task || m.turn));
    return tasks.length ? tasks[tasks.length - 1].id : null;
  }
  const busy = (m: any) => (m.task && ['queued', 'running'].includes(m.task.status)) || (m.turn && ['queued', 'running'].includes(m.turn.status));
  function render(scrollToEnd = false) {
    const box = $('msgs'), scroller = $('thread');
    const nearEnd = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120;
    if (O.mode === 'page') return;
    if (!chat.threadId) { box.innerHTML = O.welcomeHtml(); chat.html.clear(); $('thread-title').textContent = t('chat.new'); return; }
    const live = liveTaskMessageId();
    O.taskById = {};
    const seen = new Set<string>();
    let previous: Element | null = null;
    for (const m of chat.messages) {
      if (m.task) O.taskById[m.task.id] = m.task;
      const html = O.msgHtml(m, m.id === live);
      seen.add(m.id);
      let node = box.querySelector(`:scope > [data-id="${CSS.escape(m.id)}"]`);
      if (!node || chat.html.get(m.id) !== html) {
        const tmp = document.createElement('div'); tmp.innerHTML = html;
        const fresh = tmp.firstElementChild!;
        if (node) node.replaceWith(fresh); else if (previous) previous.after(fresh); else box.prepend(fresh);
        node = fresh; chat.html.set(m.id, html);
      }
      previous = node;
    }
    box.querySelectorAll(":scope > [data-id]").forEach((n: Element) => { if (!seen.has((n as HTMLElement).dataset.id!)) { chat.html.delete((n as HTMLElement).dataset.id!); n.remove(); } });
    box.querySelector(':scope > .welcome')?.remove();
    const thread = chat.threads.find((x: any) => x.id === chat.threadId);
    $('thread-title').textContent = thread?.title || t('chat.untitled');
    O.tickTimers();
    if (scrollToEnd || nearEnd) scroller.scrollTop = scroller.scrollHeight;
  }
  async function loadThread(scrollToEnd = false) {
    if (!chat.threadId) { chat.messages = []; render(); return; }
    const id = chat.threadId, r = await api('/api/assistant/threads/' + encodeURIComponent(id));
    if (id !== chat.threadId) return;
    chat.messages = r.messages; O.workerAlive = r.worker?.alive !== false;
    const i = chat.threads.findIndex((x: any) => x.id === id);
    if (i >= 0) chat.threads[i] = r.thread;
    if (!state.dirty) render(scrollToEnd);
    autoOpenTool();
    schedulePoll();
  }
  /** When the Agent decides to open a tool, open it once, right after it finishes deciding. */
  function autoOpenTool() {
    const last = chat.messages[chat.messages.length - 1];
    if (!last || last.kind !== 'turn' || last.turn?.status !== 'done' || !last.ref?.tool || autoOpened.has(last.id)) return;
    autoOpened.add(last.id);
    if (Date.now() - Date.parse(last.createdAt) < 5 * 60_000 && O.mode === 'chat' && TOOLS[last.ref.tool] && can(TOOLS[last.ref.tool].permission)) location.hash = 'tool/' + last.ref.tool;
  }
  /** Polls only while a generation is queued or running; backs off on errors, never while editing. */
  function schedulePoll() {
    clearTimeout(chat.pollTimer);
    const active = chat.messages.some(busy);
    if (!active) { chat.pollDelay = 1200; return; }
    chat.pollTimer = setTimeout(async () => {
      if (state.dirty) { schedulePoll(); return; }
      try { await loadThread(); chat.pollDelay = 1200; const still = chat.messages.some(busy); if (!still) { void loadThreads(); refreshCounts(); } }
      catch { chat.pollDelay = Math.min(chat.pollDelay * 2, 10000); schedulePoll(); }
    }, chat.pollDelay);
  }
  async function openThread(id: string | null) {
    if (state.dirty && !confirm(t('shell.discardLeave'))) return;
    state.dirty = false; chat.threadId = id; chat.messages = []; chat.html.clear(); $('msgs').innerHTML = '';
    K.storeSet('adda-thread:' + state.storeId, id || '');
    closeTool(); showChat(); document.body.classList.remove('rail-open');
    await loadThreads(); await loadThread(true);
    ($('chat-text') as HTMLTextAreaElement).focus({ preventScroll: true });
  }

  /* ── tool card (hash-driven so the reused modules' own links keep working) ── */
  function closeTool(clearHash = true) { $('tool').hidden = true; $('tool').innerHTML = ''; if (clearHash && location.hash) { history.replaceState(null, '', location.pathname); O.lastHash = ''; } }
  async function renderTool() {
    const hash = location.hash || '';
    const [page, id] = hash.slice(1).split('/');
    if (!page || page === 'today' || page === 'tasks' || page === 'page') { closeTool(); return; }
    const toolId = page === 'tool' ? id : PAGE_TOOL[page];
    const tool = toolId ? TOOLS[toolId] : null;
    // Pages that were retired (e.g. a CSV-import card in an old conversation) simply close.
    if (!tool && page !== 'task' && !(page === 'content' && id)) { closeTool(); return; }
    if (tool && !can(tool.permission)) { toast(t('err.forbidden'), true); closeTool(); return; }
    const token = ++O.epoch; O.lastHash = hash;
    O.timers.forEach((x: any) => clearTimeout(x)); O.timers = [];
    const name = page === 'task' ? t('chat.tool.task') : page === 'content' && id ? t('chat.tool.revision') : t('chat.tool.' + toolId);
    const card = $('tool');
    card.hidden = false;
    card.innerHTML = `<div class="tool-h"><h2 id="tool-title">${esc(name)}</h2><button class="btn-text" type="button" data-action="tool-close">${esc(t('chat.toolClose'))}</button></div><div id="view" class="tool-body" tabindex="-1"><p class="loading">${esc(t('shell.loading'))}</p></div>`;
    try {
      if (!O.profile || O.profile.store.id !== state.storeId) await O.reloadProfile();
      if (token !== O.epoch) return;
      if (page === 'task' && id) await O.pages.task(id, token);
      else if (page === 'content' && id) { O.backLink = O.backLink || '#tool/tasks'; await O.pages.revision(id, token); }
      else { if (tool!.page === 'tasks') { O.backLink = '#tool/tasks'; O.revisionTab = 0; } await O.pages[tool!.page](token); }
      card.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch (e: any) {
      if (token !== O.epoch) return;
      if (e?.status === 401) { location.reload(); return; }
      O.view(`<p class="notice notice-err" role="alert">${esc(K.errorText(e))}</p>`);
    }
  }
  function refreshCounts() { if (can('brand:approve')) api(scoped('/api/content')).then((r: any) => O.setCount('approvals', O.pendingOf(r.items).length)).catch(() => undefined); }

  /* ── composer ── */
  function outLanguages(): string[] {
    const saved = (K.storeGet('adda-out') || '').split(',').filter((l: string) => ['en', 'zh-CN', 'bn'].includes(l));
    return saved.length ? saved : state.lang === 'en' ? ['en'] : [state.lang, 'en'];
  }
  function renderComposer() {
    const langs = outLanguages();
    $('out').innerHTML = ['zh-CN', 'en', 'bn'].map(l => `<button type="button" data-out="${l}" aria-pressed="${langs.includes(l)}" title="${esc(t('loc.' + l))}">${esc(t('loc.short.' + l))}</button>`).join('');
    $('chips').innerHTML = CHIPS.filter(c => can(c.permission)).map(c => `<button type="button" data-chip="${c.id}">${esc(t(c.prefill || c.id === 'brief' ? 'chat.chip.' + c.id : 'chat.tool.' + c.id))}${c.id === 'tasks' ? '<span class="n" data-count="approvals" hidden></span>' : ''}</button>`).join('');
  }
  async function send(text: string, intent?: string) {
    const r = await api('/api/assistant/messages', 'POST', { store_id: state.storeId, thread_id: chat.threadId, text, intent, languages: outLanguages(), request_key: K.uuid() });
    const isNew = chat.threadId !== r.thread.id;
    chat.threadId = r.thread.id; chat.messages = r.messages; O.workerAlive = r.worker?.alive !== false;
    if (!chat.threads.some((x: any) => x.id === r.thread.id)) chat.threads.unshift(r.thread);
    K.storeSet('adda-thread:' + state.storeId, chat.threadId);
    if (isNew) { chat.html.clear(); $('msgs').innerHTML = ''; }
    render(true); schedulePoll(); void loadThreads();
    const tool = r.messages[r.messages.length - 1];
    if (tool?.kind === 'tool' && tool.ref?.tool) { location.hash = 'tool/' + tool.ref.tool; }
    else if (location.hash) closeTool();
  }

  /* ── session ── */
  const roleLabel = () => { if (state.me?.role) $('user-role').textContent = t('role.' + state.me.role) + (O.demo ? ' · ' + t('role.demo') : ''); };
  async function session() {
    state.me = await api('/api/me');
    if (state.me.role === 'CASHIER') { location.replace('/staff'); return; }
    if (state.me.role === 'LOCAL_REVIEWER') { location.replace('/review'); return; }
    const saved = K.storeGet('adda-store');
    state.storeId = state.me.store_ids.includes(saved) ? saved : state.me.store_ids[0];
    if (!state.storeId) { $('signin-error').textContent = t('shell.noStore'); return; }
    $('signin').hidden = true; $('app').hidden = false;
    $('user-name').textContent = state.me.user.display_name; roleLabel();
    const sel = $('store-switch') as HTMLSelectElement;
    sel.innerHTML = state.me.stores.map((s: any) => `<option value="${esc(s.id)}" ${s.id === state.storeId ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
    if (can('settings:manage')) O.settings = await api(scoped('/api/assistant/model')).catch(() => null);
    await O.reloadProfile().catch(() => undefined);
    renderComposer(); renderNav(); refreshCounts();
    const last = K.storeGet('adda-thread:' + state.storeId);
    await loadThreads();
    chat.threadId = chat.threads.some((x: any) => x.id === last) ? last : null;
    // Answers already given before this page load never re-open their tool.
    await loadThread(true);
    for (const m of chat.messages) autoOpened.add(m.id);
    if (location.hash) await routeHash();
  }
  async function signin() {
    const form = $('signin-form') as HTMLFormElement, { f, val } = K.form(form);
    $('signin-error').textContent = '';
    const r = await api('/api/auth/login', 'POST', { email: val('email'), password: String(f.get('password') || '') });
    state.me = { csrf_token: r.csrf_token };
    await session();
  }

  /* ── events ── */
  O.click['draft-tab'] = (b: HTMLElement) => {
    O.tabs[b.dataset.msg!] = b.dataset.loc;
    const msg = b.closest('.msg')!;
    msg.querySelectorAll<HTMLElement>('[data-action="draft-tab"]').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    msg.querySelectorAll<HTMLElement>('article.var').forEach(a => { a.hidden = a.dataset.loc !== b.dataset.loc; });
    chat.html.delete(msg.getAttribute('data-id')!);
  };
  O.click['tool-open'] = (b: HTMLElement) => { location.hash = 'tool/' + b.dataset.tool; };
  O.click['turn-retry'] = async (b: HTMLElement) => {
    const i = chat.messages.findIndex((m: any) => m.id === b.dataset.msg);
    const asked = chat.messages.slice(0, i).reverse().find((m: any) => m.role === 'user');
    if (asked) await send(asked.text);
  };
  O.click['tool-close'] = () => closeTool();
  O.click['chat-retry'] = async () => { await api('/api/work-tasks/' + O.current.id + '/generate', 'POST', { request_key: K.uuid(), version: O.current.version, instruction: '' }); await loadThread(true); };
  O.submitPrefix.push(['ctask', async (form: HTMLFormElement) => {
    await api('/api/control-tasks/' + encodeURIComponent(form.dataset.ctask!) + '/complete', 'POST', { evidence: K.form(form).val('evidence') });
    state.dirty = false; await O.route(); toast(t('rep.doneToast'));
  }]);

  document.addEventListener('submit', event => {
    const form = event.target as HTMLFormElement;
    event.preventDefault();
    if (form.id === 'signin-form') { void K.run(signin, (e: any) => { $('signin-error').textContent = K.errorText(e); }); return; }
    if (form.id === 'chat-form') {
      const box = $('chat-text') as HTMLTextAreaElement, text = box.value.trim();
      if (!text) return;
      K.lock(form.querySelector('button.send'));
      void K.run(async () => { await send(text); box.value = ''; box.style.height = ''; }, (e: any) => toast(K.errorText(e), true));
      return;
    }
    const scope = form.closest('[data-task]');
    if (scope) O.current = O.taskById[(scope as HTMLElement).dataset.task!];
    const handler = O.submit[form.id] || O.submitPrefix.find(([key]: [string]) => form.dataset[key] !== undefined)?.[1];
    if (!handler) return;
    K.lock(form.querySelector('button:not([type=button])'));
    void K.run(() => handler(form), (e: any) => K.flash(form.closest('section, form') as HTMLElement, K.errorText(e)));
  });
  document.addEventListener('click', event => {
    const target = event.target as HTMLElement;
    const thread = target.closest<HTMLElement>('[data-thread]');
    if (thread) { event.preventDefault(); void openThread(thread.dataset.thread!); return; }
    const navChat = target.closest<HTMLElement>('[data-nav="chat"], a.brand');
    if (navChat) { event.preventDefault(); history.replaceState(null, '', location.pathname); O.lastHash = ''; closeTool(); showChat(); document.body.classList.remove('rail-open'); return; }
    const ask = target.closest<HTMLElement>('[data-ask]');
    if (ask) {
      // Questions from a page go to the Agent in a fresh conversation.
      history.replaceState(null, '', location.pathname); O.lastHash = '';
      void openThread(null).then(() => K.run(() => send(ask.dataset.ask!)));
      return;
    }
    const out = target.closest<HTMLElement>('[data-out]');
    if (out) {
      const next = new Set(outLanguages()); if (next.has(out.dataset.out!)) { if (next.size > 1) next.delete(out.dataset.out!); } else next.add(out.dataset.out!);
      K.storeSet('adda-out', [...next].join(',')); renderComposer(); refreshCounts(); return;
    }
    const chip = target.closest<HTMLElement>('[data-chip]');
    if (chip) {
      const spec = CHIPS.find(c => c.id === chip.dataset.chip)!;
      if (spec.prefill) { const box = $('chat-text') as HTMLTextAreaElement; box.value = t('chat.prefill.' + spec.prefill); box.focus(); box.setSelectionRange(box.value.length, box.value.length); return; }
      void K.run(() => send(chip.textContent!.replace(/\d+$/, '').trim(), spec.intent));
      return;
    }
    const kind = target.closest<HTMLElement>('[data-kind]');
    if (kind) { O.click.kind?.(kind); return; }
    const button = target.closest<HTMLElement>('[data-action]');
    const handler = button && O.click[button.dataset.action!];
    if (!handler) return;
    const scope = button!.closest('[data-task]');
    if (scope) O.current = O.taskById[(scope as HTMLElement).dataset.task!];
    if (button!.dataset.action === 'draft-tab' || button!.dataset.action === 'tool-open' || button!.dataset.action === 'tool-close') { handler(button); return; }
    K.lock(button);
    void K.run(async () => { await handler(button); }, (e: any) => K.flash((button!.closest('.msg, #view') as HTMLElement) || $('msgs'), K.errorText(e)));
  });
  document.addEventListener('change', event => {
    const input = event.target as HTMLInputElement;
    if (input.dataset.fill && input.files?.[0]) { void input.files[0].text().then(text => { ($(input.dataset.fill!) as HTMLTextAreaElement).value = text; state.dirty = true; }).catch(() => K.toast(t('err.generic'), true)); return; }
    if (input.dataset.partner) void O.change.partner(input);
    if (input.dataset.roleOf) void O.change.teamRole(input);
  });
  document.addEventListener('input', event => {
    const el = event.target as HTMLElement;
    if (el.id === 'chat-text') { const box = el as HTMLTextAreaElement; box.style.height = ''; box.style.height = Math.min(box.scrollHeight, 200) + 'px'; return; }
    if (el.closest('#view form, .msg form')) state.dirty = true;
  });
  $('chat-text').addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ($('chat-form') as HTMLFormElement).requestSubmit(); }
  });
  $('new-chat').addEventListener('click', () => { void openThread(null); });
  $('rail-toggle').addEventListener('click', () => document.body.classList.toggle('rail-open'));
  $('store-switch').addEventListener('change', () => {
    const sel = $('store-switch') as HTMLSelectElement;
    if (state.dirty && !confirm(t('shell.discardSwitch'))) { sel.value = state.storeId; return; }
    state.dirty = false; state.storeId = sel.value; K.storeSet('adda-store', state.storeId); O.profile = null;
    closeTool(); showChat(); void K.run(async () => { await O.reloadProfile(); refreshCounts(); await loadThreads(); chat.threadId = null; await loadThread(); });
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
    if (state.dirty && !confirm(t('shell.discardLeave'))) { history.replaceState(null, '', O.lastHash || location.pathname); return; }
    state.dirty = false; void routeHash();
  });
  K.onLang(() => { roleLabel(); if (!state.me) return; chat.html.clear(); $('msgs').innerHTML = ''; renderComposer(); renderNav(); refreshCounts(); void loadThreads(); render(); if (location.hash) void routeHash(); });
  setInterval(() => O.tickTimers(), 1000);

  void (async () => {
    try {
      const health = await api('/api/healthz');
      O.demo = health.demo;
      $('demo-login').hidden = !(health.demo_login ?? health.demo);
      $('onboarding').hidden = !(health.has_business_data === false && (health.missing_configuration || []).length);
    } catch { /* healthz is informational; sign-in still works */ }
    try { await session(); } catch { state.me = null; $('signin').hidden = false; $('app').hidden = true; }
  })();
}
