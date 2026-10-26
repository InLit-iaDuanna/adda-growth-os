/** Owner workspace — Metrics (observed data, attribution, POS imports) and Settings
 * (store profile, menu prices, brand facts, model connection). */
export function ownerData(K: any): void {
  const { esc, t, api, scoped, can, toast, state } = K;
  const O = K.o;
  const QUALITY: Record<string, string> = { verified: 'pill-ok', provisional: 'pill-run', missing: 'pill-fail' };
  const status = (s: string) => K.has('status.' + s) ? t('status.' + s) : s;

  function value(item: any) {
    if (item.value === null || item.value === undefined) return '—';
    if (item.unit === 'minor_units') return esc(K.money(item.value));
    if (item.unit === 'ratio') return esc(K.pct(item.value));
    return esc(item.value);
  }

  O.pages.metrics = async (token: number) => {
    O.title(t('nav.metrics'));
    const [metrics, imports, campaigns] = await Promise.all([
      api(scoped('/api/metrics')).catch((e: any) => ({ error: e })),
      can('brand:read') ? api(scoped('/api/imports')).catch(() => ({ items: [] })) : Promise.resolve({ items: [] }),
      api(scoped('/api/campaigns')).catch(() => ({ items: [] }))
    ]);
    if (token !== O.epoch) return;
    const items = (metrics.items || []).filter((m: any) => !String(m.metric_key).startsWith('primary_attributed_revenue_minor:'));
    const attributed = Object.entries(metrics.summary?.primary_attributed_revenue_minor || {});
    const name = (id: string) => campaigns.items.find((c: any) => c.id === id)?.name || (id === 'unknown' ? t('met.unattributed') : id);
    const sources = [...new Set((metrics.summary?.source_coverage || metrics.source_coverage || []).map((v: any) => v.source).filter(Boolean))] as string[];
    O.view(`${metrics.error ? `<p class="notice notice-err">${esc(K.errorText(metrics.error))}</p>` : O.statsHtml(metrics)}
<p class="notice">${esc(t('met.notice'))}</p>
<section class="card"><p class="card-title">${esc(t('met.all'))}</p>${items.length ? `<table><thead><tr><th>${esc(t('met.col.metric'))}</th><th>${esc(t('met.col.value'))}</th><th>${esc(t('met.col.basis'))}</th><th>${esc(t('met.col.quality'))}</th><th>${esc(t('met.col.complete'))}</th></tr></thead><tbody>${items.map((m: any) => `<tr><td class="mono">${esc(m.metric_key)}</td><td>${value(m)}</td><td class="muted">${m.denominator !== null && m.denominator !== undefined ? esc(m.numerator) + ' / ' + esc(m.denominator) : '—'}</td><td><span class="pill ${QUALITY[m.quality] || 'pill-idle'}">${esc(status(m.quality))}</span></td><td class="muted">${esc(K.when(m.complete_through))}</td></tr>`).join('')}</tbody></table>` : `<p class="empty">${esc(K.has('ov.miss.' + metrics.missing_reason) ? t('ov.miss.' + metrics.missing_reason) : t('met.noData'))}</p>`}</section>
${attributed.length ? `<section class="card"><p class="card-title">${esc(t('met.attr'))}</p><table><tbody>${attributed.map(([id, minor]) => `<tr><td>${esc(name(id))}</td><td>${esc(K.money(minor as number))}</td></tr>`).join('')}</tbody></table><p class="muted">${esc(t('met.attrNote'))}</p></section>` : ''}
${can('import:write') ? `<section class="card"><p class="card-title">${esc(t('met.import'))}</p><p class="muted">${esc(t('met.importHint'))}</p><form id="csv-simple"><div class="fld-row"><label class="fld"><span>${esc(t('met.source'))}</span><select name="source">${(sources.length ? sources : ['manual_csv']).map(s => `<option value="${esc(s)}">${esc(s === 'manual_csv' ? t('met.sourceDefault') : s)}</option>`).join('')}</select></label><label class="fld"><span>${esc(t('met.file'))}</span><input type="file" accept=".csv,text/csv" data-fill="csv-simple-content"></label></div><label class="fld"><span>${esc(t('met.paste'))}</span><textarea name="content" id="csv-simple-content" required placeholder="order_id,paid_at,amount"></textarea></label><button class="btn btn-primary">${esc(t('met.preview'))}</button></form><div id="csv-simple-preview"></div></section>
<details class="card"><summary class="card-title">${esc(t('met.adv'))}</summary><form id="csv-advanced"><div class="fld-row"><label class="fld"><span>${esc(t('met.kind'))}</span><select name="kind">${['orders', 'refunds', 'members'].map(k => `<option value="${k}">${esc(t('met.kind.' + k))}</option>`).join('')}</select></label><label class="fld"><span>${esc(t('met.source'))}</span><input name="source" value="manual_csv" required></label><label class="fld"><span>${esc(t('met.completeThrough'))}</span><input name="complete_through" placeholder="2026-10-27T23:59:59+06:00"></label><label class="fld"><span>${esc(t('met.file'))}</span><input type="file" accept=".csv,text/csv" data-fill="csv-advanced-content"></label></div><label class="fld"><span>CSV</span><textarea name="content" id="csv-advanced-content" required placeholder="tenant_id,store_id,source,external_order_id,paid_at,currency,amount_paid_minor,status"></textarea></label><button class="btn btn-ghost">${esc(t('met.preview'))}</button></form><div id="csv-advanced-preview"></div></details>` : ''}
<section class="card"><p class="card-title">${esc(t('met.history'))}</p>${imports.items.length ? imports.items.slice(0, 12).map((i: any) => `<div class="row"><div><p class="row-title">${esc(K.has('met.kind.' + i.kind) ? t('met.kind.' + i.kind) : i.kind)} · ${esc(i.source)}${i.file_name ? ' · ' + esc(i.file_name) : ''}</p><p class="row-meta"><span>${esc(t('met.validCount', { a: i.valid_row_count, b: i.row_count }))}</span>${i.error_count ? `<span>${esc(t('met.errCount', { n: i.error_count }))}</span>` : ''}<span>${esc(K.when(i.committed_at || i.created_at))}</span></p></div><span class="pill ${i.status === 'committed' ? 'pill-ok' : 'pill-idle'}">${esc(status(i.status))}</span></div>`).join('') : `<p class="empty">${esc(t('met.noImports'))}</p>`}</section>`);
  };

  O.submit['csv-simple'] = async (form: HTMLFormElement) => {
    const { val } = K.form(form), box = document.getElementById('csv-simple-preview')!;
    try {
      const p = O.preview = await api('/api/assistant/orders/preview', 'POST', { store_id: state.storeId, source: val('source'), content: val('content') });
      box.innerHTML = `<div class="variant"><p class="card-title">${esc(t('met.previewTitle', { n: p.rows.length, total: K.money(p.totalMinor) }))}</p><table><thead><tr><th>${esc(t('met.col.row'))}</th><th>${esc(t('met.col.order'))}</th><th>${esc(t('met.col.paid'))}</th><th>${esc(t('met.col.amount'))}</th></tr></thead><tbody>${p.rows.map((r: any) => `<tr><td>${r.row}</td><td class="mono">${esc(r.orderId)}</td><td>${esc(K.when(r.paidAt))}</td><td>${esc(K.money(r.amountMinor))}</td></tr>`).join('')}</tbody></table>${p.errors.length ? `<p class="notice notice-err">${esc(t('met.previewErr'))}</p>` : `<button class="btn btn-primary" data-action="csv-commit">${esc(t('met.commit'))}</button>`}</div>`;
    } catch (e: any) {
      if (e?.data?.rows) { box.innerHTML = `<div class="notice notice-err">${e.data.rows.filter((r: any) => r.errors?.length).map((r: any) => esc(t('met.rowErr', { row: r.row, id: r.orderId, errors: r.errors.map(K.codeText).join('; ') }))).join('<br>')}</div>`; return; }
      throw e;
    }
  };
  O.click['csv-commit'] = async () => {
    const r = await api('/api/imports/' + O.preview.importId + '/commit', 'POST', {});
    O.preview = null; state.dirty = false; await O.route();
    toast(t('met.imported', { a: r.reconciliation.inserted, b: r.reconciliation.deduplicated }));
  };
  O.submit['csv-advanced'] = async (form: HTMLFormElement) => {
    const { val } = K.form(form), box = document.getElementById('csv-advanced-preview')!;
    const r = await api('/api/imports/preview', 'POST', { store_id: state.storeId, kind: val('kind'), source: val('source'), content: val('content'), ...(val('complete_through') ? { complete_through: val('complete_through') } : {}) });
    O.advanced = r.import;
    const pv = r.preview;
    box.innerHTML = `<div class="variant"><p class="card-title">${esc(t('met.advValid', { a: pv.valid_row_count, b: pv.row_count }) + (r.idempotent_replay ? t('met.advReplay') : ''))}</p>${pv.errors.length ? `<div class="notice notice-err">${pv.errors.slice(0, 20).map((e: any) => esc(t('met.advRowErr', { row: e.row_number, message: K.has('err.' + e.code) ? t('err.' + e.code) : e.message || e.code }))).join('<br>')}</div>` : ''}${pv.valid_row_count ? `<button class="btn btn-primary" data-action="csv-advanced-commit">${esc(t('met.advCommit'))}</button>` : ''}</div>`;
  };
  O.click['csv-advanced-commit'] = async () => {
    const r = await api('/api/imports/' + O.advanced.id + '/commit', 'POST', {});
    state.dirty = false; await O.route();
    const rec = r.reconciliation;
    toast(t('met.advDone', { a: rec.inserted ?? 0, b: rec.deduplicated ?? 0, c: rec.corrections ?? 0 }));
  };
}

export function ownerSettings(K: any): void {
  const { esc, t, api, scoped, can, toast, state } = K;
  const O = K.o;

  O.pages.settings = async (token: number) => {
    O.title(t('nav.settings'));
    const [brand, model] = await Promise.all([
      api(scoped('/api/brand/overview')).catch(() => null),
      can('settings:manage') ? api(scoped('/api/assistant/model')) : Promise.resolve(null)
    ]);
    if (token !== O.epoch) return;
    O.settings = model || O.settings;
    const p = O.profile, facts = p.brand?.facts || [];
    const pending = (brand?.revisions || []).filter((r: any) => r.status !== 'approved' && r.status !== 'superseded');
    const editStore = can('settings:manage') && can('brand:approve'), editMenu = can('product:write') && can('brand:approve');
    const opt = (v: string, key: string, current: string) => `<option value="${v}" ${v === current ? 'selected' : ''}>${esc(t(key))}</option>`;
    O.view(`<section class="card"><p class="card-title">${esc(t('set.store'))}</p>${editStore ? `<form id="store-form"><div class="fld-row"><label class="fld"><span>${esc(t('set.name'))}</span><input name="name" value="${esc(p.store.name)}" required maxlength="120"></label><label class="fld"><span>${esc(t('set.currency'))}</span><select name="currency">${['BDT', 'CNY', 'USD', 'EUR', 'GBP'].map(c => `<option ${c === p.store.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></label></div><label class="fld"><span>${esc(t('set.timezone'))}</span><input name="timezone" value="${esc(p.store.timezone)}" required></label><label class="fld"><span>${esc(t('set.description'))}</span><textarea name="description" maxlength="4000">${esc(facts.find((f: any) => f.key === 'description')?.value || '')}</textarea></label><button class="btn btn-primary">${esc(t('set.saveConfirm'))}</button></form>` : `<p>${esc(p.store.name)} · ${esc(p.store.currency)} · ${esc(p.store.timezone)}</p><p class="muted">${esc(t('set.ownerOnly'))}</p>`}</section>
<section class="card"><p class="card-title">${esc(t('set.menu'))}</p>${p.products.map((x: any) => `<form class="row" data-product="${esc(x.id)}"><div class="fld-row"><label class="fld"><span>${esc(t('set.product'))}</span><input name="name" value="${esc(x.names.en || Object.values(x.names)[0])}" required ${editMenu ? '' : 'readonly'}></label><label class="fld"><span>${esc(t('set.price', { currency: p.store.currency }))}</span><input name="price" inputmode="decimal" value="${x.price?.amountMinor !== null && x.price?.amountMinor !== undefined ? (x.price.amountMinor / 100).toFixed(2) : ''}" required ${editMenu ? '' : 'readonly'}></label></div>${editMenu ? `<button class="btn btn-ghost btn-sm">${esc(t('set.confirmPrice'))}</button>` : `<span class="pill ${x.price?.status === 'approved' ? 'pill-ok' : 'pill-idle'}">${esc(x.price?.status ? (K.has('status.' + x.price.status) ? t('status.' + x.price.status) : x.price.status) : t('set.noPrice'))}</span>`}</form>`).join('') || `<p class="empty">${esc(t('set.noProducts'))}</p>`}${editMenu ? `<details class="variant"><summary class="label">${esc(t('set.addProduct'))}</summary><form id="product-add"><div class="fld-row"><label class="fld"><span>${esc(t('set.product'))}</span><input name="name" required maxlength="120"></label><label class="fld"><span>${esc(t('set.price', { currency: p.store.currency }))}</span><input name="price" inputmode="decimal" placeholder="18.90" required></label></div><button class="btn btn-ghost">${esc(t('set.addConfirm'))}</button></form></details>` : ''}</section>
${brand ? `<section class="card"><p class="card-title">${esc(t('set.facts'))}</p>${(brand.facts || []).length ? `<table><tbody>${brand.facts.map((f: any) => `<tr><td class="mono">${esc(f.key)}</td><td>${esc(f.value)}</td></tr>`).join('')}</tbody></table>` : `<p class="empty">${esc(t('set.noFacts'))}</p>`}
${pending.length ? `<div class="variant"><p class="label">${esc(t('set.pending'))}</p>${pending.map((r: any) => `<div class="row"><div><p class="row-title">${esc(t('set.revision', { v: r.version, status: K.has('status.' + r.status) ? t('status.' + r.status) : r.status }))}</p><p class="row-meta"><span>${esc(K.when(r.created_at))}</span>${(r.conflict_keys || []).length ? `<span>${esc(t('set.conflicts', { list: r.conflict_keys.join(', ') }))}</span>` : ''}</p></div>${can('brand:approve') ? `<button class="btn btn-ghost btn-sm" data-action="brand-approve" data-id="${esc(r.id)}">${esc(t('set.approve'))}</button>` : ''}</div>`).join('')}</div>` : ''}
${can('brand:write') ? `<details class="variant"><summary class="label">${esc(t('set.addSource'))}</summary><form id="brand-doc"><div class="fld-row"><label class="fld"><span>${esc(t('set.format'))}</span><select name="source_type">${['form', 'markdown', 'txt'].map(v => opt(v, 'set.format.' + v, 'form')).join('')}</select></label><label class="fld"><span>${esc(t('set.sourceLabel'))}</span><input name="source_label" maxlength="160" placeholder="${esc(t('set.sourceLabelPh'))}"></label></div><label class="fld"><span>${esc(t('set.content'))}</span><textarea name="content" required rows="6" placeholder="brand_name: ADDA&#10;slogan: Good Drinks, Better Adda"></textarea></label><button class="btn btn-ghost">${esc(t('set.submitSource'))}</button></form></details>` : ''}</section>` : ''}
${brand ? `<section class="card"><p class="card-title">${esc(t('set.assets'))}</p>${(brand.assets || []).length ? brand.assets.map((x: any) => `<div class="row"><div><p class="row-title mono">${esc(x.storage_key)}</p><p class="row-meta">${(x.allowed_uses || []).map((u: string) => `<span>${esc(K.has('set.use.' + u) ? t('set.use.' + u) : u)}</span>`).join('')}${x.expires_at ? `<span>${esc(K.when(x.expires_at, { dateStyle: 'medium' }))}</span>` : ''}</p></div><span class="pill ${x.rights_status === 'approved' ? 'pill-ok' : x.rights_status === 'unknown' ? 'pill-idle' : 'pill-fail'}">${esc(K.has('set.rights.' + x.rights_status) ? t('set.rights.' + x.rights_status) : x.rights_status)}</span></div>`).join('') : `<p class="empty">${esc(t('set.noAssets'))}</p>`}
${can('asset:write') ? `<details class="variant"><summary class="label">${esc(t('set.addAsset'))}</summary><form id="asset-add"><div class="fld-row"><label class="fld"><span>${esc(t('set.storageKey'))}</span><input name="storage_key" required maxlength="500"></label><label class="fld"><span>${esc(t('set.checksum'))}</span><input name="checksum" required maxlength="200"></label><label class="fld"><span>${esc(t('set.rights'))}</span><select name="rights_status">${['unknown', ...(can('brand:approve') ? ['approved'] : []), 'expired', 'rejected'].map(v => opt(v, 'set.rights.' + v, 'unknown')).join('')}</select></label><label class="fld"><span>${esc(t('set.expires'))}</span><input name="expires_at" type="date"></label></div><p class="label">${esc(t('set.uses'))}</p><div class="chips">${['organic_social', 'paid_ads', 'in_store'].map(u => `<label class="check"><input type="checkbox" name="allowed_uses" value="${u}">${esc(t('set.use.' + u))}</label>`).join('')}</div><button class="btn btn-ghost">${esc(t('set.addAsset'))}</button></form></details>` : ''}</section>` : ''}
${model ? `<section class="card"><p class="card-title">${esc(t('set.model'))}</p><p class="muted">${esc(t('set.modelNote'))}</p><form id="model-form"><div class="fld-row"><label class="fld"><span>${esc(t('set.mode'))}</span><select name="mode">${opt('template', 'set.mode.template', model.mode)}${opt('compatible', 'set.mode.compatible', model.mode)}${model.codebuddyAvailable ? opt('codebuddy', 'set.mode.codebuddy', model.mode) : ''}</select></label><label class="fld"><span>${esc(t('set.modelName'))}</span><input name="model" value="${esc(model.model)}"></label></div><label class="fld"><span>${esc(t('set.baseUrl'))}</span><input name="baseUrl" type="url" placeholder="https://host/v1" value="${esc(model.baseUrl)}"></label><label class="fld"><span>${esc(t('set.key'))}</span><input name="apiKey" type="password" autocomplete="new-password" placeholder="${esc(t(model.keyConfigured ? 'set.keySaved' : 'set.keyEnter'))}"></label><label class="check"><input name="clearKey" type="checkbox">${esc(t('set.clearKey'))}</label><details class="variant"><summary class="label">${esc(t('set.advanced'))}</summary><div class="fld-row"><label class="fld"><span>${esc(t('set.maxTokens'))}</span><input name="maxTokens" type="number" min="128" max="16384" value="${esc(model.maxTokens || 2048)}"></label><label class="fld"><span>${esc(t('set.timeout'))}</span><input name="timeout" type="number" min="1" max="180" value="${esc((model.timeoutMs || 60000) / 1000)}"></label><label class="fld"><span>${esc(t('set.tokenField'))}</span><select name="tokenField"><option ${model.tokenField === 'max_tokens' ? 'selected' : ''}>max_tokens</option><option ${model.tokenField === 'max_completion_tokens' ? 'selected' : ''}>max_completion_tokens</option></select></label></div></details><div class="chips"><button class="btn btn-primary">${esc(t('common.save'))}</button><button type="button" class="btn btn-ghost" data-action="model-test">${esc(t('set.test'))}</button></div><p id="model-test-result" class="muted"></p></form></section>` : ''}`);
  };

  O.submit['store-form'] = async (form: HTMLFormElement) => {
    const { val } = K.form(form);
    await api('/api/assistant/store', 'POST', { store_id: state.storeId, name: val('name'), currency: val('currency'), timezone: val('timezone'), description: val('description') });
    state.dirty = false; await O.reloadProfile(); await O.route(); toast(t('t.storeSaved'));
  };
  async function product(form: HTMLFormElement) {
    const { val } = K.form(form);
    await api('/api/assistant/products', 'POST', { store_id: state.storeId, name: val('name'), price: val('price'), ...(form.dataset.product ? { product_id: form.dataset.product } : {}) });
    state.dirty = false; await O.reloadProfile(); await O.route(); toast(t('t.productSaved'));
  }
  O.submit['product-add'] = product;
  O.submitPrefix.push(['product', product]);
  O.submit['brand-doc'] = async (form: HTMLFormElement) => {
    const { val } = K.form(form);
    await api('/api/brand/documents', 'POST', { store_id: state.storeId, source_type: val('source_type'), content: val('content'), ...(val('source_label') ? { source_label: val('source_label') } : {}) });
    state.dirty = false; await O.route(); toast(t('t.sourceSaved'));
  };
  O.click['brand-approve'] = async (b: HTMLElement) => {
    await api('/api/brand/revisions/' + encodeURIComponent(b.dataset.id!) + '/approve', 'POST', {});
    await O.reloadProfile(); await O.route(); toast(t('t.revisionApproved'));
  };
  O.submit['asset-add'] = async (form: HTMLFormElement) => {
    const { val, all } = K.form(form);
    await api('/api/media-assets', 'POST', { store_id: state.storeId, storage_key: val('storage_key'), checksum: val('checksum'), rights_status: val('rights_status'), allowed_uses: all('allowed_uses'), ...(val('expires_at') ? { expires_at: K.zonedIso(val('expires_at'), true) } : {}) });
    state.dirty = false; await O.route(); toast(t('t.assetSaved'));
  };
  O.submit['model-form'] = async (form: HTMLFormElement) => {
    const { f, val } = K.form(form);
    await api('/api/assistant/model', 'POST', { store_id: state.storeId, mode: val('mode'), baseUrl: val('baseUrl'), model: val('model'), apiKey: String(f.get('apiKey') || ''), clearKey: f.has('clearKey'), maxTokens: Number(val('maxTokens')), timeoutMs: Number(val('timeout')) * 1000, tokenField: val('tokenField') });
    state.dirty = false; await O.route(); toast(t('t.modelSaved'));
  };
  O.click['model-test'] = async () => {
    const out = document.getElementById('model-test-result')!;
    out.textContent = t('set.testing');
    try { await api('/api/assistant/model/test', 'POST', { store_id: state.storeId }); out.textContent = t('set.testOk'); }
    catch (e) { out.textContent = K.errorText(e); throw e; }
  };
}
