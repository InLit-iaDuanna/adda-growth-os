/** Content review shared by the owner workspace (Approvals, Content) and the /review surface:
 * per-language reading, Bengali human review, approve / request changes, submit, manual export. */
export function contentReview(K: any): void {
  const { esc, t, api, scoped, can, toast, state } = K;
  const O = K.o;
  const CLS: Record<string, string> = { draft: 'pill-idle', needs_local_review: 'pill-run', pending_approval: 'pill-run', approved: 'pill-ok', exported: 'pill-ok', rejected: 'pill-fail', stale: 'pill-fail' };
  const pill = (s: string) => `<span class="pill ${CLS[s] || 'pill-idle'}">${esc(K.has('status.' + s) ? t('status.' + s) : s)}</span>`;
  const reviewer = () => can('brand:approve') || state.me?.role === 'LOCAL_REVIEWER';
  const short = (l: string) => K.has('loc.short.' + l) ? t('loc.short.' + l) : l;
  O.contentLink = O.contentLink || ((id: string) => '#content/' + id);

  O.contentRows = (items: any[], empty: string) => items.length
    ? items.map(c => `<a class="tc" href="${esc(O.contentLink(c.id))}"><div class="tc-b"><p class="tc-t">${esc(c.title || c.content_pillar || t('cr.content'))}</p><p class="row-meta">${c.content_pillar ? `<span>${esc(c.content_pillar)}</span>` : ''}<span>${esc(K.ago(c.updated_at || c.created_at))}</span>${(c.needs_input || []).length ? `<span>${esc(t('cr.needs', { list: c.needs_input.join(', ') }))}</span>` : ''}</p></div>${pill(c.status)}</a>`).join('')
    : `<p class="empty">${esc(empty)}</p>`;

  O.loadContent = async () => (await api(scoped('/api/content'))).items as any[];
  O.pendingOf = (items: any[]) => items.filter(c => ['pending_approval', 'needs_local_review'].includes(c.status));

  O.pages.approvals = async (token: number) => {
    O.title(t('nav.approvals'));
    const items = O.pendingOf(await O.loadContent());
    if (token !== O.epoch) return;
    O.setCount('approvals', items.length);
    O.view(`<p class="notice">${esc(t('cr.notice'))}</p><div class="page-head"><h2>${esc(t('cr.waiting', { n: items.length }))}</h2></div>${O.contentRows(items, t('cr.nothing'))}`);
  };

  O.pages.content = async (token: number) => {
    O.title(t('nav.content'));
    const items = await O.loadContent();
    if (token !== O.epoch) return;
    const filter = O.contentFilter || 'all';
    const groups: Record<string, (c: any) => boolean> = { all: () => true, pending: c => O.pendingOf([c]).length > 0, approved: c => ['approved', 'exported'].includes(c.status), draft: c => ['draft', 'rejected', 'stale'].includes(c.status) };
    const shown = items.filter(groups[filter] || groups.all);
    O.view(`<div class="page-head"><div class="chips" role="group">${['all', 'pending', 'approved', 'draft'].map(v => `<button class="chip" data-action="content-filter" data-filter="${v}" aria-pressed="${v === filter}">${esc(t('cr.filter.' + v))}</button>`).join('')}</div><span class="faint">${esc(t('common.items', { n: shown.length }))}</span></div>${O.contentRows(shown, t('cr.emptyView'))}<p class="muted">${esc(t('cr.newHint'))}</p>`);
  };
  O.click['content-filter'] = (b: HTMLElement) => { O.contentFilter = b.dataset.filter; void O.route(); };

  O.pages.revision = async (id: string, token: number) => {
    const r = await api(scoped('/api/content/' + encodeURIComponent(id)));
    if (token !== O.epoch) return;
    O.revision = r; O.title(t('cr.title'));
    renderRevision(O.revisionTab || 0);
  };

  function renderRevision(tab: number) {
    O.revisionTab = tab;
    const { item, package: pkg } = O.revision;
    const variants = pkg?.variants || [];
    const v = variants[tab] || variants[0];
    const bnPending = variants.some((x: any) => x.locale === 'bn' && x.review_status !== 'reviewed');
    const intent = (O.intents || {})[item.id];
    const acts: string[] = [];
    if (bnPending && reviewer()) acts.push(`<button class="btn btn-primary" data-action="cr-bn" data-decision="reviewed">${esc(t('cr.bnApprove'))}</button><button class="btn btn-ghost" data-action="cr-bn" data-decision="rejected">${esc(t('cr.bnReject'))}</button>`);
    if (item.status === 'draft' && can('campaign:create')) acts.push(`<button class="btn btn-primary" data-action="cr-submit">${esc(t('cr.submit'))}</button>`);
    if (item.status === 'pending_approval' && item.current_approval_id && can('brand:approve')) acts.push(`<button class="btn btn-primary" data-action="cr-approve">${esc(t('cr.approve'))}</button>`);
    if (['approved', 'exported'].includes(item.status) && can('campaign:create') && !O.reviewOnly) acts.push(`<button class="btn btn-ghost" data-action="cr-export">${esc(t('cr.export'))}</button>`);
    O.view(`<a class="back" href="${O.backLink || '#approvals'}">${esc(t('shell.back'))}</a>
<section class="card"><div class="card-head"><div><p class="card-title">${esc(pkg?.content_pillar || t('cr.content'))} · v${esc(item.revision)}</p><p class="row-meta"><span>${esc(K.when(item.updated_at))}</span>${pkg?.channel ? `<span>${esc(pkg.channel)}</span>` : ''}${(item.needs_input || []).length ? `<span>${esc(t('cr.needs', { list: item.needs_input.join(', ') }))}</span>` : ''}</p></div>${pill(item.status)}</div>
<div class="tabs" role="tablist">${variants.map((x: any, i: number) => `<button class="tab" role="tab" lang="${esc(x.locale)}" data-action="cr-tab" data-tab="${i}" aria-selected="${i === tab}">${esc(short(x.locale))}${x.locale === 'bn' && x.review_status !== 'reviewed' ? ' ⚠' : ''}</button>`).join('')}</div>
${v ? `<div class="ri-b" lang="${esc(v.locale)}"><h4>${esc(v.title)}</h4><p class="text" lang="${esc(v.locale)}">${esc(v.caption)}</p><p class="text muted">${esc(v.cta)}</p>${v.locale === 'bn' ? `<p class="row-meta"><span>${esc(t(v.review_status === 'reviewed' ? 'cr.bnDone' : 'cr.bnNeeded'))}</span></p>` : ''}</div>` : `<p class="empty">${esc(t('cr.noVariants'))}</p>`}
${(item.risk_flags || []).length ? `<p class="notice">${esc(t('cr.risk', { list: item.risk_flags.join(', ') }))}</p>` : ''}
<div class="ri-a">${acts.join('') || `<span class="muted">${esc(t('common.noAccess'))}</span>`}
${item.status === 'pending_approval' && item.current_approval_id && can('brand:approve') ? `<form id="cr-reject" class="fld"><span>${esc(t('cr.reject'))}</span><textarea name="reason" required maxlength="2000" rows="3" placeholder="${esc(t('cr.rejectPh'))}"></textarea><button class="btn btn-ghost btn-sm">${esc(t('cr.rejectSubmit'))}</button></form>` : ''}</div>
${intent ? `<div class="variant"><p class="label">${esc(t('cr.manualPub'))}</p><p class="muted">${esc(t('cr.manualPubHint'))}</p><form id="cr-attest"><label class="fld"><span>${esc(t('cr.pubUrl'))}</span><input name="evidence_url" type="url" pattern="https?://.+" required placeholder="https://…"></label><button class="btn btn-ghost btn-sm">${esc(t('cr.record'))}</button></form></div>` : ''}
<details class="variant"><summary class="label">${esc(t('cr.notes'))}</summary><p class="text muted">${esc(pkg?.operator_notes_zh || '')}</p>${(pkg?.sources || []).map((s: any) => `<p class="row-meta">${esc(s.excerpt)}</p>`).join('')}</details></section>`);
  }
  O.click['cr-tab'] = (b: HTMLElement) => renderRevision(Number(b.dataset.tab));

  const refresh = async (key: string) => { state.dirty = false; await O.route(); toast(t(key)); };
  O.click['cr-bn'] = async (b: HTMLElement) => {
    const item = O.revision.item;
    await api(scoped('/api/content/' + item.id + '/review-bn'), 'POST', { decision: b.dataset.decision, expected_hash: item.content_hash });
    await refresh(b.dataset.decision === 'reviewed' ? 't.bnReviewed' : 't.bnRejected');
  };
  O.click['cr-submit'] = async () => { await api(scoped('/api/content/submit'), 'POST', { revision_id: O.revision.item.id }); await refresh('t.submitted'); };
  O.click['cr-approve'] = async () => { await api(scoped('/api/approvals/' + O.revision.item.current_approval_id + '/approve'), 'POST', {}); await refresh('t.approved'); };
  O.submit['cr-reject'] = async (form: HTMLFormElement) => { await api(scoped('/api/approvals/' + O.revision.item.current_approval_id + '/reject'), 'POST', { reason: K.form(form).val('reason') }); await refresh('t.sentBack'); };
  O.click['cr-export'] = async () => {
    const r = await api(scoped('/api/content/export'), 'POST', { revision_id: O.revision.item.id });
    O.intents = { ...(O.intents || {}), [O.revision.item.id]: r.intent };
    const url = URL.createObjectURL(new Blob([JSON.stringify(r.package, null, 2)], { type: 'application/json' })), a = document.createElement('a');
    a.href = url; a.download = 'ADDA-content-' + O.revision.item.id + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    await refresh('t.exported');
  };
  O.submit['cr-attest'] = async (form: HTMLFormElement) => {
    const intent = O.intents[O.revision.item.id];
    await api(scoped('/api/publications/' + intent.id + '/attest'), 'POST', { evidence_url: K.form(form).val('evidence_url') });
    delete O.intents[O.revision.item.id]; await refresh('t.attested');
  };
}
