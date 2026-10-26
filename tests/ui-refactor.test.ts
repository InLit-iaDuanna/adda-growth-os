import test from 'node:test';
import assert from 'node:assert/strict';
import { renderAdminPage } from '../apps/web/src/ui/admin-page';

test('UI refactor exposes task-oriented workspaces while retaining legacy views', () => {
  const html = renderAdminPage('admin');
  for (const route of ['home', 'growth', 'customers', 'data', 'store', 'brand']) {
    assert.match(html, new RegExp(`data-page="${route}"`));
  }
  assert.match(html, /id="review-entry"[^>]+data-page="review"/);
  assert.doesNotMatch(html, /class="nav-review"/);
  for (const hub of ['page-growth', 'page-customers', 'page-data', 'page-store', 'page-brand', 'page-review', 'page-access-denied']) {
    assert.match(html, new RegExp(`id="${hub}"`));
  }
  assert.match(html, /id="page-brand-detail"/);
  for (const legacy of ['page-campaigns', 'page-content', 'page-imports', 'page-crm', 'page-campus', 'page-voice', 'page-control', 'page-cashier']) {
    assert.match(html, new RegExp(`id="${legacy}"`));
  }
  assert.match(html, /data-task="campaign"/);
  assert.match(html, /data-task="content"/);
  assert.match(html, /data-task="feedback"/);
  assert.match(html, /data-task="outreach"/);
  assert.match(html, /data-task="import"/);
  assert.match(html, /task-dialog-steps/);
  assert.match(html, /task-owner/);
  assert.match(html, /showModal\(\)/);
  assert.match(html, /addEventListener\(['"]cancel['"]/);
  assert.match(html, /trigger\.focus\(\)/);
  assert.match(html, /adda:action-success/);
  assert.match(html, /removeEventListener\(['"]adda:action-success['"]/);
  assert.match(html, /cashier-reserve-form/);
  assert.match(html, /cashier:operate/);
  assert.match(html, /sla_due_at/);
  assert.match(html, /end_at/);
  assert.match(html, /expires_at/);
  assert.match(html, /Analysis suggestions/);
  assert.match(html, /Read only/);
  assert.doesNotMatch(html, /class="muted lead"/);
  assert.doesNotMatch(html, /<span class="nav-description">/);
  assert.match(html, /needsInput/);
  assert.match(html, /external_blocked/);
  for (const api of ['/api/campaigns', '/api/content/generate', '/api/imports/preview', '/api/outreach/preview', '/api/feedback']) {
    assert.match(html, new RegExp(api.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.match(html, /routeAliases/);
  assert.match(html, /legacyWorkspace/);
  assert.match(html, /['"]OWNER['"]/);
  assert.match(html, /['"]GROWTH_MANAGER['"]/);
  assert.match(html, /LOCAL_REVIEWER/);
  assert.match(html, /defaultPageFor/);
  assert.match(html, /surface\s*===\s*['"]staff['"]/);
  assert.match(html, /surface\s*===\s*['"]review['"]/);
  assert.match(html, /report:read/);
  assert.doesNotMatch(html, /data-page="overview"/);
});

test('review and staff surfaces retain their dedicated entry points', () => {
  const review = renderAdminPage('review');
  const staff = renderAdminPage('staff');
  assert.match(review, /href="\/review"/);
  assert.match(review, /id="page-review"/);
  assert.match(staff, /href="\/staff"/);
  assert.match(staff, /id="page-cashier"/);
  assert.match(staff, /收银与现场核验/);
});
