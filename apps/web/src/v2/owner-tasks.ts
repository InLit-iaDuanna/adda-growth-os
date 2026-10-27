/** Owner workspace — work tasks: list, detail, generation polling, editing, confirmation,
 * Bengali review, export, manual publication receipts. Registers renderers and handlers on K.o. */
export function ownerTasks(K: any): void {
  const { esc, t, api, scoped, can, toast, state } = K;
  const O = K.o = K.o || { pages: {}, submit: {}, click: {}, change: {}, timers: [] as any[], submitPrefix: [] as any[] };
  const LOCALES = ['en', 'zh-CN', 'bn'];

  O.taskStatus = (x: any): [string, string] => {
    if (x.status === 'queued') return [t('status.queued'), 'pill-run'];
    if (x.status === 'running') return [t('status.running'), 'pill-run'];
    if (x.status === 'failed') return [t('status.failed'), 'pill-fail'];
    if (x.factsChanged) return [t('status.outdated'), 'pill-fail'];
    if (x.approvalValid) return [t('status.confirmed'), 'pill-ok'];
    if (x.revision) return [t('status.ready'), 'pill-ok'];
    return [t('status.draft'), 'pill-idle'];
  };
  const short = (locale: string) => K.has('loc.short.' + locale) ? t('loc.short.' + locale) : locale;
  O.short = short;
  O.taskCards = (items: any[], empty = t('tasks.empty')) => items.length
    ? items.map(x => { const [label, cls] = O.taskStatus(x); return `<a class="tc" href="#task/${esc(x.id)}"><div class="tc-b"><p class="tc-t">${esc(x.goal)}</p><p class="row-meta"><span>${esc(t('kind.' + x.kind))}</span><span>${x.languages.map(short).map(esc).join(' · ')}</span><span>${esc(K.ago(x.updatedAt))}</span></p></div><span class="pill ${cls}">${esc(label)}</span></a>`; }).join('')
    : `<p class="empty">${esc(empty)}</p>`;

  O.languageChecks = (selected: string[] = ['en']) => `<div class="chips" role="group" aria-label="${esc(t('cmp.languages'))}">${LOCALES.map(id => `<label class="check"><input type="checkbox" name="languages" value="${id}" ${selected.includes(id) ? 'checked' : ''}>${esc(t('loc.' + id))}</label>`).join('')}</div>`;
  O.productName = (p: any) => p.names[state.lang] || p.names.en || Object.values(p.names)[0] || t('tasks.untitled');
  O.productChecks = (selected: string[] = []) => {
    const active = (O.profile?.products || []).filter((p: any) => p.status === 'active');
    if (!active.length) return `<p class="muted">${esc(t('tasks.noProducts'))}</p>`;
    return active.map((p: any) => `<label class="check"><input type="checkbox" name="product_ids" value="${esc(p.id)}" ${selected.includes(p.id) ? 'checked' : ''}>${esc(O.productName(p))} · ${p.price?.status === 'approved' ? esc(K.money(p.price.amountMinor)) : esc(t('tasks.pricePending'))}</label>`).join('');
  };

  /** One task list: content waiting for the owner, the Agent's drafts, and the daily brief's to-dos. */
  O.pages.tasks = async (token: number) => {
    O.title(t('nav.ws.tasks'));
    const [tasks, content, brief] = await Promise.all([
      api(scoped('/api/work-tasks')).then((r: any) => r.items).catch(() => []),
      can('brand:approve') ? O.loadContent().catch(() => []) : Promise.resolve([]),
      api(scoped('/api/reports/daily')).catch(() => ({ tasks: [] }))
    ]);
    if (token !== O.epoch) return;
    O.tasks = tasks;
    const waiting = can('brand:approve') ? O.pendingOf(content) : [];
    O.setCount('approvals', waiting.length);
    const todo = (brief.tasks || []).filter((x: any) => x.status !== 'done');
    O.view(`<section class="card"><div class="card-head"><p class="card-title">${esc(t('tk.waiting', { n: waiting.length }))}</p></div><p class="muted">${esc(t('cr.notice'))}</p>${O.contentRows(waiting, t('cr.nothing'))}</section>
<section class="card"><div class="card-head"><p class="card-title">${esc(t('tk.drafts', { n: tasks.length }))}</p><a class="btn btn-text btn-sm" href="#">${esc(t('tk.askAgent'))}</a></div>${tasks.length ? O.taskCards(tasks) : `<p class="empty">${esc(t('tk.noDrafts'))}</p>`}</section>
<section class="card"><div class="card-head"><p class="card-title">${esc(t('tk.todo', { n: todo.length }))}</p></div>${todo.length ? todo.map((x: any) => `<div class="row"><div><p class="row-title">${esc(x.title)}</p><p class="row-meta">${(x.guardrails || []).map((g: string) => `<span>${esc(g)}</span>`).join('')}</p></div><form class="inline-form" data-ctask="${esc(x.id)}"><input name="evidence" required maxlength="2000" placeholder="${esc(t('chat.brief.evidence'))}" aria-label="${esc(t('chat.brief.evidence'))}"><button class="btn btn-ghost btn-sm">${esc(t('chat.brief.done'))}</button></form></div>`).join('') : `<p class="empty">${esc(t('tk.noTodo'))}</p>`}</section>`);
  };

  function nextStep(x: any) {
    const data = x.revision?.packageData;
    if (['queued', 'running'].includes(x.status)) return t('task.next.generating');
    if (x.status === 'failed') return t('task.next.failed');
    if (x.factsChanged) return t('task.next.outdated');
    if (!x.revision) return t('task.next.first');
    if (x.approvalValid) return t('task.next.publish');
    if (data?.variants.some((v: any) => v.locale === 'bn' && v.review_status !== 'reviewed')) return t('task.next.bn');
    return t('task.next.confirm');
  }

  O.renderTask = (x: any) => {
    O.current = x;
    const revision = x.revision, data = revision?.packageData, generating = ['queued', 'running'].includes(x.status);
    const blocked = x.issues.filter((e: any) => !['bn_review_required', 'content_needs_input'].includes(e.code));
    const intent = [...x.publications].reverse().find((p: any) => p.contentRevisionId === revision?.id);
    const bnPending = data?.variants.some((v: any) => v.locale === 'bn' && v.review_status !== 'reviewed');
    const [label, cls] = O.taskStatus(x);
    const actions = [
      can('campaign:create') && !generating ? `<button class="btn ${revision ? 'btn-ghost' : 'btn-primary'}" data-action="task-generate">${esc(t(revision ? 'task.regenerate' : 'task.generate'))}</button>` : '',
      can('brand:approve') && revision && !generating && !x.approvalValid && !x.factsChanged && !bnPending && !data?.needs_input?.length ? `<button class="btn btn-primary" data-action="task-confirm">${esc(t('task.confirm'))}</button>` : '',
      x.approvalValid ? `<button class="btn btn-primary" data-action="task-download">${esc(t('task.download'))}</button><button class="btn btn-ghost" data-action="task-copy">${esc(t('task.copy'))}</button>` : ''
    ].join('');
    const need = (n: string) => K.has('task.need.' + n) ? t('task.need.' + n) : n;
    O.title(t('kind.' + x.kind));
    O.view(`<a class="back" href="#tasks">${esc(t('task.back'))}</a>
<div class="detail"><div>
  <section class="card"><div class="card-head"><div><p class="label">${esc(t('task.kindLabel.' + x.kind))}</p><h2 class="text">${esc(x.goal)}</h2></div><span class="pill ${cls}">${esc(label)}</span></div>
  <p class="row-meta"><span>${esc(x.provider === 'template' ? t('task.template') : t('task.model', { name: x.provider }))}</span><span>v${esc(x.version)}</span><span>${esc(K.when(x.updatedAt))}</span></p></section>
  <section class="card" id="draft">${data ? `<div class="card-head"><p class="card-title">${esc(t('task.draft'))}</p>${can('campaign:create') && !generating ? `<button class="btn btn-ghost btn-sm" data-action="task-edit">${esc(t('task.edit'))}</button>` : ''}</div>${data.variants.map((v: any) => `<article class="variant" lang="${esc(v.locale)}"><div class="variant-h"><p class="label">${esc(short(v.locale))}</p>${v.locale === 'bn' ? `<span class="pill ${v.review_status === 'reviewed' ? 'pill-ok' : 'pill-run'}">${esc(t(v.review_status === 'reviewed' ? 'task.reviewed' : 'task.needsReview'))}</span>` : ''}</div><h4>${esc(v.title)}</h4><p class="text">${esc(v.caption)}</p><p class="text muted">${esc(v.cta)}</p></article>`).join('')}<details class="variant"><summary class="label">${esc(t('task.notes'))}</summary><p class="text muted">${esc(data.operator_notes_zh)}</p>${data.sources.map((s: any) => `<p class="row-meta">${esc(s.excerpt)}</p>`).join('')}</details>` : `<p class="card-title">${esc(t('task.saved'))}</p><p class="muted">${esc(t('task.savedSub'))}</p>`}</section>
  ${can('campaign:create') && !generating ? `<section class="card"><p class="card-title">${esc(t('task.revise'))}</p><form id="task-regenerate"><label class="fld"><span>${esc(t('task.reviseWhat'))}</span><textarea name="instruction" maxlength="4000" placeholder="${esc(t('task.revisePh'))}"></textarea></label><button class="btn btn-ghost">${esc(t('task.reviseSubmit'))}</button></form></section>
  <details class="card"><summary class="card-title">${esc(t('task.brief'))}</summary><form id="task-input"><label class="fld"><span>${esc(t('task.goal'))}</span><textarea name="goal" required maxlength="4000">${esc(x.goal)}</textarea></label><p class="label">${esc(t('cmp.languages'))}</p>${O.languageChecks(x.languages)}<p class="label">${esc(t('cmp.products'))}</p>${O.productChecks(x.productIds)}<button class="btn btn-ghost">${esc(t('task.briefSave'))}</button></form></details>` : ''}
  <section class="card"><p class="card-title">${esc(t('task.pub'))}</p>${intent && x.approvalValid && can('campaign:create') ? `<form id="task-publish"><label class="fld"><span>${esc(t('task.pubUrl'))}</span><input name="evidence_url" type="url" pattern="https?://.+" placeholder="https://…" required></label><button class="btn btn-ghost">${esc(t('task.pubSubmit'))}</button></form>` : `<p class="muted">${esc(t('task.pubEmpty'))}</p>`}${x.publications.flatMap((p: any) => p.receipts.map((r: any) => `<div class="row"><div><p class="row-title">${esc(t(p.contentRevisionId === revision?.id ? 'task.pubCurrent' : 'task.pubEarlier'))}</p><a class="row-meta" href="${esc(r.evidenceUrl)}" target="_blank" rel="noopener noreferrer">${esc(r.evidenceUrl)}</a></div></div>`)).join('')}</section>
</div>
<aside class="side"><section class="card"><p class="label">${esc(t('task.next'))}</p><p class="card-title">${esc(nextStep(x))}</p>
  ${x.error ? `<p class="notice notice-err">${esc(K.has('err.' + x.error) ? t('err.' + x.error) : t('task.genFailed', { code: x.error }))}</p>` : ''}
  ${generating ? `<p class="muted">${esc(t('task.genWait'))}</p>` : ''}
  ${blocked.length ? `<div class="notice notice-err">${blocked.map((e: any) => esc(K.has('err.' + e.code) ? t('err.' + e.code) : e.detail)).join('<br>')}</div>` : ''}
  ${data?.needs_input?.length ? `<p class="notice">${esc(t('task.needs', { list: data.needs_input.map(need).join(state.lang === 'zh-CN' ? '、' : ', ') }))} <a href="#settings">${esc(t('task.openSettings'))}</a></p>` : ''}
  <div class="chips">${actions}</div>
  ${x.approvalValid ? `<p class="label">${esc(t('task.link'))}</p><p class="mono">${esc(location.origin + x.sourceUrl)}</p><button class="btn btn-text" data-action="task-copy-link">${esc(t('task.copyLink'))}</button>` : ''}
  ${bnPending && (can('brand:approve') || state.me.role === 'LOCAL_REVIEWER') ? `<p class="muted">${esc(t('task.bnHint'))}</p><button class="btn btn-ghost" data-action="task-review-bn">${esc(t('task.bnApprove'))}</button>` : ''}
</section></aside></div>`);
    if (generating) poll(x.id, O.epoch, 1200);
  };
  /** Polls a generating task outside the action lock so a click or a network blip never stops it;
   * stops when the route changes, backs off on errors. */
  function poll(id: string, epoch: number, delay: number) {
    O.timers.push(setTimeout(async () => {
      if (epoch !== O.epoch || location.hash !== '#task/' + id) return;
      if (state.dirty) { poll(id, epoch, delay); return; }
      try {
        const r = await api('/api/work-tasks/' + id);
        if (epoch === O.epoch && location.hash === '#task/' + id && !state.dirty) O.renderTask(r.item);
      } catch { poll(id, epoch, Math.min(delay * 2, 10000)); }
    }, delay));
  }
  O.pages.task = async (id: string, token: number) => { const r = await api('/api/work-tasks/' + encodeURIComponent(id)); if (token === O.epoch) O.renderTask(r.item); };

  async function generate(instruction = '') {
    const r = await api('/api/work-tasks/' + O.current.id + '/generate', 'POST', { request_key: K.uuid(), version: O.current.version, instruction });
    state.dirty = false; O.renderTask(r.item);
  }
  O.createTask = async (payload: any) => {
    const key = JSON.stringify(payload);
    if (O.lastCreate !== key) { O.createKey = K.uuid(); O.lastCreate = key; }
    const r = await api('/api/work-tasks', 'POST', { ...payload, request_key: O.createKey });
    state.dirty = false; O.current = r.item;
    history.replaceState(null, '', '#task/' + r.item.id); O.lastHash = location.hash;
    O.renderTask(r.item); await generate();
  };
  const saveFirst = () => { if (state.dirty) throw { message: t('common.saveFirst') }; };

  O.submit['task-regenerate'] = async (form: HTMLFormElement) => generate(K.form(form).val('instruction'));
  O.submit['task-input'] = async (form: HTMLFormElement) => {
    const { val, all } = K.form(form);
    await api('/api/work-tasks/' + O.current.id, 'PATCH', { version: O.current.version, goal: val('goal'), languages: all('languages'), product_ids: all('product_ids') });
    state.dirty = false; await O.route(); toast(t('t.briefSaved'));
  };
  O.submit['task-edit'] = async (form: HTMLFormElement) => {
    const { val } = K.form(form), x = O.current, data = structuredClone(x.revision.packageData);
    const summary = (locale: string) => x.metricEvidence?.summaries.find((s: any) => s.locale === locale)?.text || '';
    for (const v of data.variants) {
      v.title = val('title:' + v.locale); v.cta = val('cta:' + v.locale);
      v.caption = x.metricEvidence ? summary(v.locale) + '\n\n' + val('caption:' + v.locale) : val('caption:' + v.locale);
    }
    await api('/api/work-tasks/' + x.id + '/edit', 'POST', { expected_hash: x.revision.contentHash, package_data: data });
    state.dirty = false; await O.route(); toast(t('t.editSaved'));
  };
  O.submit['task-publish'] = async (form: HTMLFormElement) => {
    const x = O.current, intent = [...x.publications].reverse().find((p: any) => p.contentRevisionId === x.revision.id);
    await api('/api/work-tasks/' + x.id + '/publish', 'POST', { intent_id: intent.id, evidence_url: K.form(form).val('evidence_url') });
    state.dirty = false; await O.route(); toast(t('t.published'));
  };

  O.click['task-edit'] = () => {
    const x = O.current; if (!x?.revision || state.dirty) return;
    const summary = (locale: string) => x.metricEvidence?.summaries.find((s: any) => s.locale === locale)?.text || '';
    const draft = document.getElementById('draft')!;
    draft.innerHTML = `<p class="card-title">${esc(t('task.editTitle'))}</p><form id="task-edit">${x.revision.packageData.variants.map((v: any) => `<div class="variant" lang="${esc(v.locale)}"><p class="label">${esc(short(v.locale))}</p><label class="fld"><span>${esc(t('task.fTitle'))}</span><input name="title:${v.locale}" value="${esc(v.title)}" required></label>${x.metricEvidence ? `<p class="text muted">${esc(summary(v.locale))}</p>` : ''}<label class="fld"><span>${esc(t(x.metricEvidence ? 'task.fRec' : 'task.fBody'))}</span><textarea name="caption:${v.locale}" rows="8" ${x.metricEvidence ? '' : 'required'}>${esc(x.metricEvidence ? v.caption.slice(summary(v.locale).length).trim() : v.caption)}</textarea></label><label class="fld"><span>${esc(t('task.fCta'))}</span><input name="cta:${v.locale}" value="${esc(v.cta)}" required></label></div>`).join('')}<p class="muted">${esc(t('task.editHint'))}</p><div class="chips"><button class="btn btn-primary">${esc(t('task.editSave'))}</button><button class="btn btn-ghost" type="button" data-action="task-cancel-edit">${esc(t('common.cancel'))}</button></div></form>`;
    draft.querySelector('input')?.focus();
  };
  O.click['task-cancel-edit'] = () => { if (!state.dirty || confirm(t('common.discardEdits'))) { state.dirty = false; O.renderTask(O.current); } };
  O.click['task-generate'] = async () => { saveFirst(); await generate(); };
  O.click['task-confirm'] = async () => { saveFirst(); await api('/api/work-tasks/' + O.current.id + '/confirm', 'POST', { expected_hash: O.current.revision.contentHash }); await O.route(); toast(t('t.confirmed')); };
  O.click['task-review-bn'] = async () => { await api('/api/content/' + O.current.revision.id + '/review-bn', 'POST', { decision: 'reviewed', expected_hash: O.current.revision.contentHash }); await O.route(); toast(t('t.bnReviewed')); };
  O.click['task-download'] = async () => {
    saveFirst();
    const res = await fetch('/api/work-tasks/' + O.current.id + '/export', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-csrf-token': state.me.csrf_token }, body: '{}' });
    if (!res.ok) { const r = await res.json().catch(() => ({})); throw { code: r.error_code, message: K.codeText(r.error_code) }; }
    const url = URL.createObjectURL(await res.blob()), a = document.createElement('a');
    a.href = url; a.download = t('task.kitName'); a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    await O.route(); toast(t('t.downloaded'));
  };
  async function copy(link: boolean) {
    const latest = (await api('/api/work-tasks/' + O.current.id)).item;
    if (!latest.approvalValid) { await O.route(); throw { message: t('t.confirmExpired') }; }
    const entry = location.origin + latest.sourceUrl;
    await K.copyText(link ? entry : latest.revision.packageData.variants.map((v: any) => `${v.title}\n\n${v.caption}\n\n${v.cta}`).join('\n\n') + '\n\n' + entry);
    toast(t('common.copied'));
  }
  O.click['task-copy'] = () => copy(false);
  O.click['task-copy-link'] = () => copy(true);
}
