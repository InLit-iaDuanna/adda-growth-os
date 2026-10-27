/* Run as root during this explicitly authorized demo deployment only.
 * Credentials stay in restricted server files, never stdout or the release.
 */
const fs = require('node:fs');
const crypto = require('node:crypto');
const { JsonRepository, hashPassword } = require('../dist/packages/db/src/repository.js');

async function main() {
  const environmentFile = '/etc/adda-demo.env';
  const accessFile = '/etc/adda-demo-access.json';
  if (!fs.existsSync(environmentFile)) {
    fs.writeFileSync(environmentFile, [
      'APP_MODE=demo', 'HOST=127.0.0.1', 'PORT=3001',
      'ADDA_DATA_FILE=/var/lib/adda-demo/demo-db.json',
      `SESSION_SECRET=${crypto.randomBytes(48).toString('hex')}`,
      'AI_PROVIDER=deterministic_offline', 'LIVE_EXTERNAL_WRITES=false',
      'ALLOW_TEST_OUTBOX=false', 'WORKER_HEARTBEAT_SECONDS=5', 'NODE_ENV=production', 'ADDA_HIDE_DEMO_LOGIN=true', ''
    ].join('\n'), { mode: 0o600 });
  }
  // Hosted demos rotate away from the public demo password, so the one-click demo sign-in must stay hidden.
  if (!/^ADDA_HIDE_DEMO_LOGIN=/m.test(fs.readFileSync(environmentFile, 'utf8'))) fs.appendFileSync(environmentFile, 'ADDA_HIDE_DEMO_LOGIN=true\n');
  const env = Object.fromEntries(fs.readFileSync(environmentFile, 'utf8').trim().split('\n').map(line => {
    const equals = line.indexOf('=');
    return [line.slice(0, equals), line.slice(equals + 1)];
  }));
  // The only live provider allowed here is the pinned CodeBuddy CLI (draft-only, tools disabled); external writes stay off.
  const offline = env.AI_PROVIDER === 'deterministic_offline';
  const codebuddy = env.AI_PROVIDER === 'codebuddy_cli' && env.CODEBUDDY_TRANSPORT === 'cli' && env.CODEBUDDY_BIN === '/opt/adda-demo/codebuddy/node_modules/.bin/codebuddy';
  if (env.APP_MODE !== 'demo' || env.LIVE_EXTERNAL_WRITES !== 'false' || !(offline || codebuddy)) {
    throw new Error('refusing_unexpected_demo_environment');
  }
  const repository = new JsonRepository(env.ADDA_DATA_FILE, 'demo');
  await repository.ensure();
  await repository.migrate();
  if (repository.snapshot().tenants.some(tenant => tenant.mode !== 'demo')) throw new Error('refusing_non_demo_database');
  await repository.seedDemo();
  // Seed is idempotent; replace its known local-only passwords on first setup.
  if (!fs.existsSync(accessFile)) {
    const password = crypto.randomBytes(18).toString('base64url');
    const emails = ['owner@demo.adda.local', 'manager@demo.adda.local', 'reviewer@demo.adda.local', 'cashier@demo.adda.local'];
    await repository.mutate(state => {
      for (const user of state.users) {
        if (emails.includes(user.email)) user.passwordHash = hashPassword(password);
      }
      state.sessions = [];
    });
    fs.writeFileSync(accessFile, JSON.stringify({ demo: true, emails, password }, null, 2) + '\n', { mode: 0o600 });
  }
  fs.chmodSync(environmentFile, 0o600);
  fs.chmodSync(accessFile, 0o600);
  console.log(JSON.stringify({ ok: true, demo: true, seeded: true, known_demo_passwords_replaced: true, external_writes: false }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
