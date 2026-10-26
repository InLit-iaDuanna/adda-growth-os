import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { readConfig, validateConfig } from '../packages/adapters/src/config';
import { hashPassword, JsonRepository, nowIso } from '../packages/db/src/repository';

async function main() {
  const config = readConfig();
  if (config.mode !== 'local' || validateConfig(config).length) throw new Error('local_bootstrap_requires_valid_local_config');
  const repository = new JsonRepository(config.dataFile, 'local'); await repository.ensure(); await repository.migrate();
  const credentialsPath = config.dataFile + '.owner.txt';
  // Create recoverable credentials before initializing the DB; never replace an existing owner's password.
  let credentials: { email: string; password: string };
  try { credentials = JSON.parse(await fs.readFile(credentialsPath, 'utf8')); }
  catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('local_owner_file_invalid'); if (repository.snapshot().tenants.length) throw new Error('local_owner_file_missing_restore_backup'); credentials = { email: 'owner@local.adda', password: randomBytes(18).toString('base64url') }; await fs.writeFile(credentialsPath, JSON.stringify(credentials, null, 2), { flag: 'wx', mode: 0o600 }); }
  await repository.mutate(state => {
    if (state.tenants.length) { if (state.tenants.some(t => t.mode !== 'local')) throw new Error('refusing_non_local_database'); return; }
    if (state.users.length || state.stores.length || state.orders.length) throw new Error('refusing_partially_initialized_database');
    const tenantId = randomUUID(), storeId = randomUUID(), userId = randomUUID(), createdAt = nowIso();
    state.tenants.push({ id: tenantId, slug: 'local-workspace', name: '本地工作空间', mode: 'local', status: 'active', timezone: 'Asia/Shanghai', currency: 'CNY', launchDate: null, createdAt });
    state.stores.push({ id: storeId, tenantId, slug: 'local-store', name: '待填写门店', timezone: 'Asia/Shanghai', currency: 'CNY', status: 'active', createdAt });
    state.users.push({ id: userId, email: credentials.email, displayName: '本地门店负责人', passwordHash: hashPassword(credentials.password), status: 'active', createdAt });
    state.memberships.push({ id: randomUUID(), tenantId, userId, role: 'OWNER', storeIds: [storeId], revokedAt: null });
  });
  console.log(`本地账号保存在：${path.resolve(credentialsPath)}`);
}
if (require.main === module) void main().catch((error: unknown) => { console.error(error instanceof Error && error.message.startsWith('local_') ? error.message : 'local_bootstrap_failed'); process.exitCode = 1; });
