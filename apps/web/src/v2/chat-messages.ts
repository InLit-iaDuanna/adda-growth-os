/** Conversation messages: user bubbles, Agent replies with their process map, draft cards, the daily
 * brief and in-thread tool notes. Pure renderers on K.o; chat-app owns state and events.
 * Serialized with Function#toString — self-contained, no imports. */
export function chatMessages(K: any): void {
  const { esc, t, has, can, state } = K;
  const O = K.o = K.o || { pages: {}, submit: {}, click: {}, change: {}, timers: [] as any[], submitPrefix: [] as any[] };
  O.tabs = O.tabs || {};
  // The daily-report rules emit fixed sentences; show them in the reader's language.
  const REPORT_TEXT: Record<string, string> = {
    '数据截止或完整性尚未确认，以下仅为待验证假设。': 'chat.brief.h.incomplete',
    '指标变化需要按来源和时间窗进一步验证，当前不推断因果。': 'chat.brief.h.verify',
    '复核白名单指标并记录下一步实验': 'chat.brief.a.review',
    '先确认 complete_through': 'chat.brief.g.complete',
    '不得导出联系人': 'chat.brief.g.noExport',
    '未经审批不发送': 'chat.brief.g.noSend'
  };
  const reportText = (text: string) => REPORT_TEXT[text] ? t(REPORT_TEXT[text]) : text;
  const who = (agent: boolean) => agent ? `<p class="who"><i aria-hidden="true"></i>${esc(t('chat.agent'))}</p>` : '';

  /** Escapes, keeps paragraphs, and marks the placeholders ([name] or {{name}}) the Agent used for missing facts. */
  const prose = (text: string) => String(text || '').split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>').replace(/\[[^\]\n]{1,40}\]|\{\{[^}\n]{1,40}\}\}/g, (m: string) => `<span class="ph">${m}</span>`)}</p>`).join('');

  function foot(trace: any[]) {
    const brand = trace.find(s => s.key === 'facts.brand'), draft = trace.find(s => s.key === 'agent.draft'), version = trace.find(s => s.key === 'commit.version');
    const rows: Array<[string, string]> = [];
    if (brand) rows.push([t('trace.foot.facts'), String(brand.detail?.facts ?? 0)]);
    if (draft?.detail?.engine) rows.push([t('trace.foot.engine'), t(draft.detail.engine === 'agent' ? 'trace.foot.agent' : 'trace.foot.template')]);
    if (version?.detail?.hash && !draft) rows.push([t('trace.foot.data'), '#' + version.detail.hash]);
    rows.push([t('trace.foot.send'), t('trace.foot.off')]);
    return rows;
  }

  function variants(id: string, data: any, live: boolean) {
    const list = data.variants || [];
    const pick = O.tabs[id] && list.some((v: any) => v.locale === O.tabs[id]) ? O.tabs[id] : (list.find((v: any) => v.locale === state.lang) || list[0])?.locale;
    const bn = list.some((v: any) => v.locale === 'bn' && v.review_status !== 'reviewed');
    const tabs = list.length > 1 ? `<div class="seg" role="tablist">${list.map((v: any) => `<button type="button" role="tab" data-action="draft-tab" data-msg="${esc(id)}" data-loc="${esc(v.locale)}" aria-selected="${v.locale === pick}">${esc(t('chat.loc.' + v.locale))}</button>`).join('')}${bn ? `<span class="bn">${esc(t('chat.draft.bn'))}</span>` : ''}</div>` : '';
    const body = list.map((v: any) => `<article class="var" lang="${esc(v.locale)}" data-loc="${esc(v.locale)}" ${v.locale === pick ? '' : 'hidden'}><h3>${esc(v.title)}</h3>${prose(v.caption)}<span class="cta">${esc(v.cta)}</span></article>`).join('');
    const need = (n: string) => has('task.need.' + n) ? t('task.need.' + n) : n;
    const missing = live && data.needs_input?.length ? `<p class="missing">${esc(t('chat.draft.missing'))}${data.needs_input.map((n: string) => `<span>${esc(need(n))}</span>`).join('')}</p>` : '';
    const notes = live && data.operator_notes_zh ? `<details class="notes"><summary>${esc(t('chat.draft.notes'))}</summary><p>${esc(data.operator_notes_zh)}</p></details>` : '';
    return tabs + body + missing + notes;
  }

  function actions(x: any) {
    const data = x.revision?.packageData;
    const bnPending = data?.variants.some((v: any) => v.locale === 'bn' && v.review_status !== 'reviewed');
    const intent = [...(x.publications || [])].reverse().find((p: any) => p.contentRevisionId === x.revision?.id);
    const list = [
      can('brand:approve') && !x.approvalValid && !x.factsChanged && !bnPending && !data?.needs_input?.length ? `<button class="btn btn-green" type="button" data-action="task-confirm">${esc(t('task.confirm'))}</button>` : '',
      can('campaign:create') && !x.approvalValid ? `<button class="btn btn-ghost" type="button" data-action="task-edit">${esc(t('task.edit'))}</button>` : '',
      bnPending && (can('brand:approve') || state.me?.role === 'LOCAL_REVIEWER') ? `<button class="btn btn-ghost" type="button" data-action="task-review-bn">${esc(t('task.bnApprove'))}</button>` : '',
      x.approvalValid ? `<button class="btn btn-green" type="button" data-action="task-download">${esc(t('task.download'))}</button><button class="btn btn-ghost" type="button" data-action="task-copy">${esc(t('task.copy'))}</button><button class="btn btn-ghost" type="button" data-action="task-copy-link">${esc(t('task.copyLink'))}</button>` : '',
      `<a class="btn btn-text" href="#task/${esc(x.id)}">${esc(t('chat.draft.details'))}</a>`
    ].join('');
    const publish = intent && x.approvalValid && can('campaign:create') ? `<form id="task-publish" class="inline-form"><input name="evidence_url" type="url" pattern="https?://.+" placeholder="${esc(t('task.pubUrl'))}" aria-label="${esc(t('task.pubUrl'))}" required><button class="btn btn-ghost">${esc(t('task.pubSubmit'))}</button></form>` : '';
    return `<div class="acts">${list}</div>${publish}`;
  }

  function taskMessage(m: any, live: boolean, lead: any[] = [], reply = '') {
    const x = m.task, run = m.run;
    const own = (x ? x.trace : run?.trace) || [];
    const trace = [...lead, ...own];
    const draftNo = (x ? x.version : run?.version) - 1;
    const map = O.mapHtml(trace, { id: m.id, version: draftNo, foot: foot(trace) });
    const ack = reply || (m.key && has(m.key) ? `<p class="say">${esc(t(m.key))}</p>` : '');
    if (run) {
      const data = run.revision?.packageData;
      return `${map}${ack}${data ? `<div class="draft old"><p class="ver">${esc(t('chat.draft.superseded', { v: draftNo }))}</p>${variants(m.id, data, false)}</div>` : ''}`;
    }
    if (!x) return ack;
    if (x.status === 'failed') {
      const failed = trace.find((s: any) => s.status === 'fail');
      return `${map}${ack}<div class="notice notice-err">${esc(t('chat.draft.failed', { step: t('trace.step.' + (failed?.key || 'agent.draft')) }))} ${esc(K.codeText(x.error || ''))}</div>${live && can('campaign:create') ? `<div class="acts"><button class="btn btn-ghost" type="button" data-action="chat-retry">${esc(t('chat.draft.retry'))}</button></div>` : ''}`;
    }
    const data = x.revision?.packageData;
    if (!data || ['queued', 'running'].includes(x.status)) return map + ack;
    const ver = x.approvalValid ? t('chat.draft.confirmed', { v: draftNo }) : t('chat.draft.version', { v: draftNo, time: K.when(x.updatedAt, { hour: '2-digit', minute: '2-digit' }) });
    return `${map}${ack}<div class="draft" ${live ? 'id="draft"' : ''}>${variants(m.id, data, live)}${live ? actions(x) : ''}<p class="ver">${esc(ver)}</p></div>`;
  }

  function metricValue(m: any) {
    if (m.value === null || m.value === undefined) return null;
    if (m.metricKey.endsWith('_minor')) return K.money(m.value);
    if (m.metricKey === 'identity_coverage') return K.pct(m.value);
    return String(m.value);
  }
  function briefMessage(m: any, embedded = false) {
    const r = m.report, ack = embedded ? '' : m.key && has(m.key) ? `<p class="say">${esc(t(m.key))}</p>` : '';
    const map = embedded ? '' : O.mapHtml(m.trace || [], { id: m.id, open: false, foot: foot(m.trace || []) });
    if (!r) return ack + map;
    const date = K.when(r.as_of, { month: 'long', day: 'numeric' }), weekday = K.when(r.as_of, { weekday: 'long' });
    const nums = (r.metrics || []).map((x: any) => {
      const value = metricValue(x), label = has('chat.brief.metric.' + x.metricKey) ? t('chat.brief.metric.' + x.metricKey) : x.metricKey;
      return `<div><small>${esc(label)}</small>${value === null ? `<b class="na">${esc(t('chat.brief.na'))}</b><em>${esc(t('chat.brief.missing'))}</em>` : `<b>${esc(value)}</b>${x.quality === 'verified' ? '' : `<em>${esc(t('chat.brief.provisional'))}</em>`}`}</div>`;
    }).join('');
    const hyp = (r.hypotheses || []).map((h: any) => `<li>${esc(reportText(h.text))}</li>`).join('');
    const todo = (m.tasks || []).slice(0, 3).map((x: any, i: number) => `<li><span class="prio ${i === 0 ? 'p1' : ''}">P${i + 1}</span><div><p>${esc(reportText(x.title))}</p><small>${(x.guardrails || []).map((g: string) => esc(reportText(g))).join(' · ')}</small>${x.status === 'done' ? `<small class="ok">✓ ${esc(t('chat.brief.done'))}</small>` : `<form class="inline-form" data-ctask="${esc(x.id)}"><input name="evidence" required maxlength="2000" placeholder="${esc(t('chat.brief.evidence'))}" aria-label="${esc(t('chat.brief.evidence'))}"><button class="btn btn-ghost btn-sm">${esc(t('chat.brief.done'))}</button></form>`}</div></li>`).join('');
    return `${ack}<div class="brief"><p class="date">${esc(date)}<span>${esc(weekday)}</span></p><div class="nums">${nums}</div>`
      + (hyp ? `<p class="label">${esc(t('chat.brief.hypotheses'))}</p><ul class="hyp">${hyp}</ul>` : '')
      + `<p class="label">${esc(t('chat.brief.todo'))}</p>${todo ? `<ul class="bt">${todo}</ul>` : `<p class="muted">${esc(t('chat.brief.none'))}</p>`}</div>${map}`;
  }

  const OP_ICON: Record<string, string> = { 'member.create': '👤', 'product.create': '＋', 'product.price': '¥', 'product.status': '⇅', 'ordering.set': '▦', 'simulator.start': '▶', 'simulator.stop': '■' };
  const money = (minor: unknown) => minor === null || minor === undefined ? '—' : K.money(Number(minor));
  /** One operation, described from its own resolved arguments — exactly what will change. */
  function opLine(op: any) {
    const a = op.args || {};
    let title = t('op.' + op.name), sub = '';
    if (op.name === 'member.create') sub = t('op.d.member', { code: a.code }) + (a.name ? ' · ' + a.name : '') + ' · ' + t('op.d.noConsent');
    if (op.name === 'product.create') { title = t('op.product.create.named', { name: a.product_name }); sub = money(a.price); }
    if (op.name === 'product.price') { title = t('op.product.price.named', { name: a.product_name }); sub = `<del>${esc(money(a.old_price))}</del> → <b>${esc(money(a.price))}</b>`; }
    if (op.name === 'product.status') { title = t(a.available ? 'op.product.list' : 'op.product.delist', { name: a.product_name }); sub = t(a.available ? 'op.d.listed' : 'op.d.delisted'); }
    if (op.name === 'ordering.set') { title = t(a.enabled ? 'op.ordering.on' : 'op.ordering.off'); sub = a.note ? String(a.note) : t(a.enabled ? 'op.d.orderingOn' : 'op.d.orderingOff'); }
    if (op.name === 'simulator.start') sub = [has('sim.scenario.' + a.scenario) ? t('sim.scenario.' + a.scenario) : a.scenario, a.speed ? '×' + a.speed : ''].filter(Boolean).join(' · ');
    const safeSub = op.name === 'product.price' ? sub : esc(sub);
    return `<li><span class="op-ic" aria-hidden="true">${esc(OP_ICON[op.name] || '•')}</span><div><b>${esc(title)}</b>${safeSub ? `<small>${safeSub}</small>` : ''}</div></li>`;
  }
  /** The card on which the owner confirms or cancels what the Agent proposed. */
  function proposalCard(p: any, live: boolean) {
    const ops = `<ul>${p.ops.map(opLine).join('')}</ul>`;
    if (p.status === 'pending') {
      const mins = Math.max(1, Math.round((Date.parse(p.expiresAt) - Date.now()) / 60000));
      return `<div class="confirm is-pending" data-proposal="${esc(p.id)}"><p class="confirm-h"><span class="tag">${esc(t('op.needConfirm'))}</span><b>${esc(t('op.title', { n: p.ops.length }))}</b><span class="ttl">${esc(t('op.expires', { n: mins }))}</span></p>${ops}`
        + `<div class="confirm-a"><span class="note">${esc(t('op.note'))}</span>${live ? `<button class="btn btn-ghost btn-sm" type="button" data-action="proposal-cancel" data-id="${esc(p.id)}">${esc(t('op.cancel'))}</button><button class="btn btn-primary btn-sm" type="button" data-action="proposal-confirm" data-id="${esc(p.id)}" data-hash="${esc(p.hash)}">${esc(t('op.confirm'))}</button>` : ''}</div></div>`;
    }
    const when = p.decidedAt ? K.when(p.decidedAt, { hour: '2-digit', minute: '2-digit' }) : '';
    const result = p.status === 'confirmed' ? `<p class="confirm-r ok">✓ ${esc(t('op.done', { time: when }))}</p>`
      : p.status === 'cancelled' ? `<p class="confirm-r">${esc(t('op.cancelled', { time: when }))}</p>`
      : `<p class="confirm-r bad">${esc(t('op.failed', { reason: K.codeText(p.error || 'proposal_expired') }))}</p>`;
    return `<div class="confirm is-${esc(p.status)}"><p class="confirm-h"><b>${esc(t('op.title', { n: p.ops.length }))}</b></p>${ops}${result}</div>`;
  }

  /** An Agent turn: one status line (expandable to its steps), its reply, then whatever it decided to do. */
  function turnMessage(m: any, live: boolean) {
    const turn = m.turn || {}, trace = m.trace || [];
    const reply = m.text ? `<div class="say reply">${prose(m.text).replace(/\*\*([^*\n]{1,200})\*\*/g, '<strong>$1</strong>')}</div>` : '';
    const unverified = turn.unverified?.length ? `<p class="unverified">${esc(t('chat.unverified', { list: turn.unverified.join(', ') }))}</p>` : '';
    if (turn.status === 'failed') {
      return `${O.mapHtml(trace, { id: m.id, open: true })}<div class="notice notice-err">${esc(K.codeText(turn.error || 'agent_turn_failed'))}</div>${live ? `<div class="acts"><button class="btn btn-ghost btn-sm" type="button" data-action="turn-retry" data-msg="${esc(m.id)}">${esc(t('chat.draft.retry'))}</button></div>` : ''}`;
    }
    if (m.task || m.run) return taskMessage(m, live, trace, reply + unverified);
    const done = turn.status === 'done';
    const map = O.mapHtml(trace, { id: m.id, foot: done ? [[t('trace.foot.engine'), t(turn.engine === 'rules' ? 'trace.engine.rules' : 'trace.engine.agent')]] : [] });
    const tool = m.ref?.tool && !document.body.classList.contains('ws-classic') ? `<p class="say"><button class="btn btn-ghost btn-sm" type="button" data-action="tool-open" data-tool="${esc(m.ref.tool)}">${esc(t('chat.toolOpen', { tool: t('chat.tool.' + m.ref.tool) }))}</button></p>` : '';
    const rejected = turn.rejected?.length ? `<p class="rejected">${esc(t('op.rejected', { list: turn.rejected.map((r: any) => t('op.' + r.name) + '：' + K.codeText(r.error)).join('；') }))}</p>` : '';
    const proposal = m.proposal ? proposalCard(m.proposal, true) : '';
    const brief = m.report ? briefMessage(m, true) : '';
    return map + reply + unverified + proposal + rejected + tool + brief;
  }

  /** `live` marks the latest generation of the thread's task — the only one with actions. */
  O.msgHtml = (m: any, live: boolean) => {
    if (m.role === 'user') return `<div class="msg user" data-id="${esc(m.id)}"><p>${esc(m.text)}</p></div>`;
    let body = '';
    if (m.kind === 'turn') body = turnMessage(m, live);
    else if (m.kind === 'task') body = taskMessage(m, live);
    else if (m.kind === 'brief') body = briefMessage(m);
    else if (m.kind === 'tool') { const name = t('chat.tool.' + m.ref.tool); body = `<p class="say">${esc(t('chat.toolOpened', { tool: name }))} <button class="btn-text" type="button" data-action="tool-open" data-tool="${esc(m.ref.tool)}">${esc(t('chat.toolReopen'))}</button></p>`; }
    else body = `<p class="say">${esc(m.key && has(m.key) ? t(m.key, m.params || {}) : m.text)}</p>`;
    return `<section class="msg agent${m.turn && ['queued', 'running'].includes(m.turn.status) ? ' is-thinking' : ''}" data-id="${esc(m.id)}" ${m.task ? `data-task="${esc(m.task.id)}"` : ''}>${who(true)}${body}</section>`;
  };

  O.welcomeHtml = () => `<section class="welcome"><span class="mark" aria-hidden="true"></span><h2>${esc(t('chat.welcome'))}</h2><p>${esc(t('chat.welcomeSub'))}</p></section>`;
}
