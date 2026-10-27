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
  /** Classic mode: every page in the rail, the Agent in the right panel. */
  const NAV: Array<{ id: string; permission: string; icon: string }> = [
    { id: 'dashboard', permission: 'report:read', icon: '◔' }, { id: 'tasks', permission: 'campaign:read', icon: '☑' },
    { id: 'members', permission: 'outreach:read', icon: '♙' }, { id: 'reviews', permission: 'report:read', icon: '❝' }, { id: 'settings', permission: 'brand:read', icon: '⚙' },
    { id: 'team', permission: 'settings:manage', icon: '⌂' }
  ];
  /** Agent mode: the conversation, and the dashboards beside it; everything else goes through the Agent. */
  const AGENT_NAV: Array<{ id: string; permission: string; icon: string }> = [{ id: 'chat', permission: 'report:read', icon: '✦' }, { id: 'dashboard', permission: 'report:read', icon: '◔' }];
  const classic = () => O.ws === 'classic';
  const nav = () => classic() ? NAV : AGENT_NAV;
  /** Hashes that stay on the page side when followed from a page (module links such as `#content/<id>`). */
  const PAGE_IDS = new Set(['dashboard', 'tasks', 'approvals', 'content', 'members', 'reviews', 'settings', 'team', 'metrics', 'task', 'sim']);
  const CHIPS: Array<{ id: string; intent?: string; prefill?: string; permission: string }> = [
    { id: 'brief', intent: 'brief', permission: 'report:read' },
    { id: 'copy', prefill: 'copy', permission: 'campaign:create' }, { id: 'plan', prefill: 'plan', permission: 'campaign:create' }, { id: 'analysis', prefill: 'analysis', permission: 'campaign:create' },
    ...['tasks', 'members', 'reviews'].map(id => ({ id, intent: 'tool:' + id, permission: TOOLS[id].permission }))
  ];
  O.epoch = 0; O.tasks = []; O.lastHash = ''; O.taskById = {}; O.mode = 'chat';
  O.ws = K.storeGet('adda-ws-mode') === 'classic' ? 'classic' : 'agent';
  const autoOpened = new Set<string>();
  const chat: Record<string, any> = { threadId: null, threads: [], messages: [], html: new Map<string, string>(), pollDelay: 700, pollTimer: null, toolToken: 0 };

  /* ── hooks the reused workspace modules expect ── */
  O.view = (html: string) => { const v = document.getElementById('view'); if (v) v.innerHTML = html; };
  O.title = (text: string) => { const n = document.getElementById(O.mode === 'page' ? 'thread-title' : 'tool-title'); if (n) n.textContent = text; if (O.mode === 'page') document.title = text + ' · ADDA'; };
  /** Where the conversation's title goes: the top bar in Agent mode, the panel header in Classic mode. */
  const threadTitleEl = () => $(classic() ? 'convo-title' : 'thread-title');
  O.setCount = (id: string, n: number) => { const el = document.querySelector<HTMLElement>(`[data-count="${id}"]`); if (el) { el.textContent = String(n); el.hidden = !n; } };
  O.reloadProfile = async () => {
    const storeId = state.storeId, profile = await api(scoped('/api/assistant/store'));
    if (storeId !== state.storeId) return;
    O.profile = profile; state.currency = profile.store.currency; state.timezone = profile.store.timezone;
  };
  O.route = async () => { if (O.mode === 'page') { await renderPage(); refreshCounts(); return; } await loadThread(); await renderTool(); refreshCounts(); };

  /* ── workspace navigation ── */
  function renderNav() {
    $('ws-nav').innerHTML = nav().filter(n => can(n.permission)).map(n => `<a href="${n.id === 'chat' ? '#' : '#page/' + n.id}" data-nav="${n.id}" ${O.mode === 'chat' && n.id === 'chat' || O.mode === 'page' && O.page === n.id ? 'aria-current="page"' : ''}><span class="ic" aria-hidden="true">${n.icon}</span><span>${esc(t('nav.ws.' + n.id))}</span>${n.id === 'tasks' ? '<span class="n" data-count="approvals" hidden></span>' : ''}</a>`).join('');
    document.querySelectorAll<HTMLElement>('#mode-switch [data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === O.ws)));
    $('thread-more').hidden = classic() || O.mode === 'page' || !chat.threadId;
  }
  function showChat() {
    if (classic()) { if (O.mode !== 'page') location.hash = 'page/dashboard'; return; }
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
    const item = NAV.find(n => n.id === page);
    if (item && !can(item.permission)) { toast(t('err.forbidden'), true); location.hash = ''; return; }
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
    // Classic mode always shows a page; tool links open the matching page instead of a card.
    if (classic()) { const tool = head === 'tool' ? location.hash.slice(1).split('/')[1] : ''; location.hash = 'page/' + toolPage(tool); return; }
    showChat(); await renderTool();
  }

  /** The page a tool corresponds to, as a `#page/…` path. */
  const toolPage = (tool: string) => tool === 'analysis' ? 'dashboard/analysis' : TOOLS[tool] ? TOOLS[tool].page : 'dashboard';
  function applyMode() {
    document.body.classList.toggle('ws-classic', classic());
    document.body.classList.toggle('side-closed', classic() && K.storeGet('adda-side') === 'closed');
    chat.html.clear(); $('msgs').innerHTML = '';
    if (classic()) { if (O.mode !== 'page') location.hash = 'page/dashboard'; else { renderNav(); render(); } }
    else if (O.mode === 'page' && O.page !== 'dashboard') { history.replaceState(null, '', location.pathname); O.lastHash = ''; showChat(); }
    else { renderNav(); render(); }
  }

  /* ── thread list ── */
  async function loadThreads() {
    chat.threads = (await api(scoped('/api/assistant/threads'))).items;
    const today = new Date().toDateString();
    const row = (x: any) => `<div class="th${x.id === chat.threadId ? ' is-current' : ''}" data-row="${esc(x.id)}"><a href="#" data-thread="${esc(x.id)}" ${x.id === chat.threadId ? 'aria-current="page"' : ''}><span class="dot is-${esc(x.state)}"></span><span class="ttl">${esc(x.title || t('chat.untitled'))}</span></a><button type="button" class="more" data-thread-menu="${esc(x.id)}" aria-haspopup="menu" aria-label="${esc(t('chat.threadMenu'))}">⋯</button></div>`;
    const groups = [[t('chat.today'), chat.threads.filter((x: any) => new Date(x.updatedAt).toDateString() === today)], [t('chat.earlier'), chat.threads.filter((x: any) => new Date(x.updatedAt).toDateString() !== today)]] as Array<[string, any[]]>;
    ($('convo-history') as HTMLSelectElement).innerHTML = `<option value="">${esc(t('chat.historyPick'))}</option>` + chat.threads.slice(0, 30).map((x: any) => `<option value="${esc(x.id)}" ${x.id === chat.threadId ? 'selected' : ''}>${esc(x.title || t('chat.untitled'))}</option>`).join('');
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
    if (O.mode === 'page' && !classic()) return;
    $('chips').hidden = !!chat.threadId;
    $('thread-more').hidden = classic() || O.mode === 'page' || !chat.threadId;
    if (!chat.threadId) { box.innerHTML = O.welcomeHtml(); chat.html.clear(); threadTitleEl().textContent = t('chat.new'); return; }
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
    threadTitleEl().textContent = thread?.title || t('chat.untitled');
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
    if (Date.now() - Date.parse(last.createdAt) >= 5 * 60_000 || !TOOLS[last.ref.tool] || !can(TOOLS[last.ref.tool].permission)) return;
    if (classic()) location.hash = 'page/' + toolPage(last.ref.tool);
    else if (O.mode === 'chat') location.hash = 'tool/' + last.ref.tool;
  }
  /** Polls only while a generation is queued or running; backs off on errors, never while editing. */
  function schedulePoll() {
    clearTimeout(chat.pollTimer);
    const active = chat.messages.some(busy);
    if (!active) { chat.pollDelay = 700; return; }
    chat.pollTimer = setTimeout(async () => {
      if (state.dirty) { schedulePoll(); return; }
      try { await loadThread(); chat.pollDelay = 700; const still = chat.messages.some(busy); if (!still) { void loadThreads(); refreshCounts(); } }
      catch { chat.pollDelay = Math.min(chat.pollDelay * 2, 10000); schedulePoll(); }
    }, chat.pollDelay);
  }
  async function openThread(id: string | null) {
    if (state.dirty && !confirm(t('shell.discardLeave'))) return;
    state.dirty = false; chat.threadId = id; chat.messages = []; chat.html.clear(); $('msgs').innerHTML = '';
    K.storeSet('adda-thread:' + state.storeId, id || '');
    closeTool(); if (!classic()) showChat(); document.body.classList.remove('rail-open');
    await loadThreads(); await loadThread(true); renderNav();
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
    $('out').dataset.label = t('chat.outShort');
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
    if (tool?.kind === 'tool' && tool.ref?.tool) { location.hash = classic() ? 'page/' + toolPage(tool.ref.tool) : 'tool/' + tool.ref.tool; }
    else if (location.hash && !classic()) closeTool();
    renderNav();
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
    $('user-avatar').textContent = (state.me.user.display_name || '?').trim().slice(0, 1).toUpperCase();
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
    applyMode();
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
  O.click['tool-open'] = (b: HTMLElement) => { location.hash = classic() ? 'page/' + toolPage(b.dataset.tool!) : 'tool/' + b.dataset.tool; };
  /** The owner's decision on what the Agent proposed; the card re-renders from the server's answer. */
  O.click['proposal-confirm'] = async (b: HTMLElement) => {
    try { await api('/api/assistant/proposals/' + encodeURIComponent(b.dataset.id!) + '/confirm', 'POST', { expected_hash: b.dataset.hash }); toast(t('op.doneToast')); }
    finally { await loadThread(); refreshCounts(); }
  };
  O.click['proposal-cancel'] = async (b: HTMLElement) => {
    try { await api('/api/assistant/proposals/' + encodeURIComponent(b.dataset.id!) + '/cancel', 'POST', {}); }
    finally { await loadThread(); }
  };

  /* ── conversation actions: rename and delete (the ⋯ menu) ── */
  function closeMenu() { document.getElementById('thread-menu-pop')?.remove(); document.querySelectorAll('[aria-expanded="true"]').forEach(n => n.setAttribute('aria-expanded', 'false')); }
  function openMenu(anchor: HTMLElement, id: string) {
    closeMenu();
    const menu = document.createElement('div');
    menu.id = 'thread-menu-pop'; menu.className = 'menu'; menu.setAttribute('role', 'menu');
    menu.innerHTML = `<button type="button" role="menuitem" data-menu="rename" data-id="${esc(id)}">${esc(t('chat.rename'))}</button><button type="button" role="menuitem" class="danger" data-menu="delete" data-id="${esc(id)}">${esc(t('chat.delete'))}</button>`;
    document.body.append(menu);
    const r = anchor.getBoundingClientRect();
    menu.style.top = Math.min(window.innerHeight - menu.offsetHeight - 8, r.bottom + 4) + 'px';
    menu.style.left = Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, r.right - menu.offsetWidth)) + 'px';
    anchor.setAttribute('aria-expanded', 'true');
    (menu.querySelector('button') as HTMLElement).focus();
  }
  function renameThread(id: string) {
    const thread = chat.threads.find((x: any) => x.id === id);
    const row = document.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`);
    const host = row && row.offsetParent ? row : null;
    const input = document.createElement('input');
    input.value = thread?.title || ''; input.maxLength = 60; input.setAttribute('aria-label', t('chat.rename'));
    const target = host || threadTitleEl();
    const original = target.innerHTML;
    target.innerHTML = ''; target.append(input); input.focus(); input.select();
    let done = false;
    const finish = async (save: boolean) => {
      if (done) return; done = true;
      const title = input.value.trim();
      if (save && title && title !== thread?.title) {
        try { await api('/api/assistant/threads/' + encodeURIComponent(id) + '/rename', 'POST', { title }); }
        catch (e: any) { toast(K.errorText(e), true); }
      }
      target.innerHTML = original; await loadThreads(); render();
    };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); void finish(true); } if (e.key === 'Escape') void finish(false); });
    input.addEventListener('blur', () => void finish(true));
  }
  async function deleteThread(id: string) {
    if (!confirm(t('chat.deleteConfirm'))) return;
    await api('/api/assistant/threads/' + encodeURIComponent(id) + '/delete', 'POST', {});
    toast(t('chat.deleted'));
    if (id === chat.threadId) await openThread(null); else await loadThreads();
  }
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
    const menuItem = target.closest<HTMLElement>('[data-menu]');
    if (menuItem) { closeMenu(); const id = menuItem.dataset.id!; if (menuItem.dataset.menu === 'rename') renameThread(id); else void K.run(() => deleteThread(id), (e: any) => toast(K.errorText(e), true)); return; }
    const more = target.closest<HTMLElement>('[data-thread-menu], #thread-more');
    if (more) { event.preventDefault(); if (more.getAttribute('aria-expanded') === 'true') closeMenu(); else openMenu(more, more.dataset.threadMenu || chat.threadId); return; }
    closeMenu();
    const mode = target.closest<HTMLElement>('[data-mode]');
    if (mode) {
      if (mode.dataset.mode === O.ws) return;
      if (state.dirty && !confirm(t('shell.discardLeave'))) return;
      state.dirty = false; O.ws = mode.dataset.mode === 'classic' ? 'classic' : 'agent'; K.storeSet('adda-ws-mode', O.ws); applyMode(); return;
    }
    if (target.closest('#side-close')) { K.storeSet('adda-side', 'closed'); document.body.classList.add('side-closed'); return; }
    if (target.closest('#side-open')) { K.storeSet('adda-side', 'open'); document.body.classList.remove('side-closed'); render(true); ($('chat-text') as HTMLTextAreaElement).focus(); return; }
    if (target.closest('#convo-new')) { void openThread(null); return; }
    const thread = target.closest<HTMLElement>('[data-thread]');
    if (thread) { event.preventDefault(); void openThread(thread.dataset.thread!); return; }
    const navChat = target.closest<HTMLElement>('[data-nav="chat"], a.brand');
    if (navChat) { event.preventDefault(); if (classic()) { location.hash = 'page/dashboard'; return; } history.replaceState(null, '', location.pathname); O.lastHash = ''; closeTool(); showChat(); document.body.classList.remove('rail-open'); return; }
    const ask = target.closest<HTMLElement>('[data-ask]');
    if (ask) {
      // Questions from a page go to the Agent in a fresh conversation (in Classic mode, in the side panel).
      if (classic()) { K.storeSet('adda-side', 'open'); document.body.classList.remove('side-closed'); }
      else { history.replaceState(null, '', location.pathname); O.lastHash = ''; }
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
    if (input.id === 'convo-history' && input.value) void openThread(input.value);
  });
  document.addEventListener('input', event => {
    const el = event.target as HTMLElement;
    if (el.id === 'chat-text') { const box = el as HTMLTextAreaElement; box.style.height = ''; box.style.height = Math.min(box.scrollHeight, 200) + 'px'; return; }
    if (el.closest('#view form, .msg form')) state.dirty = true;
  });
  $('chat-text').addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ($('chat-form') as HTMLFormElement).requestSubmit(); }
  });
  $('new-chat').addEventListener('click', () => {
    // In Classic mode a new conversation opens in the panel; the page stays.
    if (classic()) { K.storeSet('adda-side', 'open'); document.body.classList.remove('side-closed'); }
    void openThread(null);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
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
