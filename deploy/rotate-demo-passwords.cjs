/* Rotate the hosted demo's sign-in passwords: one independent random password per account.
 * Run as root on the demo server only. Passwords go to /etc/adda-demo-access.json (0600, root) and
 * never to stdout; every existing session is revoked so old passwords stop working immediately. */
const fs = require('node:fs');
const crypto = require('node:crypto');
const { JsonRepository, hashPassword } = require('../dist/packages/db/src/repository.js');

async function main() {
  const accessFile = '/etc/adda-demo-access.json';
  const env = Object.fromEntries(fs.readFileSync('/etc/adda-demo.env', 'utf8').trim().split('\n').map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
  if (env.APP_MODE !== 'demo') throw new Error('refusing_non_demo_environment');
  const repository = new JsonRepository(env.ADDA_DATA_FILE, 'demo');
  await repository.ensure();
  if (repository.snapshot().tenants.some(tenant => tenant.mode !== 'demo')) throw new Error('refusing_non_demo_database');
  const roles = { 'owner@demo.adda.local': 'OWNER', 'manager@demo.adda.local': 'GROWTH_MANAGER', 'reviewer@demo.adda.local': 'LOCAL_REVIEWER', 'cashier@demo.adda.local': 'CASHIER' };
  const accounts = Object.entries(roles).map(([email, role]) => ({ email, role, password: crypto.randomBytes(12).toString('base64url') }));
  let updated = 0;
  await repository.mutate(state => {
    for (const account of accounts) {
      const user = state.users.find(u => u.email === account.email);
      if (user) { user.passwordHash = hashPassword(account.password); updated += 1; }
    }
    state.sessions = [];
  });
  if (updated !== accounts.length) throw new Error('demo_accounts_missing');
  // The repository rewrites the data file as root here; hand it back to the service account that owns the directory.
  const owner = fs.statSync(require('node:path').dirname(env.ADDA_DATA_FILE));
  for (const name of fs.readdirSync(require('node:path').dirname(env.ADDA_DATA_FILE))) fs.chownSync(require('node:path').join(require('node:path').dirname(env.ADDA_DATA_FILE), name), owner.uid, owner.gid);
  fs.writeFileSync(accessFile, JSON.stringify({ demo: true, rotated_at: new Date().toISOString(), accounts }, null, 2) + '\n', { mode: 0o600 });
  fs.chmodSync(accessFile, 0o600);
  console.log(JSON.stringify({ ok: true, rotated: updated, sessions_revoked: true, access_file: accessFile }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
