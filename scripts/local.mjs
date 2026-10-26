import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
if (!existsSync('dist/scripts/bootstrap-local.js')) { console.error('请先运行 npm ci && npm run build，或使用包含 dist 的交付包。'); process.exit(1); }
const dataDir = path.resolve(process.env.ADDA_LOCAL_DATA_DIR || path.join(root, 'data'));
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
const secretFile = path.join(dataDir, 'local-session.secret');
if (!existsSync(secretFile) && existsSync(path.join(dataDir, 'local-workspace.json'))) { console.error('local_session_secret_missing_restore_backup'); process.exit(1); }
if (!existsSync(secretFile)) writeFileSync(secretFile, randomBytes(48).toString('base64url'), { flag: 'wx', mode: 0o600 });
const env = { PATH: process.env.PATH, HOME: process.env.HOME, SystemRoot: process.env.SystemRoot, APP_MODE: 'local', HOST: '127.0.0.1', PORT: process.env.PORT || '3000', ADDA_DATA_FILE: path.join(dataDir, 'local-workspace.json'), SESSION_SECRET: readFileSync(secretFile, 'utf8').trim(), AI_PROVIDER: 'deterministic_offline', LIVE_EXTERNAL_WRITES: 'false', ALLOW_TEST_OUTBOX: 'false', WORKER_HEARTBEAT_SECONDS: '1' };
const init = spawnSync(process.execPath, ['dist/scripts/bootstrap-local.js'], { cwd: root, env, stdio: 'inherit' });
if (init.error || init.status !== 0) process.exit(1);
console.log(`ADDA 本地工作空间：http://127.0.0.1:${env.PORT}/assistant\n空白门店，不载入演示菜单或订单。请登录后填写门店资料。\nCtrl+C 同时停止 Web 与 worker。`);
let stopping = false; const children = [];
function stop(code = 0) { if (stopping) return; stopping = true; process.exitCode = code; for (const child of children) if (child.exitCode === null) child.kill('SIGTERM'); }
for (const file of ['dist/apps/web/src/server.js', 'dist/apps/worker/src/index.js']) {
  const child = spawn(process.execPath, [file], { cwd: root, env, stdio: 'inherit' }); children.push(child);
  child.on('error', () => stop(1)); child.on('exit', code => { if (!stopping) stop(code || 1); });
}
process.once('SIGINT', () => stop()); process.once('SIGTERM', () => stop());
