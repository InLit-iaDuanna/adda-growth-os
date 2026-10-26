import { clientKit } from './client-kit';
import { clientScript, langSwitch, mergeDicts, renderV2, type RenderedPage } from './document';
import { commonDict } from './i18n/common';
import { ownerDict } from './i18n/owner';
import { opsDict } from './i18n/ops';
import { loginCss, loginHtml } from './login';
import { ownerCss } from './owner-styles';
import { ownerTasks } from './owner-tasks';
import { ownerToday } from './owner-today';
import { ownerData, ownerSettings } from './owner-store';
import { contentReview } from './content-review';
import { ownerOps } from './owner-ops';
import { ownerRouter } from './owner-router';

/** Navigation is declared once here; the router reveals only entries the signed-in role may use. */
export const OWNER_NAV: Array<{ group: string; items: Array<{ id: string; permission: string }> }> = [
  { group: 'today', items: [{ id: 'today', permission: 'report:read' }, { id: 'tasks', permission: 'campaign:read' }, { id: 'metrics', permission: 'report:read' }] },
  { group: 'ops', items: [{ id: 'approvals', permission: 'brand:approve' }, { id: 'content', permission: 'campaign:read' }, { id: 'campus', permission: 'campaign:read' }, { id: 'members', permission: 'outreach:read' }, { id: 'reviews', permission: 'report:read' }] },
  { group: 'store', items: [{ id: 'settings', permission: 'brand:read' }] }
];

export const ownerI18n = mergeDicts(commonDict, ownerDict, opsDict);

export function renderOwnerPage(): RenderedPage {
  const nav = OWNER_NAV.map(g => `<span class="nav-group" data-i18n="nav.group.${g.group}"></span>${g.items.map(i => `<a class="nl" href="#${i.id}" data-nav="${i.id}" data-permission="${i.permission}" hidden><span data-i18n="nav.${i.id}"></span><span class="count" data-count="${i.id}" hidden></span></a>`).join('')}`).join('');
  return renderV2({
    surface: 'owner', title: 'ADDA', css: loginCss + ownerCss, dict: ownerI18n, defaultLang: 'zh-CN',
    body: loginHtml('owner.title', langSwitch())
      + `<div class="shell" id="app" hidden><nav class="nav" data-i18n-aria="owner.title"><a class="nav-logo" href="#today"><b>ADDA</b><small data-i18n="shell.tagline"></small></a><div class="nav-links">${nav}</div><div class="nav-foot"><b id="user-name"></b><small id="user-role"></small><button id="signout" class="btn-text btn-sm" type="button" data-i18n="shell.signout"></button></div></nav>`
      + `<div class="main"><div id="mode-bar" class="mode-bar" data-i18n="shell.demoBar" hidden></div><header class="topbar"><h1 id="page-title"></h1><div class="topbar-r">${langSwitch()}<select id="store-switch" data-i18n-aria="shell.store"></select><a id="new-task" class="btn btn-primary" href="#today" data-i18n="owner.newTask" hidden></a></div></header><main id="view" class="content" tabindex="-1"><p class="loading" data-i18n="shell.loading"></p></main></div></div>`,
    script: clientScript(clientKit, ownerTasks, ownerToday, ownerData, ownerSettings, contentReview, ownerOps, ownerRouter)
  });
}
