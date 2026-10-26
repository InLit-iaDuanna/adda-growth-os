import { createHash, createHmac, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AppConfig } from '../../../packages/adapters/src/config';
import { callCompatibleModel, publicModelSettings, sealModelKey, validateModelUrl } from '../../../packages/adapters/src/compatible-model';
import { taskDraftInput, validateTaskDraft } from '../../../packages/adapters/src/task-agent';
import { JsonRepository, nowIso } from '../../../packages/db/src/repository';
import { hasBrandPermission, hasPermission } from '../../../packages/domain/src/auth';
import type { ActorContext } from '../../../packages/domain/src/types';
import { parseDecimalMoney, readableTaskExport, taskInput, taskToken, taskView, visibleTask, type TaskModelSettings, type WorkTask } from '../../../packages/domain/src/work-tasks';
import { contentDigest } from '../../../packages/domain/src/content-policy';
import { DomainError, explicitTimestamp, requireCondition } from '../../../packages/domain/src/validation';
import { parseCsv, parseOrdersCsv } from '../../../packages/domain/src/imports';

interface TaskRouteContext { actor: ActorContext; csrfToken: string }
const reply = (res: ServerResponse, status: number, data: unknown) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };
const validStore = (repository: JsonRepository, actor: ActorContext, id: unknown) => {
  requireCondition(typeof id === 'string' && actor.storeIds.includes(id) && repository.snapshot().stores.some(s => s.id === id && s.tenantId === actor.tenantId && s.status === 'active'), 'not_found', 404);
  return id as string;
};

/** Called only after the existing session and optional store-scope validation. */
export async function handleTaskRoute(req: IncomingMessage, res: ServerResponse, url: URL, repository: JsonRepository, config: AppConfig, context: TaskRouteContext, readBody: () => Promise<Record<string, any>>): Promise<boolean> {
  const path = url.pathname, method = req.method || 'GET', actor = context.actor;
  if (!path.startsWith('/api/work-tasks') && !path.startsWith('/api/assistant/')) return false;
  if (method !== 'GET') {
    requireCondition(req.headers['x-csrf-token'] === context.csrfToken, 'csrf_failed', 403);
    if (req.headers.origin) requireCondition(req.headers.origin === `http://${req.headers.host}` || req.headers.origin === `https://${req.headers.host}`, 'origin_invalid', 403);
  }

  if (path === '/api/assistant/store' && method === 'GET') {
    requireCondition(hasBrandPermission(actor, 'brand:read'), 'brand_read_forbidden', 403);
    const storeId = validStore(repository, actor, url.searchParams.get('store_id') || actor.storeIds[0]);
    const state = repository.snapshot(), store = state.stores.find(s => s.id === storeId)!;
    const brand = state.brandRevisions.filter(r => r.tenantId === actor.tenantId && r.status === 'approved' && state.brandDocuments.some(d => d.id === r.documentId && (!d.storeId || d.storeId === storeId))).reverse().sort((a,b) => b.createdAt.localeCompare(a.createdAt))[0];
    reply(res, 200, { store, brand: brand ? { revisionId: brand.id, facts: state.brandFacts.filter(f => f.revisionId === brand.id && f.status === 'approved').map(f => ({ key: f.key, value: f.value })) } : null,
      products: state.products.filter(p => p.tenantId === actor.tenantId && p.storeId === storeId).map(p => ({ ...p, price: state.priceVersions.find(v => v.id === p.currentPriceVersionId) || null })) });
    return true;
  }
  if (path === '/api/assistant/store' && method === 'POST') {
    requireCondition(hasPermission(actor, 'settings:manage') && hasBrandPermission(actor, 'brand:approve'), 'store_settings_forbidden', 403);
    const body = await readBody(), storeId = validStore(repository, actor, body.store_id);
    requireCondition(typeof body.name === 'string' && body.name.trim().length > 0 && body.name.length <= 120 && typeof body.description === 'string' && body.description.length <= 4000, 'store_fields_invalid', 400);
    requireCondition(['BDT', 'CNY', 'USD', 'EUR', 'GBP'].includes(body.currency), 'currency_invalid', 400);
    try { new Intl.DateTimeFormat('en', { timeZone: body.timezone }).format(); } catch { throw new DomainError('timezone_invalid', 400); }
    requireCondition(typeof body.timezone === 'string', 'timezone_invalid', 400);
    const before = repository.snapshot().stores.find(s => s.id === storeId)!;
    requireCondition((before.currency === body.currency && before.timezone === body.timezone) || !repository.snapshot().orders.some(o => o.storeId === storeId), 'existing_orders_lock_currency_timezone', 409);
    const content = JSON.stringify({ brand_name: body.name.trim(), description: body.description.trim() });
    const beforeState = repository.snapshot();
    const latest = beforeState.brandRevisions.filter(r => r.tenantId === actor.tenantId && r.status === 'approved' && beforeState.brandDocuments.some(d => d.id === r.documentId && (!d.storeId || d.storeId === storeId))).reverse().sort((a,b) => b.createdAt.localeCompare(a.createdAt))[0];
    if (latest && beforeState.brandDocuments.find(d => d.id === latest.documentId)?.checksum === contentDigest(content) && before.name === body.name.trim() && before.currency === body.currency && before.timezone === body.timezone) { reply(res, 200, { ok: true, unchanged: true }); return true; }
    const created = await repository.createBrandDocument({ tenantId: actor.tenantId, storeId, sourceType: 'form', sourceLabel: '店主确认的门店资料', sourceUri: null, checksum: contentDigest(content), content, createdBy: actor.userId, effectiveFrom: null, effectiveTo: null, deduplicate: false });
    await repository.approveBrandRevision(created.revision.id, actor.userId);
    await repository.mutate(state => {
      const store = state.stores.find(s => s.id === storeId && s.tenantId === actor.tenantId)!;
      // Recheck after asynchronous document writes, so existing orders cannot race this change.
      requireCondition((store.currency === body.currency && store.timezone === body.timezone) || !state.orders.some(o => o.storeId === storeId), 'existing_orders_lock_currency_timezone', 409);
      Object.assign(store, { name: body.name.trim(), currency: body.currency, timezone: body.timezone });
      state.auditEvents.push({ id: randomUUID(), tenantId: actor.tenantId, storeId, actorUserId: actor.userId, action: 'store.profile.confirmed', resourceType: 'store', resourceId: storeId, metadata: { brand_revision_id: created.revision.id }, createdAt: nowIso() });
    });
    reply(res, 200, { ok: true }); return true;
  }
  if (path === '/api/assistant/products' && method === 'POST') {
    requireCondition(hasBrandPermission(actor, 'product:write') && hasBrandPermission(actor, 'brand:approve'), 'product_approval_forbidden', 403);
    const body = await readBody(), storeId = validStore(repository, actor, body.store_id);
    requireCondition(typeof body.name === 'string' && body.name.trim() && body.name.length <= 120, 'product_name_required', 400);
    const amountMinor = parseDecimalMoney(body.price), state = repository.snapshot(), store = state.stores.find(s => s.id === storeId)!;
    let product = body.product_id ? state.products.find(p => p.id === body.product_id && p.tenantId === actor.tenantId && p.storeId === storeId) : undefined;
    if (body.product_id) requireCondition(product, 'not_found', 404);
    if (!product) product = await repository.createProduct({ tenantId: actor.tenantId, storeId, externalSku: 'operator-' + randomUUID(), names: { en: body.name.trim() }, status: 'active', needsInput: [] });
    const oldPrice = state.priceVersions.find(p => p.id === product!.currentPriceVersionId);
    if (!oldPrice || oldPrice.amountMinor !== amountMinor || oldPrice.currency !== store.currency || oldPrice.status !== 'approved') await repository.addPriceVersion({ tenantId: actor.tenantId, productId: product.id, amountMinor, currency: store.currency, status: 'approved', validFrom: nowIso(), validTo: null, sourceCitation: '店主表单确认', createdBy: actor.userId });
    await repository.mutate(s => { const p = s.products.find(p => p.id === product!.id)!; if (p.names.en !== body.name.trim()) { p.names = { ...p.names, en: body.name.trim() }; p.updatedAt = nowIso(); for (const t of s.workTasks || []) if (t.productIds.includes(p.id)) { const c = s.campaigns.find(c => c.id === t.campaignId); if (c) c.revision += 1; } } });
    reply(res, 201, { id: product.id }); return true;
  }

  if (path === '/api/assistant/model') {
    requireCondition(hasPermission(actor, 'settings:manage'), 'model_settings_forbidden', 403);
    const body = method === 'GET' ? {} : await readBody();
    const storeId = validStore(repository, actor, body.store_id || url.searchParams.get('store_id') || actor.storeIds[0]);
    if (method === 'GET') { const saved = repository.snapshot().taskModelSettings?.find(s => s.tenantId === actor.tenantId && s.storeId === storeId); reply(res, 200, { ...publicModelSettings(saved), ...(!saved && config.aiProvider === 'codebuddy_cli' ? { mode: 'codebuddy', model: config.codebuddyModel } : {}), codebuddyAvailable: config.aiProvider === 'codebuddy_cli' }); return true; }
    if (method === 'POST') {
      requireCondition(['template', 'compatible', 'codebuddy'].includes(body.mode), 'model_mode_invalid', 400);
      requireCondition(body.mode !== 'codebuddy' || config.aiProvider === 'codebuddy_cli', 'codebuddy_not_configured', 409);
      const baseUrl = body.mode === 'compatible' ? await validateModelUrl(body.baseUrl) : '';
      requireCondition(body.mode !== 'compatible' || (typeof body.model === 'string' && body.model.trim().length > 0 && body.model.length <= 200), 'model_name_required', 400);
      const maxTokens = body.maxTokens ?? 2048, timeoutMs = body.timeoutMs ?? 60000, tokenField = body.tokenField ?? 'max_tokens';
      requireCondition(Number.isSafeInteger(maxTokens) && maxTokens >= 128 && maxTokens <= 16384 && Number.isSafeInteger(timeoutMs) && timeoutMs >= 1000 && timeoutMs <= 180000 && ['max_tokens', 'max_completion_tokens'].includes(tokenField), 'model_options_invalid', 400);
      requireCondition(body.apiKey === undefined || (typeof body.apiKey === 'string' && body.apiKey.length <= 4096 && !/[\r\n]/.test(body.apiKey)), 'model_key_invalid', 400);
      const saved = await repository.mutate(state => {
        state.taskModelSettings ??= [];
        const old = state.taskModelSettings.find(s => s.tenantId === actor.tenantId && s.storeId === storeId);
        const encryptedKey = body.clearKey || body.mode !== 'compatible' ? '' : body.apiKey ? sealModelKey(body.apiKey, config.sessionSecret, `${actor.tenantId}:${storeId}`) : old?.baseUrl === baseUrl ? old.encryptedKey : '';
        const value: TaskModelSettings = { tenantId: actor.tenantId, storeId, mode: body.mode, baseUrl, model: body.mode === 'compatible' ? body.model.trim() : body.mode === 'codebuddy' ? config.codebuddyModel : '', encryptedKey, maxTokens, timeoutMs, tokenField };
        if (old) Object.assign(old, value); else state.taskModelSettings.push(value);
        return value;
      });
      reply(res, 200, { ...publicModelSettings(saved), connectionTested: false }); return true;
    }
  }
  if (path === '/api/assistant/model/test' && method === 'POST') {
    requireCondition(hasPermission(actor, 'settings:manage'), 'model_settings_forbidden', 403);
    const body = await readBody(), storeId = validStore(repository, actor, body.store_id);
    const settings = repository.snapshot().taskModelSettings?.find(s => s.tenantId === actor.tenantId && s.storeId === storeId);
    requireCondition(settings?.mode === 'compatible', 'model_not_configured', 409);
    const result: any = await callCompatibleModel(settings, config.sessionSecret, 'Return exactly {"ok":true}. This is a connection test; no store data is included.');
    requireCondition(result?.ok === true, 'model_probe_invalid', 503);
    reply(res, 200, { ok: true, model: settings.model, scope: 'connection_only' }); return true;
  }

  if (path === '/api/assistant/orders/preview' && method === 'POST') {
    requireCondition(hasBrandPermission(actor, 'import:write'), 'import_write_forbidden', 403);
    const body = await readBody(), storeId = validStore(repository, actor, body.store_id);
    requireCondition(typeof body.content === 'string' && body.content.length < 240000, 'csv_invalid', 400);
    const parsed = parseCsv(body.content.replace(/^\uFEFF/, ''));
    requireCondition(JSON.stringify(parsed.headers) === JSON.stringify(['order_id', 'paid_at', 'amount']), 'csv_headers_invalid', 400);
    const store = repository.snapshot().stores.find(s => s.id === storeId)!;
    const inventory = repository.snapshot();
    const sources = [...new Set([...(store.orderSources || []), ...inventory.orders.filter(o => o.storeId === storeId).map(o => o.source), ...inventory.imports.filter(i => i.storeId === storeId && i.kind === 'orders').map(i => i.source)])];
    requireCondition(sources.length <= 1 || typeof body.source === 'string', 'order_source_required', 400);
    const source = body.source || sources[0] || 'manual_csv';
    requireCondition(typeof source === 'string' && source.length <= 120 && (!sources.length || sources.includes(source)), 'order_source_invalid', 400);
    const preview = parsed.rows.map((row, index) => {
      const errors: string[] = [];
      if (row.length !== 3 || !row[0]?.trim() || row[0].length > 200 || /^[=+@-]/.test(row[0])) errors.push('order_id_invalid');
      if (!explicitTimestamp(row[1])) errors.push('timestamp_with_timezone_required');
      let amountMinor: number | null = null; try { amountMinor = parseDecimalMoney(row[2]); } catch { errors.push('amount_invalid'); }
      const existing = inventory.orders.find(o => o.tenantId === actor.tenantId && o.storeId === storeId && o.source === source && o.externalOrderId === row[0] && o.active);
      if (existing && (existing.amountPaidMinor !== amountMinor || Date.parse(existing.paidAt) !== Date.parse(row[1]) || existing.currency !== store.currency)) errors.push('order_conflict_use_advanced_correction');
      return { row: index + 2, orderId: row[0], paidAt: row[1], amountMinor, errors };
    });
    requireCondition(preview.length > 0 && preview.length <= 2000, 'csv_rows_invalid', 400);
    if (preview.some(r => r.errors.length)) { reply(res, 422, { error_code: 'csv_rows_invalid', rows: preview }); return true; }
    const quote = (v: unknown) => '"' + String(v).replace(/"/g, '""') + '"';
    const totalMinor = preview.reduce((sum, r) => sum + r.amountMinor!, 0);
    requireCondition(Number.isSafeInteger(totalMinor), 'import_total_too_large', 400);
    const content = ['tenant_id,store_id,source,external_order_id,paid_at,currency,amount_paid_minor,status', ...preview.map(r => [actor.tenantId, storeId, source, r.orderId, r.paidAt, store.currency, r.amountMinor, 'paid'].map(quote).join(','))].join('\n');
    const staged = await repository.stageImport({ tenantId: actor.tenantId, storeId, kind: 'orders', source, fileName: 'operator-orders.csv', fileHash: createHash('sha256').update(content).digest('hex'), completeThrough: null, createdBy: actor.userId, rows: parseOrdersCsv(content).rows });
    await repository.mutate(state => { state.imports.find(i => i.id === staged.batch.id)!.assistantScope = { currency: store.currency, timezone: store.timezone }; });
    reply(res, 201, { importId: staged.batch.id, rows: preview, errors: staged.errors, currency: store.currency, source, totalMinor }); return true;
  }

  if (path === '/api/work-tasks' && method === 'GET') {
    requireCondition(hasPermission(actor, 'campaign:read'), 'task_read_forbidden', 403);
    const state = repository.snapshot();
    reply(res, 200, { items: (state.workTasks || []).filter(t => t.tenantId === actor.tenantId && actor.storeIds.includes(t.storeId)).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt)).map(t => taskView(state, actor, t, config.sessionSecret)) }); return true;
  }
  if (path === '/api/work-tasks' && method === 'POST') {
    requireCondition(hasPermission(actor, 'campaign:create'), 'task_write_forbidden', 403);
    const body = await readBody();
    requireCondition(typeof body.request_key === 'string' && body.request_key.length >= 8 && body.request_key.length <= 120, 'request_key_required', 400);
    const result = await repository.mutate(state => {
      state.workTasks ??= [];
      const input = taskInput(state, actor, body);
      const existing = state.workTasks.find(t => t.tenantId === actor.tenantId && t.storeId === input.storeId && t.requestKey === body.request_key);
      if (existing) { requireCondition(contentDigest({ goal: existing.goal, kind: existing.kind, languages: existing.languages, productIds: existing.productIds }) === contentDigest({ goal: input.goal, kind: input.kind, languages: input.languages, productIds: input.productIds }), 'request_key_conflict', 409); return existing; }
      const now = nowIso(), id = randomUUID(), campaignId = randomUUID(), sourceLinkId = randomUUID();
      state.campaigns.push({ id: campaignId, tenantId: actor.tenantId, storeId: input.storeId, name: input.goal.slice(0, 100), objective: input.goal, budgetMinor: null, productIds: input.productIds, assetIds: [], status: 'draft', needsInput: [], revision: 1, createdBy: actor.userId, createdAt: now, updatedAt: now });
      state.sourceLinks.push({ id: sourceLinkId, tenantId: actor.tenantId, storeId: input.storeId, campaignId, label: input.goal.slice(0, 120), channel: 'manual', variant: null, tokenHash: createHmac('sha256', config.sessionSecret).update(taskToken(id, config.sessionSecret)).digest('hex'), status: 'active', createdBy: actor.userId, createdAt: now });
      const task: WorkTask = { id, tenantId: actor.tenantId, ...input, campaignId, sourceLinkId, requestKey: body.request_key, status: 'draft', version: 1, revisionId: null, instruction: '', generationKey: null, lease: null, deadline: null, error: null, provider: 'template', createdBy: actor.userId, createdAt: now, updatedAt: now };
      state.workTasks.push(task); return task;
    });
    reply(res, 201, { item: taskView(repository.snapshot(), actor, result, config.sessionSecret) }); return true;
  }
  const match = path.match(/^\/api\/work-tasks\/([^/]+)(?:\/(generate|edit|confirm|export|publish))?$/);
  if (match) {
    const state = repository.snapshot(), task = visibleTask(state, actor, decodeURIComponent(match[1])), action = match[2];
    if (method === 'GET' && !action) { reply(res, 200, { item: taskView(state, actor, task, config.sessionSecret) }); return true; }
    requireCondition(hasPermission(actor, 'campaign:create'), 'task_write_forbidden', 403);
    const body = await readBody();
    if (method === 'PATCH' && !action) {
      await repository.mutate(state => {
        const t = visibleTask(state, actor, task.id); requireCondition(body.version === t.version, 'task_version_conflict', 409);
        const input = taskInput(state, actor, { store_id: t.storeId, goal: body.goal ?? t.goal, languages: body.languages ?? t.languages, kind: t.kind, product_ids: body.product_ids ?? t.productIds });
        Object.assign(t, input, { version: t.version + 1, status: 'draft', lease: null, error: null, updatedAt: nowIso() });
        const c = state.campaigns.find(c => c.id === t.campaignId)!; c.objective = t.goal; c.name = t.goal.slice(0, 100); c.productIds = t.productIds; c.revision += 1; c.updatedAt = nowIso();
        for (const a of state.contentApprovals.filter(a => a.resourceRevisionId === t.revisionId)) a.status = 'stale';
      });
    } else if (method === 'POST' && action === 'generate') {
      requireCondition(typeof body.request_key === 'string' && body.request_key.length >= 8 && body.request_key.length <= 120 && (body.instruction === undefined || (typeof body.instruction === 'string' && body.instruction.length <= 4000)), 'generation_input_invalid', 400);
      await repository.mutate(state => { const t = visibleTask(state, actor, task.id); if (t.generationKey === body.request_key) { requireCondition(t.instruction === (body.instruction || ''), 'request_key_conflict', 409); return; }
        requireCondition(body.version === t.version, 'task_version_conflict', 409); requireCondition(!['queued', 'running'].includes(t.status), 'task_generation_in_progress', 409);
        t.version += 1; t.status = 'queued'; t.error = null; t.instruction = body.instruction || ''; t.generationKey = body.request_key; t.updatedAt = nowIso();
        for (const a of state.contentApprovals.filter(a => a.resourceRevisionId === t.revisionId)) a.status = 'stale';
      });
    } else if (method === 'POST' && action === 'edit') {
      requireCondition(task.status === 'ready' && !!task.revisionId && typeof body.expected_hash === 'string' && body.package_data, 'task_not_editable', 409);
      const input = taskDraftInput(state, task);
      const allowed = input.productRefs.filter(p => p.priceMinor !== null).flatMap(p => [String(p.priceMinor), (p.priceMinor! / 100).toFixed(2)]);
      allowed.push(...(([input.brandName, input.sourceExcerpt, ...input.productRefs.map(p => p.name)].join(' ').match(/\d+(?:\.\d+)?/g)) || []));
      if (task.metricEvidence) {
        for (const summary of task.metricEvidence.summaries) requireCondition(body.package_data.variants?.find((v: any) => v.locale === summary.locale)?.caption?.startsWith(summary.text), 'analysis_summary_locked', 409);
        if (task.metricEvidence.netRevenueMinor !== null) allowed.push((task.metricEvidence.netRevenueMinor / 100).toFixed(2));
        if (task.metricEvidence.orderCount !== null) allowed.push(String(task.metricEvidence.orderCount));
      }
      validateTaskDraft(body.package_data, allowed);
      await repository.updateContentRevision(task.revisionId, body.package_data, actor.userId, body.expected_hash);
    } else if (method === 'POST' && action === 'confirm') {
      requireCondition(hasBrandPermission(actor, 'brand:approve'), 'approval_forbidden', 403);
      const revision = state.contentRevisions.find(r => r.id === task.revisionId);
      requireCondition(task.status === 'ready' && revision && revision.contentHash === body.expected_hash, 'task_version_conflict', 409);
      const view = taskView(state, actor, task, config.sessionSecret);
      if (!view.approvalValid) { const a = await repository.createContentApproval({ tenantId: actor.tenantId, resourceRevisionId: revision.id, payloadHash: revision.contentHash, expiresAt: new Date(Date.now() + 7 * 86400000).toISOString() }); await repository.approveContent(a.id, actor.userId, revision.contentHash); }
    } else if (method === 'POST' && action === 'export') {
      requireCondition(task.status === 'ready' && !!task.revisionId, 'task_not_ready', 409);
      const intent = await repository.createPublicationIntent({ tenantId: actor.tenantId, storeId: task.storeId, contentRevisionId: task.revisionId, channel: 'manual', mode: 'manual', createdBy: actor.userId });
      const text = readableTaskExport(task, intent.packageData!, taskView(state, actor, task, config.sessionSecret).sourceUrl);
      res.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8', 'content-disposition': `attachment; filename="adda-${task.id}.md"`, 'cache-control': 'no-store', 'x-publication-intent': intent.id }); res.end(text); return true;
    } else if (method === 'POST' && action === 'publish') {
      const intent = state.publicationIntents.find(i => i.id === body.intent_id && i.tenantId === actor.tenantId && i.storeId === task.storeId && state.contentRevisions.some(r => r.id === i.contentRevisionId && state.contentBriefs.some(b => b.id === r.briefId && b.campaignId === task.campaignId)));
      requireCondition(intent, 'publication_intent_required', 409);
      let evidence: URL; try { evidence = new URL(body.evidence_url); } catch { throw new DomainError('publication_url_invalid', 400); }
      requireCondition(['http:', 'https:'].includes(evidence.protocol) && !evidence.username && !evidence.password && evidence.toString().length <= 2000, 'publication_url_invalid', 400);
      if (!state.publicationReceipts.some(r => r.intentId === intent.id && r.evidenceUrl === evidence.toString())) await repository.addPublicationReceipt({ intentId: intent.id, evidenceType: 'operator_attested', externalPostId: null, evidenceUrl: evidence.toString(), createdBy: actor.userId });
    } else { throw new DomainError('not_found', 404); }
    const current = repository.snapshot(); reply(res, action === 'generate' ? 202 : 200, { item: taskView(current, actor, visibleTask(current, actor, task.id), config.sessionSecret) }); return true;
  }
  throw new DomainError('not_found', 404);
}
