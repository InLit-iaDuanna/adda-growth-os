import { storeLocalToIso, isoToStoreLocal } from '../../../../packages/domain/src/store-time';
import { cashierPage } from './pages/cashier';
import { controlPage } from './pages/control';
import { voicePage } from './pages/voice';
import { campusPage } from './pages/campus';
import { crmPage } from './pages/crm';
import { importsPage } from './pages/imports';
import { contentPage } from './pages/content';
import { campaignsPage } from './pages/campaigns';
import { brandPage } from './pages/brand';
import { overviewPage } from './pages/overview';
import { workspacePages } from './pages/workspaces';
import { adminCss } from './styles';
import { adminApp } from './admin-app';
import { renderDocument } from './page-shell';
import { installABWorkspace } from './ab-workspace';
import { abWorkspaceCss } from './ab-styles';



export function renderAdminPage(surface: 'admin' | 'staff' | 'review' = 'admin'): string {
  return renderDocument({ surface, lang: 'zh-CN', title: 'ADDA Growth OS · 工作台', css: adminCss + abWorkspaceCss, body: `
<header class="app-header"><a class="brand" href="/admin" aria-label="ADDA 工作台"><img class="brand-symbol" src="/assets/brand/suiwu-lotus-mark.png" alt="SUIWU 随物 Logo"><span><span class="brand-name">ADDA <i>GROWTH OS</i></span><small>SUIWU 随物旗下品牌</small></span></a><div class="header-actions"><button id="nav-toggle" class="btn secondary small" type="button" aria-expanded="false" aria-controls="workspace-nav">菜单</button><button id="review-entry" class="task-entry" type="button" data-page="review" aria-label="待审批" aria-current="false" hidden><span>待审批</span><span id="review-count-header" class="nav-count" hidden></span></button><label class="store-switch">门店<select id="workspace-store" aria-label="当前门店" disabled><option>登录后选择</option></select></label><span id="mode" class="chip">连接中</span><span id="user-label"></span><span class="language-switch"><button class="btn secondary small" id="lang-zh" type="button" aria-pressed="true">中文</button><button class="btn secondary small" id="lang-en" type="button" aria-pressed="false">English</button></span><button class="btn secondary small" id="logout" hidden>退出登录</button></div></header>
<div class="wrap"><div id="notice" class="notice" role="status">正在连接服务…</div><div id="production-empty" class="notice" hidden>空生产库：请先配置品牌资料、门店、菜单和所有者邀请。</div>
<section id="login" class="login"><div class="login-brand" aria-label="SUIWU 母品牌"><img src="/assets/brand/f78fd9085f6bde2ab8101aac1de72da9.jpg" alt="SUIWU 随物 · Lifestyle Medicine Management"><p>ADDA · SUIWU 随物旗下品牌</p></div><div class="card"><p class="eyebrow">Welcome back</p><h1>登录工作台</h1><p class="muted">使用门店账号继续。演示数据与真实业务分开。</p><form id="login-form"><div class="fields"><label class="full">邮箱 / Email<input id="email" type="email" autocomplete="username" required></label><label class="full">密码 / Password<input id="password" type="password" autocomplete="current-password" required></label></div><div class="actions"><button class="btn">登录</button></div></form><p id="login-result" role="status"></p></div></section>
<div id="workspace" class="layout" hidden><nav id="workspace-nav" class="nav" aria-label="工作台模块"><div class="surface-switch"><a href="/admin">运营</a><a href="/review">审核</a><a href="/staff">收银</a></div><div class="nav-section nav-section-primary"><span class="nav-caption">工作台</span><button data-page="home" aria-current="page"><span class="nav-label">首页</span></button></div><div class="nav-section"><span class="nav-caption">工作区</span><button data-page="growth"><span class="nav-label">增长</span></button><button data-page="customers"><span class="nav-label">客户</span></button><button data-page="data"><span class="nav-label">数据</span></button><button data-page="store"><span class="nav-label">现场</span></button><button data-page="brand"><span class="nav-label">品牌</span></button></div></nav><main id="main-content" tabindex="-1">
${overviewPage}
<section class="page access-denied" id="page-access-denied" hidden><p class="eyebrow">ACCESS CONTROL</p><h1>当前入口不可用</h1><p class="lead">你的账号没有访问这个工作区的权限。请返回授权入口，或联系门店负责人。</p><a class="btn" href="/admin">返回运营入口</a></section>
${workspacePages}
${brandPage}
${campaignsPage}
${contentPage}
${importsPage}
${crmPage}
${campusPage}
${voicePage}
${controlPage}
${cashierPage}
</main></div></div>`, script: `function __name(target,value){Object.defineProperty(target,'name',{value,configurable:true});return target}(${adminApp.toString()})(${installABWorkspace.toString()}, {localToIso:${storeLocalToIso.toString()},isoToLocal:${isoToStoreLocal.toString()}});` });
}
