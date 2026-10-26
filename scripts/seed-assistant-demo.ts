import { createHash } from 'node:crypto';
import { readConfig } from '../packages/adapters/src/config';
import { JsonRepository, nowIso } from '../packages/db/src/repository';

/** Explicit demo-only sample, never called by the blank local launcher. */
async function main() {
  const config = readConfig();
  if (config.mode !== 'demo') throw new Error('assistant_samples_require_demo');
  const repository = new JsonRepository(config.dataFile, 'demo'); await repository.ensure(); await repository.migrate();
  const state = repository.snapshot(), store = state.stores.find(s => s.id === 'sto_demo_01' && s.tenantId === 'ten_demo_01');
  if (!store || state.tenants.some(t => t.mode !== 'demo')) throw new Error('assistant_samples_require_demo_tenant');
  const sourceLabel = 'SYNTHETIC assistant sample — not customer facts';
  // Preserve pre-existing demo brand/menu records, including unfinished edits.
  if (state.brandDocuments.some(d => d.tenantId === store.tenantId && d.sourceLabel !== sourceLabel) || state.products.some(p => p.storeId === store.id && p.externalSku !== 'SYNTHETIC-ASSISTANT-SAMPLE')) return;
  const content = JSON.stringify({ brand_name: 'ADDA DEMO', description: 'Synthetic sample store for feature demonstrations only. Not actual ADDA brand facts or menu.' });
  const brand = await repository.createBrandDocument({ tenantId: store.tenantId, storeId: store.id, sourceType: 'form', sourceLabel, sourceUri: null, checksum: createHash('sha256').update(content).digest('hex'), createdBy: 'usr_demo_owner', content, effectiveFrom: null, effectiveTo: null });
  if (brand.revision.status !== 'approved') await repository.approveBrandRevision(brand.revision.id, 'usr_demo_owner');
  let product = state.products.find(p => p.externalSku === 'SYNTHETIC-ASSISTANT-SAMPLE' && p.storeId === store.id);
  if (!product) product = await repository.createProduct({ tenantId: store.tenantId, storeId: store.id, externalSku: 'SYNTHETIC-ASSISTANT-SAMPLE', names: { en: 'Synthetic sample tea', 'zh-CN': '合成示例茶饮（非真实菜单）' }, status: 'active', needsInput: [] });
  if (!product.currentPriceVersionId) await repository.addPriceVersion({ tenantId: store.tenantId, productId: product.id, currency: store.currency, amountMinor: 10000, validFrom: nowIso(), validTo: null, status: 'approved', sourceCitation: sourceLabel, createdBy: 'usr_demo_owner' });
  console.log('演示示例资料已准备；无合成订单，示例商品不是实际菜单。');
}
if (require.main === module) void main().catch(() => { console.error('assistant_demo_sample_setup_failed'); process.exitCode = 1; });
