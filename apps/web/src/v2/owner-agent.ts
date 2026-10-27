/** Owner pieces around the Agent: customer QR ordering (switch, pickup note, QR codes), the Agent's memory (what
 * it remembers about the store and about you — add or make it forget), and the operation log (every decision:
 * who, what, when, and whether the Agent proposed it). Serialized with Function#toString — self-contained. */
export function ownerAgent(K: any): void {
  const { esc, t, api, scoped, can, toast, state } = K;
  const O = K.o;

  /** QR ordering: the switch and pickup note, with the codes to print for tables and the counter. */
  O.orderingHtml = (v: any) => {
    const edit = can('settings:manage');
    const qr = (svg: string, url: string, label: string) => `<figure class="qr"><div class="qr-img">${svg}</div><figcaption><b>${esc(label)}</b><code>${esc(url)}</code><button type="button" class="btn btn-text btn-sm" data-action="copy-url" data-url="${esc(url)}">${esc(t('ord.copy'))}</button></figcaption></figure>`;
    return `<section class="card" id="ordering"><div class="card-head"><p class="card-title">${esc(t('ord.title'))}</p><span class="pill ${v.enabled ? 'pill-ok' : 'pill-idle'}">${esc(t(v.enabled ? 'ord.on' : 'ord.off'))}</span></div><p class="muted">${esc(t('ord.hint'))}</p>
${edit ? `<form id="ordering-form" class="ord-form"><label class="check"><input type="checkbox" name="enabled" ${v.enabled ? 'checked' : ''}>${esc(t('ord.enable'))}</label><label class="fld"><span>${esc(t('ord.note'))}</span><input name="note" maxlength="200" value="${esc(v.note || '')}" placeholder="${esc(t('ord.notePh'))}"></label><button class="btn btn-primary btn-sm">${esc(t('common.save'))}</button></form>` : ''}
<div class="qrs">${qr(v.qr, v.url, t('ord.qrOrder'))}${qr(v.joinQr, v.joinUrl, t('ord.qrJoin'))}</div></section>`;
  };
  O.submit['ordering-form'] = async (form: HTMLFormElement) => {
    const { f, val } = K.form(form);
    await api('/api/store-ops', 'POST', { store_id: state.storeId, op: 'ordering.set', args: { enabled: f.has('enabled'), note: val('note') } });
    state.dirty = false; await O.route(); toast(t('ord.saved'));
  };
  O.click['copy-url'] = async (b: HTMLElement) => { await K.copyText(b.dataset.url!); toast(t('ord.copied')); };

  /** The Agent's long-term memory, in two blocks: the store's (shared) and yours. */
  O.memoryHtml = (items: any[]) => {
    const block = (scope: string) => {
      const list = items.filter(m => m.scope === scope);
      return `<div class="mem-block"><p class="label">${esc(t('mem.' + scope))}</p>${list.length ? `<ul class="mem">${list.map(m => `<li><span class="mem-k">${esc(t('mem.kind.' + m.kind))}</span><p>${esc(m.text)}<small>${esc(t(m.source === 'agent' ? 'mem.fromAgent' : 'mem.fromYou'))} · ${esc(K.when(m.updatedAt, { month: 'short', day: 'numeric' }))}</small></p>${scope === 'person' || can('settings:manage') ? `<button type="button" class="btn btn-text btn-sm" data-action="mem-forget" data-id="${esc(m.id)}">${esc(t('mem.forget'))}</button>` : ''}</li>`).join('')}</ul>` : `<p class="faint mem-empty">${esc(t('mem.none'))}</p>`}</div>`;
    };
    return `<section class="card" id="memory"><p class="card-title">${esc(t('mem.title'))}</p><p class="muted">${esc(t('mem.hint'))}</p>${block('store')}${block('person')}
<form id="mem-add" class="mem-add"><select name="scope" aria-label="${esc(t('mem.scope'))}">${can('settings:manage') ? `<option value="store">${esc(t('mem.store'))}</option>` : ''}<option value="person">${esc(t('mem.person'))}</option></select><select name="kind" aria-label="${esc(t('mem.kindLabel'))}">${['instruction', 'preference', 'fact'].map(k => `<option value="${k}">${esc(t('mem.kind.' + k))}</option>`).join('')}</select><input name="text" required minlength="2" maxlength="200" placeholder="${esc(t('mem.addPh'))}" aria-label="${esc(t('mem.add'))}"><button class="btn btn-ghost btn-sm">${esc(t('mem.add'))}</button></form></section>`;
  };
  O.submit['mem-add'] = async (form: HTMLFormElement) => {
    const { val } = K.form(form);
    await api('/api/assistant/memory', 'POST', { store_id: state.storeId, scope: val('scope'), kind: val('kind'), text: val('text') });
    state.dirty = false; await O.route(); toast(t('mem.added'));
  };
  O.click['mem-forget'] = async (b: HTMLElement) => {
    await api('/api/assistant/memory/' + encodeURIComponent(b.dataset.id!) + '/forget', 'POST', { store_id: state.storeId });
    await O.route(); toast(t('mem.forgotten'));
  };

  /** Operation log: every decision, newest first; Agent-proposed changes are marked. */
  O.auditHtml = (items: any[], filter: string) => {
    const action = (a: string) => K.has('audit.' + a) ? t('audit.' + a) : a;
    const meta = (m: any) => [m.code && t('audit.m.code', { code: m.code }), m.name, m.price_minor !== undefined && K.money(m.price_minor), m.customer_order && t('audit.m.order', { code: m.customer_order }), m.amount_minor !== undefined && K.money(m.amount_minor), m.title, m.error && K.codeText(m.error)].filter(Boolean).join(' · ');
    const rows = items.map(e => `<li class="log${e.meta.via === 'agent' || e.action.startsWith('agent.') ? ' is-agent' : ''}"><time>${esc(K.when(e.createdAt, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }))}</time><div><b>${esc(action(e.action))}</b>${meta(e.meta) ? `<small>${esc(meta(e.meta))}</small>` : ''}</div><span class="by">${esc(e.actor)}${e.meta.via === 'agent' ? ` <span class="tag agent">${esc(t('audit.viaAgent'))}</span>` : ''}</span></li>`).join('');
    return `<section class="card" id="audit"><div class="card-head"><p class="card-title">${esc(t('audit.title'))}</p><div class="tabs" role="tablist">${['all', 'agent'].map(f => `<button type="button" class="tab" role="tab" aria-selected="${f === filter}" data-action="audit-filter" data-filter="${f}">${esc(t('audit.f.' + f))}</button>`).join('')}</div></div><p class="muted">${esc(t('audit.hint'))}</p>${rows ? `<ol class="logs">${rows}</ol>` : `<p class="empty">${esc(t('audit.none'))}</p>`}</section>`;
  };
  O.click['audit-filter'] = async (b: HTMLElement) => {
    O.auditFilter = b.dataset.filter;
    const r = await api(scoped('/api/audit' + (O.auditFilter === 'agent' ? '?filter=agent' : '')));
    const box = document.getElementById('audit'); if (box) box.outerHTML = O.auditHtml(r.items, O.auditFilter);
  };

  /** Members added by hand go through the same operation (and log) as the Agent's. */
  O.submit['member-add'] = async (form: HTMLFormElement) => {
    const { val } = K.form(form);
    await api('/api/store-ops', 'POST', { store_id: state.storeId, op: 'member.create', args: { code: val('code'), name: val('name') } });
    state.dirty = false; await O.route(); toast(t('mem.memberAdded'));
  };
  O.click['product-status'] = async (b: HTMLElement) => {
    await api('/api/store-ops', 'POST', { store_id: state.storeId, op: 'product.status', args: { product_id: b.dataset.id, available: b.dataset.to === 'on' } });
    await O.reloadProfile(); await O.route(); toast(t(b.dataset.to === 'on' ? 'set.listed' : 'set.delisted'));
  };
}
