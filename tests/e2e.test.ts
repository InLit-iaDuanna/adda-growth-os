import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, TestClient } from '../packages/testing/src/http';

const apps: Awaited<ReturnType<typeof startTestApp>>[] = [];
after(async () => { for (const app of apps) await app.close(); });

test('A01: a fresh production database shows onboarding and no demo business data', async () => {
  const app = await startTestApp({ mode: 'production' });
  apps.push(app);
  const client = new TestClient(app.baseUrl);
  const health = await client.request('/api/healthz');
  assert.equal(health.response.status, 200);
  assert.equal(health.body.mode, 'production');
  assert.equal(health.body.demo, false);
  assert.equal(health.body.has_business_data, false);
  assert.deepEqual(health.body.missing_configuration, ['brand_profile', 'store', 'menu', 'owner_invitation']);
  const page = await client.request('/');
  assert.equal(page.response.url.endsWith('/assistant'), true);
  assert.match(page.body, /id="onboarding"[^>]+data-i18n="shell\.emptyProd"/);
  assert.match(page.body, /空生产库/);
  assert.match(page.body, /has_business_data === false/);
  assert.doesNotMatch(page.body, /210000/);
  const login = await client.login('owner@demo.adda.local');
  assert.equal(login.response.status, 401);
});

test('A57: workspace and consumer shells expose the three-language switcher and mobile viewport', async () => {
  const app = await startTestApp({ seedDemo: true });
  apps.push(app);
  const client = new TestClient(app.baseUrl);
  for (const path of ['/assistant', '/staff', '/review']) {
    const shell = await client.request(path);
    for (const lang of ['en', 'zh-CN', 'bn']) assert.match(shell.body, new RegExp(`data-lang="${lang}"`));
    assert.match(shell.body, /中文/);
    assert.match(shell.body, /বাংলা/);
    assert.match(shell.body, /SUIWU 随物/);
    assert.match(shell.body, /width=device-width/);
  }
  const consumer = await client.request('/s/du-gate-demo/join');
  for (const lang of ['en', 'zh-CN', 'bn']) assert.match(consumer.body, new RegExp(`data-lang="${lang}"`));
  assert.match(consumer.body, /বাংলা/);
  assert.match(consumer.body, /SUIWU 随物旗下品牌/);
  assert.match(consumer.body, /width=device-width/);
  const manifest = await client.request('/assets/brand/manifest.json');
  assert.equal(manifest.response.status, 200);
  assert.equal(manifest.body.brand_owner, 'SUIWU 随物');
  const logo = await client.request('/assets/brand/7846e5a3d39a673b230a47f52f4532ca.jpg');
  assert.equal(logo.response.status, 200);
  assert.equal(logo.response.headers.get('content-type'), 'image/jpeg');
});

test('health and readiness are explicit and connectors remain unconfigured', async () => {
  const app = await startTestApp({ seedDemo: true });
  apps.push(app);
  const client = new TestClient(app.baseUrl);
  const ready = await client.request('/api/readyz');
  assert.equal(ready.response.status, 200);
  const health = await client.request('/api/healthz');
  assert.equal(health.body.connectors.whatsapp.mode, 'unconfigured');
  assert.equal(health.body.connectors.whatsapp.enabled, false);
});
