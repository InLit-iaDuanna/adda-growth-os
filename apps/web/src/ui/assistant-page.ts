import { renderDocument } from './page-shell';
import { assistantCss } from './assistant-styles';
import { assistantApp } from './assistant-app';

export function renderAssistantPage(): string {
  return renderDocument({ lang: 'zh-CN', title: 'ADDA · 店长助理', css: assistantCss,
    body: `<header class="topbar"><a class="wordmark" href="#today">ADDA<small>店长助理</small></a><div class="top-actions"><span id="space-mode" class="tag">连接中</span><select id="store-switch" aria-label="当前门店" hidden></select><span id="username" class="username"></span><button id="signout" class="secondary" hidden>退出</button></div></header><section id="signin" class="login-wrap" hidden><div class="card"><p class="eyebrow">YOUR STORE, ONE WORKSPACE</p><h1>把想法变成下一步</h1><p class="muted">登录后继续门店任务。</p><form id="signin-form"><label>邮箱<input name="email" type="email" autocomplete="username" required></label><label>密码<input name="password" type="password" autocomplete="current-password" required></label><button type="submit">登录</button><button id="demo-login" type="button" class="secondary" hidden>进入演示空间</button></form><p id="signin-error" role="alert"></p></div></section><div class="app-shell" id="assistant" hidden><nav class="main-nav" aria-label="主要入口"><a href="#today" data-nav="today">今天</a><a href="#tasks" data-nav="tasks">工作任务</a><a href="#data" data-nav="data">经营数据</a><a href="#settings" data-nav="settings">门店资料</a><a href="/admin" class="advanced">高级工具 ↗</a></nav><main id="main-content" tabindex="-1"><div class="loading">正在读取门店工作…</div></main></div><div id="toast" class="toast" role="status" hidden></div>`,
    script: `function __name(target,value){Object.defineProperty(target,'name',{value,configurable:true});return target}(${assistantApp.toString()})();` });
}
