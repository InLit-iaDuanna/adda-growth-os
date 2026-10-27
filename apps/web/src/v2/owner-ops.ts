/** Owner workspace — growth operations: Campus (campaigns, events, partners), Members
 * (segments, outreach drafts), Reviews (customer feedback, cases, reply approvals).
 * Every external effect stays manual or approval-bound; nothing here sends messages. */
export function ownerOps(K: any): void {
  const { esc, t, api, scoped, can, toast, state } = K;
  const O = K.o;
  const st = (s: string) => K.has('status.' + s) ? t('status.' + s) : String(s).replace(/_/g, ' ');
  const pill = (s: string, ok: string[] = [], warn: string[] = [], bad: string[] = []) => `<span class="pill ${ok.includes(s) ? 'pill-ok' : warn.includes(s) ? 'pill-run' : bad.includes(s) ? 'pill-fail' : 'pill-idle'}">${esc(st(s))}</span>`;
  const done = async (message: string) => { state.dirty = false; await O.route(); toast(message); };
  // Inputs are wall-clock times in the store's timezone, not the browser's.
  const iso = (local: string) => local ? K.zonedIso(local) : undefined;
  const tzHint = () => `<p class="row-meta"><span>${esc(t('common.storeTime', { tz: state.timezone }))}</span></p>`;
  const day = (v: string) => K.when(v, { month: 'short', day: 'numeric' });
  const fld = (label: string, control: string) => `<label class="fld"><span>${esc(label)}</span>${control}</label>`;
  const btn = (action: string, label: string, attrs = '') => `<button class="btn btn-ghost btn-sm" data-action="${action}" ${attrs}>${esc(label)}</button>`;
  const download = (name: string, data: unknown) => { const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000); };

  /* ── Campus ── */
  O.pages.campus = async (token: number) => {
    O.title(t('nav.campus'));
    const [campaigns, events, templates, partners, offers] = await Promise.all([
      api(scoped('/api/campaigns')), api(scoped('/api/events')).catch(() => ({ items: [] })), api('/api/events/templates').catch(() => ({ items: [] })),
      api('/api/partners').catch((e: any) => ({ items: [], error: e })), api(scoped('/api/offers')).catch(() => ({ items: [] }))
    ]);
    if (token !== O.epoch) return;
    const links = O.newLinks || {};
    const campaignRow = (c: any) => {
      const own = offers.items.filter((o: any) => o.campaign_id === c.id);
      return `<div class="row"><div class="todo-b"><p class="row-title">${esc(c.name)}</p><p class="row-meta">${c.objective ? `<span>${esc(c.objective)}</span>` : ''}${c.budget_minor !== null && c.budget_minor !== undefined ? `<span>${esc(t('cp.budget', { amount: K.money(c.budget_minor) }))}</span>` : ''}${c.start_at ? `<span>${esc(day(c.start_at))} → ${esc(day(c.end_at))}</span>` : ''}${(c.needs_input || []).length ? `<span>${esc(t('cr.needs', { list: c.needs_input.join(', ') }))}</span>` : ''}${own.map((o: any) => `<span>${esc(t('cp.offer', { name: o.name, n: o.issued_count }))}</span>`).join('')}</p>
${links[c.id] ? `<p class="notice notice-ok">${esc(t('cp.linkOnce'))} <span class="mono">${esc(location.origin + links[c.id])}</span></p>` : ''}
<div class="chips">${c.status === 'draft' && can('campaign:approve') ? btn('campaign-approve', t('cp.approve'), `data-id="${esc(c.id)}"`) : ''}${c.status === 'approved' && can('campaign:create') ? btn('campaign-link', t('cp.newLink'), `data-id="${esc(c.id)}"`) : ''}</div>
${['draft', 'needs_input'].includes(c.status) && can('campaign:create') ? `<details class="variant"><summary class="label">${esc(t('cp.edit'))}</summary><form class="fld-row" data-campaign="${esc(c.id)}">${fld(t('cp.objective'), `<input name="objective" maxlength="500" value="${esc(c.objective || '')}">`)}${fld(t('cp.starts'), '<input name="start_at" type="datetime-local">')}${fld(t('cp.ends'), '<input name="end_at" type="datetime-local">')}<div class="fld"><span>&nbsp;</span><button class="btn btn-ghost btn-sm">${esc(t('common.save'))}</button></div></form>${tzHint()}</details>` : ''}
${c.status === 'approved' && can('campaign:create') ? `<details class="variant"><summary class="label">${esc(t('cp.addOffer'))}</summary><form class="fld-row" data-offer="${esc(c.id)}">${fld(t('cp.offerName'), `<input name="name" required maxlength="160" placeholder="${esc(t('cp.offerNamePh'))}">`)}${fld(t('cp.offerEnds'), '<input name="valid_to" type="datetime-local" required>')}${fld(t('cp.offerTerms'), `<input name="terms" maxlength="500" placeholder="${esc(t('cp.offerTermsPh'))}">`)}${fld(t('cp.maxRedemptions'), '<input name="max_redemptions" type="number" min="1">')}<button class="btn btn-ghost btn-sm">${esc(t('cp.createOffer'))}</button></form>${tzHint()}</details>` : ''}</div>${pill(c.status, ['approved'], ['pending_approval', 'needs_input'], ['archived'])}</div>`;
    };
    const stages = ['identified', 'verified', 'invited', 'agreed', 'active', 'reviewed', 'paused', 'closed'];
    O.view(`<section class="card"><p class="card-title">${esc(t('cp.campaigns'))}</p>${campaigns.items.map(campaignRow).join('') || `<p class="empty">${esc(t('cp.noCampaigns'))}</p>`}
${can('campaign:create') ? `<details class="variant"><summary class="label">${esc(t('cp.newCampaign'))}</summary><form id="campaign-new"><div class="fld-row">${fld(t('cp.name'), '<input name="name" required maxlength="160">')}${fld(t('cp.objective'), `<input name="objective" maxlength="500" placeholder="${esc(t('cp.objectivePh'))}">`)}${fld(t('cp.starts'), '<input name="start_at" type="datetime-local">')}${fld(t('cp.ends'), '<input name="end_at" type="datetime-local">')}${can('campaign:edit_budget') ? fld(t('cp.budgetLabel', { currency: state.currency }), '<input name="budget" inputmode="decimal" placeholder="0.00">') : ''}</div>${tzHint()}<button class="btn btn-primary">${esc(t('cp.createDraft'))}</button></form></details>` : ''}</section>
<section class="card"><p class="card-title">${esc(t('cp.events'))}</p>${events.items.map((e: any) => `<div class="row"><div class="todo-b"><p class="row-title">${esc(e.name)}</p><p class="row-meta"><span>${esc(e.startsAt ? K.when(e.startsAt) : t('cp.dateNeeded'))}</span><span>${esc(t('cp.eventCounts', { r: e.registrationCount ?? 0, c: e.checkinCount ?? 0 }) + (e.capacity ? t('cp.capacity', { n: e.capacity }) : ''))}</span></p><div class="chips">${can('campaign:create') && e.status === 'draft' && e.startsAt && e.endsAt ? btn('event-status', t('cp.openReg'), `data-id="${esc(e.id)}" data-status="open"`) : ''}${can('campaign:create') && e.status === 'open' ? btn('event-status', t('cp.close'), `data-id="${esc(e.id)}" data-status="closed"`) : ''}</div>${can('campaign:create') && e.status === 'draft' ? `<details class="variant" ${e.startsAt && e.endsAt ? '' : 'open'}><summary class="label">${esc(t('cp.schedule'))}</summary><form class="fld-row" data-schedule="${esc(e.id)}">${fld(t('cp.starts'), '<input name="starts_at" type="datetime-local" required>')}${fld(t('cp.ends'), '<input name="ends_at" type="datetime-local" required>')}${fld(t('cp.capacityLabel'), `<input name="capacity" type="number" min="1" value="${esc(e.capacity ?? '')}">`)}<div class="fld"><span>&nbsp;</span><button class="btn btn-ghost btn-sm">${esc(t('common.save'))}</button></div></form>${tzHint()}</details>` : ''}${can('campaign:create') && e.status === 'open' ? `<details class="variant"><summary class="label">${esc(t('cp.register'))}</summary><form class="fld-row" data-register="${esc(e.id)}">${fld(t('cp.memberId'), '<input name="member_id" required maxlength="120">')}<div class="fld"><span>&nbsp;</span><button class="btn btn-ghost btn-sm">${esc(t('cp.register'))}</button></div></form></details>` : ''}</div>${pill(e.status, ['open'], ['draft'], ['cancelled'])}</div>`).join('') || `<p class="empty">${esc(t('cp.noEvents'))}</p>`}
${can('campaign:create') && templates.items.length ? `<details class="variant"><summary class="label">${esc(t('cp.newEvent'))}</summary><form id="event-new"><div class="fld-row">${fld(t('cp.template'), `<select name="template_id">${templates.items.map((x: any) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select>`)}${fld(t('cp.name'), '<input name="name" maxlength="160">')}${fld(t('cp.starts'), '<input name="starts_at" type="datetime-local">')}${fld(t('cp.ends'), '<input name="ends_at" type="datetime-local">')}${fld(t('cp.capacityLabel'), '<input name="capacity" type="number" min="1">')}${fld(t('cp.campaign'), `<select name="campaign_id"><option value="">—</option>${campaigns.items.map((c: any) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>`)}</div>${tzHint()}<button class="btn btn-primary">${esc(t('cp.createEvent'))}</button></form></details>` : ''}</section>
<section class="card"><p class="card-title">${esc(t('cp.partners'))}</p>${partners.error ? `<p class="muted">${esc(K.errorText(partners.error))}</p>` : partners.items.map((p: any) => `<div class="row"><div class="todo-b"><p class="row-title">${esc(p.name)}</p><p class="row-meta"><span>${esc(K.has('cp.kind.' + p.kind) ? t('cp.kind.' + p.kind) : p.kind)}</span>${p.sourceUrl ? `<a href="${esc(p.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(t('cp.source'))}</a>` : ''}<span>${esc(t(p.contactPermission ? 'cp.contactYes' : 'cp.contactNo'))}</span></p></div>${can('campaign:create') ? `<select aria-label="${esc(t('cp.stage'))}" data-partner="${esc(p.id)}">${stages.map(s => `<option value="${s}" ${s === p.stage ? 'selected' : ''}>${esc(t('cp.stage.' + s))}</option>`).join('')}</select>` : `<span class="pill pill-idle">${esc(t('cp.stage.' + p.stage))}</span>`}</div>`).join('') || `<p class="empty">${esc(t('cp.noPartners'))}</p>`}
${can('campaign:create') && !partners.error ? `<details class="variant"><summary class="label">${esc(t('cp.addPartner'))}</summary><form id="partner-new"><div class="fld-row">${fld(t('cp.name'), '<input name="name" required maxlength="160">')}${fld(t('cp.kind'), `<select name="kind">${['club', 'organization', 'koc', 'other'].map(k => `<option value="${k}">${esc(t('cp.kind.' + k))}</option>`).join('')}</select>`)}${fld(t('cp.publicUrl'), '<input name="source_url" type="url" required>')}${fld(t('cp.contactPerm'), `<select name="contact_permission"><option value="no">${esc(t('cp.contactPermNo'))}</option><option value="yes">${esc(t('cp.contactPermYes'))}</option></select>`)}</div><button class="btn btn-ghost">${esc(t('cp.add'))}</button></form></details>` : ''}</section>`);
  };
  O.submit['campaign-new'] = async (form: HTMLFormElement) => {
    const { val } = K.form(form), budget = val('budget');
    if (budget && !/^\d{1,12}(\.\d{1,2})?$/.test(budget)) throw { message: t('err.budget_invalid') };
    await api('/api/campaigns', 'POST', { store_id: state.storeId, name: val('name'), ...(val('objective') ? { objective: val('objective') } : {}), ...(val('start_at') ? { start_at: iso(val('start_at')) } : {}), ...(val('end_at') ? { end_at: iso(val('end_at')) } : {}), ...(budget ? { budget_minor: Math.round(Number(budget) * 100) } : {}) });
    await done(t('t.campaignCreated'));
  };
  O.click['campaign-approve'] = async (b: HTMLElement) => { await api(scoped('/api/campaigns/' + b.dataset.id), 'PATCH', { status: 'approved' }); await done(t('t.campaignApproved')); };
  O.click['campaign-link'] = async (b: HTMLElement) => {
    const r = await api(scoped('/api/campaigns/' + b.dataset.id + '/source-links'), 'POST', { label: 'ADDA', channel: 'manual' });
    O.newLinks = { ...(O.newLinks || {}), [b.dataset.id!]: r.url }; await done(t('t.linkCreated'));
  };
  O.submitPrefix.push(['offer', async (form: HTMLFormElement) => {
    const { val } = K.form(form);
    await api(scoped('/api/offers'), 'POST', { campaign_id: form.dataset.offer, name: val('name'), ...(val('terms') ? { terms: val('terms') } : {}), valid_to: iso(val('valid_to')), ...(val('max_redemptions') ? { max_redemptions: Number(val('max_redemptions')) } : {}) });
    await done(t('t.offerCreated'));
  }]);
  O.submit['event-new'] = async (form: HTMLFormElement) => {
    const { val } = K.form(form);
    const r = await api('/api/events', 'POST', { store_id: state.storeId, template_id: val('template_id'), ...(val('name') ? { name: val('name') } : {}), ...(val('starts_at') ? { starts_at: iso(val('starts_at')) } : {}), ...(val('ends_at') ? { ends_at: iso(val('ends_at')) } : {}), ...(val('capacity') ? { capacity: Number(val('capacity')) } : {}), ...(val('campaign_id') ? { campaign_id: val('campaign_id') } : {}) });
    await done((r.needs_input || []).length ? t('t.eventNeeds', { list: r.needs_input.join(', ') }) : t('t.eventCreated'));
  };
  O.submitPrefix.push(['campaign', async (form: HTMLFormElement) => {
    const { val } = K.form(form);
    await api(scoped('/api/campaigns/' + form.dataset.campaign), 'PATCH', { objective: val('objective'), ...(val('start_at') ? { start_at: iso(val('start_at')) } : {}), ...(val('end_at') ? { end_at: iso(val('end_at')) } : {}) });
    await done(t('t.campaignUpdated'));
  }]);
  O.submitPrefix.push(['schedule', async (form: HTMLFormElement) => {
    const { val } = K.form(form);
    await api(scoped('/api/events/' + form.dataset.schedule), 'PATCH', { starts_at: iso(val('starts_at')), ends_at: iso(val('ends_at')), ...(val('capacity') ? { capacity: Number(val('capacity')) } : {}) });
    await done(t('t.eventUpdated'));
  }]);
  O.click['event-status'] = async (b: HTMLElement) => { await api(scoped('/api/events/' + b.dataset.id + '/status'), 'POST', { status: b.dataset.status }); await done(t('t.eventUpdated')); };
  O.submitPrefix.push(['register', async (form: HTMLFormElement) => {
    const r = await api(scoped('/api/events/' + form.dataset.register + '/registrations'), 'POST', { member_id: K.form(form).val('member_id') });
    await done(t('t.registered', { n: r.counts.registered }));
  }]);
  O.submit['partner-new'] = async (form: HTMLFormElement) => {
    const { val } = K.form(form);
    await api('/api/partners', 'POST', { name: val('name'), kind: val('kind'), source_url: val('source_url'), contact_permission: val('contact_permission') === 'yes' });
    await done(t('t.partnerAdded'));
  };
  O.change.partner = async (select: HTMLSelectElement) => {
    const ran = await K.run(async () => { await api('/api/partners/' + select.dataset.partner, 'PATCH', { stage: select.value }); toast(t('t.stageUpdated')); }, async (e: any) => { toast(K.errorText(e), true); await O.route(); });
    if (!ran) await O.route();
  };

  /* ── Members ── */
  const RULES = ['registered_unpurchased', 'first_purchase_no_second', 'inactive_14d', 'event_participant', 'marketing_opt_in'];
  O.pages.members = async (token: number) => {
    O.title(t('nav.members'));
    const [outreach, ...previews] = await Promise.all([
      api(scoped('/api/outreach')).catch(() => ({ items: [] })),
      ...RULES.map(rule => api(scoped('/api/segments/preview'), 'POST', { rule, store_id: state.storeId }).catch((e: any) => ({ error: e })))
    ]);
    if (token !== O.epoch) return;
    const tiles = ['registered_unpurchased', 'first_purchase_no_second', 'inactive_14d', 'marketing_opt_in'];
    O.view(`<div class="stats">${tiles.map(rule => { const p = previews[RULES.indexOf(rule)]; return `<div class="stat"><p class="stat-l">${esc(t('mb.rule.' + rule))}</p><p class="stat-v">${p.error ? '—' : esc(p.count)}</p><p class="stat-d">${esc(p.error ? K.errorText(p.error) : t(rule === 'marketing_opt_in' ? 'mb.consented' : 'mb.segmentSize'))}</p></div>`; }).join('')}</div>
<p class="notice">${esc(t('mb.notice'))}</p>
${can('outreach:create') ? `<section class="card"><p class="card-title">${esc(t('mb.add'))}</p><form id="member-add" class="fld-row">${fld(t('mb.code'), '<input name="code" required minlength="2" maxlength="40" autocomplete="off" pattern="[A-Za-z0-9][A-Za-z0-9_-]{1,39}">')}${fld(t('mb.name'), '<input name="name" maxlength="60" autocomplete="off">')}<div class="fld"><span>&nbsp;</span><button class="btn btn-primary">${esc(t('mb.addBtn'))}</button></div></form><p class="muted">${esc(t('mb.addHint'))}</p></section>` : ''}
<section class="card"><p class="card-title">${esc(t('mb.outreach'))}</p>${outreach.items.map((o: any) => `<div class="row"><div class="todo-b"><p class="row-title">${esc(o.template_id)} · ${esc(o.channel)}</p><p class="row-meta"><span>${esc(t('mb.holdout', { n: o.frequency_cap_days }))}</span><span>${esc(t('mb.quiet', { a: o.quiet_start_local, b: o.quiet_end_local }))}</span>${o.budget_minor ? `<span>${esc(t('cp.budget', { amount: K.money(Number(o.budget_minor)) }))}</span>` : ''}<span>${esc(K.ago(o.created_at))}</span></p><div class="chips">${!o.template_approved && ['draft', 'pending_approval'].includes(o.status) && can('outreach:approve') ? btn('outreach-template', t('mb.approveTemplate'), `data-id="${esc(o.id)}"`) : ''}${!o.template_approved ? `<span class="muted">${esc(t('mb.templatePending'))}</span>` : ''}${o.template_approved && ['draft', 'pending_approval'].includes(o.status) && can('outreach:create') ? btn('outreach-submit', t(can('outreach:approve') ? 'mb.approve' : 'mb.submit'), `data-id="${esc(o.id)}"`) : ''}${o.status === 'approved' && (can('outreach:dispatch') || can('member:export')) ? btn('outreach-export', t('mb.export'), `data-id="${esc(o.id)}"`) : ''}</div></div>${pill(o.status, ['approved', 'completed'], ['draft', 'pending_approval', 'queued'], ['blocked', 'cancelled'])}</div>`).join('') || `<p class="empty">${esc(t('mb.noOutreach'))}</p>`}
${can('outreach:create') ? `<details class="variant"><summary class="label">${esc(t('mb.new'))}</summary><form id="outreach-new"><div class="fld-row">${fld(t('mb.audience'), `<select name="rule">${RULES.map(r => `<option value="${r}">${esc(t('mb.rule.' + r))}</option>`).join('')}</select>`)}${fld(t('mb.channel'), `<select name="channel"><option value="manual">${esc(t('mb.channel.manual'))}</option><option value="whatsapp">WhatsApp</option><option value="sms">SMS</option><option value="email">Email</option></select>`)}${fld(t('mb.template'), '<input name="template_id" required maxlength="120" placeholder="exam-week-welcome-back">')}${fld(t('mb.holdoutPct'), '<input name="holdout" type="number" min="0" max="100" value="10">')}${fld(t('mb.quietFrom'), '<input name="quiet_start" type="time" value="21:00">')}${fld(t('mb.quietUntil'), '<input name="quiet_end" type="time" value="09:00">')}</div>${fld(t('mb.message'), '<textarea name="template_text" required maxlength="4000" rows="4"></textarea>')}${can('outreach:approve') ? `<label class="check"><input type="checkbox" name="template_approved">${esc(t('mb.templateApproved'))}</label>` : ''}<button class="btn btn-primary">${esc(t('mb.saveDraft'))}</button></form></details>` : ''}</section>`);
  };
  O.submit['outreach-new'] = async (form: HTMLFormElement) => {
    const { val } = K.form(form);
    const r = await api('/api/outreach/preview', 'POST', { store_id: state.storeId, rule: val('rule'), channel: val('channel'), template_id: val('template_id'), template_text: val('template_text'), template_approved: can('outreach:approve') && K.form(form).f.has('template_approved'), holdout_percent: Number(val('holdout')), quiet_start_local: val('quiet_start'), quiet_end_local: val('quiet_end') });
    await done(t('t.outreachSaved', { n: r.preview.count }));
  };
  O.click['outreach-template'] = async (b: HTMLElement) => { await api(scoped('/api/outreach/' + b.dataset.id), 'PATCH', { template_approved: true }); await done(t('t.templateApproved')); };
  O.click['outreach-submit'] = async (b: HTMLElement) => { const r = await api(scoped('/api/outreach/' + b.dataset.id + '/submit'), 'POST', {}); await done(t(r.approval?.status === 'pending_approval' ? 't.outreachSubmitted' : 't.outreachApproved')); };
  O.click['outreach-export'] = async (b: HTMLElement) => {
    const r = await api(scoped('/api/outreach/' + b.dataset.id + '/export'), 'POST', {});
    download('ADDA-outreach-' + b.dataset.id + '.json', r);
    toast(t('t.outreachExported', { a: r.items.length, b: r.blocked_count }));
  };

  /* ── Reviews (customer voice) ── */
  O.pages.reviews = async (token: number) => {
    O.title(t('nav.reviews'));
    const [feedback, cases] = await Promise.all([api(scoped('/api/feedback')), api(scoped('/api/support-cases')).catch(() => ({ items: [], tasks: [] }))]);
    if (token !== O.epoch) return;
    const caseOf = (id: string) => cases.items.find((c: any) => c.feedback_id === id);
    O.setCount('reviews', cases.items.filter((c: any) => !['resolved', 'closed'].includes(c.status)).length);
    const open = (cases.tasks || []).filter((x: any) => x.status === 'open');
    const followUps = `<section class="card"><p class="card-title">${esc(t('vc.tasks'))}</p>${open.map((x: any) => `<div class="row"><div class="todo-b"><p class="row-title">${esc(t('vc.taskDue', { kind: K.has('vc.kind.' + x.kind) ? t('vc.kind.' + x.kind) : x.kind, date: K.when(x.due_at, { month: 'short', day: 'numeric' }) }))}</p>${can('campaign:create') ? `<form class="fld-row" data-voicetask="${esc(x.id)}">${fld(t('vc.evidence'), `<input name="evidence" required maxlength="2000" placeholder="${esc(t('vc.evidencePh'))}">`)}<div class="fld"><span>&nbsp;</span><button class="btn btn-ghost btn-sm">${esc(t('vc.complete'))}</button></div></form>` : ''}</div>${pill(x.status, [], ['open', 'in_progress'])}</div>`).join('') || `<p class="empty">${esc(t('vc.noTasks'))}</p>`}</section>`;
    O.view(followUps + `<section class="card"><p class="card-title">${esc(t('vc.feedback'))}</p>${feedback.items.map((f: any) => { const c = caseOf(f.id); return `<div class="row"><div class="todo-b"><p class="row-title">${esc(f.evidence_excerpt)}</p><p class="row-meta"><span>${esc(K.has('vc.source.' + f.source) ? t('vc.source.' + f.source) : f.source)}</span><span>${esc(K.when(f.received_at))}</span>${(f.tags || []).length ? `<span>${esc(f.tags.join(', '))}</span>` : ''}${(f.risk_reasons || []).length ? `<span>${esc(f.risk_reasons.join(', '))}</span>` : ''}${c ? `<span>${esc(t('vc.case', { status: st(c.status), date: K.when(c.sla_due_at, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) }))}</span>` : ''}</p><div class="chips">${btn('voice-open', t('common.open'), `data-id="${esc(f.id)}"`)}</div><div id="voice-${esc(f.id)}"></div></div>${f.risk === 'urgent' ? `<span class="pill pill-fail">${esc(t('status.urgent'))}</span>` : pill(f.status, ['resolved', 'closed'], ['open', 'in_progress'], ['escalated'])}</div>`; }).join('') || `<p class="empty">${esc(t('vc.noFeedback'))}</p>`}
${can('campaign:create') ? `<details class="variant"><summary class="label">${esc(t('vc.log'))}</summary><form id="feedback-new"><div class="fld-row">${fld(t('vc.source'), `<select name="source">${['manual', 'google', 'facebook', 'whatsapp'].map(s => `<option value="${s}">${esc(t('vc.source.' + s))}</option>`).join('')}</select>`)}${fld(t('vc.sourceRef'), '<input name="source_ref" maxlength="2000">')}</div>${fld(t('vc.text'), '<textarea name="text" required maxlength="4000" rows="3"></textarea>')}<button class="btn btn-ghost">${esc(t('vc.saveClassify'))}</button></form></details>` : ''}</section>`);
  };
  O.click['voice-open'] = async (b: HTMLElement) => {
    const id = b.dataset.id!, box = document.getElementById('voice-' + id)!;
    const r = await api(scoped('/api/feedback/' + encodeURIComponent(id)));
    const c = r.case, replies = r.replies || [];
    box.innerHTML = `<div class="variant">${r.original_text ? `<p class="text">${esc(r.original_text)}</p>` : ''}
${replies.map((x: any) => `<div class="row"><div><p class="text">${esc(x.body)}</p><p class="row-meta"><span>${esc(x.channel)}</span><span>${esc(st(x.status))}</span></p></div><div class="chips">${x.status === 'draft' && can('campaign:create') ? btn('reply-step', t('vc.submit'), `data-step="submit" data-id="${esc(x.id)}"`) : ''}${x.status === 'pending_approval' && can('brand:approve') ? btn('reply-step', t('vc.approve'), `data-step="approve" data-id="${esc(x.id)}"`) : ''}${x.status === 'approved' && can('campaign:create') ? btn('reply-step', t('vc.execute'), `data-step="execute" data-id="${esc(x.id)}"`) : ''}</div></div>`).join('')}
${c && can('campaign:create') ? `<form class="fld" data-reply="${esc(c.id)}"><span>${esc(t('vc.replyDraft'))}</span><textarea name="body" required maxlength="2000" rows="3"></textarea><button class="btn btn-ghost btn-sm">${esc(t('vc.saveDraft'))}</button></form>
${!['resolved', 'closed'].includes(c.status) ? `<form class="fld" data-resolve="${esc(c.id)}"><span>${esc(t('vc.evidence'))}</span><input name="evidence" required maxlength="2000" placeholder="${esc(t('vc.evidencePh'))}"><button class="btn btn-ghost btn-sm">${esc(t('vc.resolve'))}</button></form>` : ''}` : ''}</div>`;
  };
  O.click['reply-step'] = async (b: HTMLElement) => { const r = await api(scoped('/api/reply-revisions/' + b.dataset.id + '/' + b.dataset.step), 'POST', {}); await done(b.dataset.step === 'execute' ? t('t.replyExecuted') : t('t.replyStep', { status: st(r.item.status) })); };
  O.submitPrefix.push(['reply', async (form: HTMLFormElement) => { await api(scoped('/api/support-cases/' + form.dataset.reply + '/replies'), 'POST', { body: K.form(form).val('body') }); await done(t('t.replySaved')); }]);
  O.submitPrefix.push(['resolve', async (form: HTMLFormElement) => { await api(scoped('/api/support-cases/' + form.dataset.resolve), 'PATCH', { status: 'resolved', evidence: K.form(form).val('evidence') }); await done(t('t.caseResolved')); }]);
  O.submitPrefix.push(['voicetask', async (form: HTMLFormElement) => { await api(scoped('/api/voice-tasks/' + form.dataset.voicetask + '/complete'), 'POST', { evidence: K.form(form).val('evidence') }); await done(t('t.voiceDone')); }]);
  O.submit['feedback-new'] = async (form: HTMLFormElement) => {
    const { val } = K.form(form);
    const r = await api('/api/feedback', 'POST', { store_id: state.storeId, source: val('source'), text: val('text'), ...(val('source_ref') ? { source_ref: val('source_ref') } : {}), received_at: new Date().toISOString() });
    await done(t(r.deduplicated ? 't.feedbackDup' : r.case ? 't.feedbackCase' : 't.feedbackSaved'));
  };
}
