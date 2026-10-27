import { clientKit } from './client-kit';
import { clientScript, langSwitch, mergeDicts, renderV2, type RenderedPage } from './document';
import { commonDict } from './i18n/common';
import { ownerDict } from './i18n/owner';
import { opsDict } from './i18n/ops';
import { chatDict } from './i18n/chat';
import { loginCss, loginHtml } from './login';
import { ownerCss } from './owner-styles';
import { chatCss } from './chat-styles';
import { ownerTasks } from './owner-tasks';
import { ownerData, ownerSettings } from './owner-store';
import { contentReview } from './content-review';
import { ownerOps } from './owner-ops';
import { agentMap } from './agent-map';
import { chatMessages } from './chat-messages';
import { chatApp } from './chat-app';
import { ownerDashboard } from './owner-dashboard';
import { ownerConnections } from './owner-connections';
import { ownerTeam } from './owner-team';
import { workspaceCss } from './workspace-styles';

export const assistantI18n = mergeDicts(commonDict, ownerDict, opsDict, chatDict);

/** `/assistant`: the conversation is the main way in — the Agent works underneath, decides what to do and shows
 * its real pipeline. The workspace pages (dashboard with analysis and the demo simulator, tasks, members, customer
 * voice, store profile, store management) sit in the rail; the Agent can also open them as cards in the thread. */
export function renderAssistantPage(): RenderedPage {
  return renderV2({
    surface: 'owner', title: 'ADDA', css: loginCss + ownerCss + chatCss + workspaceCss, dict: assistantI18n, defaultLang: 'zh-CN',
    body: loginHtml('owner.title', langSwitch())
      + `<div class="shell" id="app" hidden>
<aside class="rail" id="rail" data-i18n-aria="chat.history"><a class="brand" href="/assistant"><b>ADDA</b><small data-i18n="chat.title"></small></a>
<button type="button" class="new-chat" id="new-chat">＋ <span data-i18n="chat.new"></span></button>
<nav class="ws" id="ws-nav" data-i18n-aria="nav.ws.label"></nav>
<p class="rail-h" data-i18n="chat.recent"></p>
<nav class="threads" id="threads" data-i18n-aria="chat.history"></nav>
<div class="rail-foot"><select id="store-switch" data-i18n-aria="shell.store"></select><b id="user-name"></b><small id="user-role"></small> <button id="signout" class="btn-text btn-sm" type="button" data-i18n="shell.signout"></button></div></aside>
<div class="main">
<header class="top"><button type="button" class="rail-toggle" id="rail-toggle" data-i18n-aria="chat.menu">☰</button><h1 id="thread-title"></h1>${langSwitch()}</header>
<main class="thread" id="thread"><div class="col"><div id="msgs" class="msgs" aria-live="polite"></div><section id="tool" class="tool" hidden></section></div></main>
<main class="workspace" id="workspace" hidden></main>
<div class="dock" id="dock"><div class="quick" id="chips"></div>
<form id="chat-form" class="box"><textarea id="chat-text" rows="1" maxlength="4000" data-i18n-ph="chat.placeholder" data-i18n-aria="chat.inputLabel"></textarea>
<div class="bar"><span class="out" id="out" role="group" data-i18n-aria="chat.output"></span><button class="send" data-i18n-aria="chat.send">↑</button></div></form>
<p class="hint" data-i18n="chat.hint"></p></div></div></div>`,
    script: clientScript(clientKit, ownerTasks, ownerData, ownerSettings, contentReview, ownerOps, ownerDashboard, ownerConnections, ownerTeam, agentMap, chatMessages, chatApp)
  });
}
