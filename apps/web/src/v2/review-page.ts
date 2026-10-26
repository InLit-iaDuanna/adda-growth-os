import { clientKit } from './client-kit';
import { clientScript, mergeDicts, renderV2, type RenderedPage } from './document';
import { commonDict } from './i18n/common';
import { ownerDict } from './i18n/owner';
import { opsDict } from './i18n/ops';
import { surfaceDict } from './i18n/surfaces';
import { loginCss } from './login';
import { reviewCss } from './surface-styles';
import { contentReview } from './content-review';
import { surfaceBody, surfaceSession } from './surface-session';

export const reviewI18n = mergeDicts(commonDict, ownerDict, opsDict, surfaceDict);

/** Language review: a focused queue for local reviewers and approvers. Reuses the owner content
 * reviewer, without export (publication stays with the store manager). */
export function renderReviewPage(): RenderedPage {
  return renderV2({
    surface: 'review', title: 'ADDA · Language Review', css: loginCss + reviewCss, dict: reviewI18n, defaultLang: 'zh-CN',
    body: surfaceBody('rv.title', 'rv.sub', 'review'),
    script: clientScript(clientKit, reviewSetup, contentReview, reviewRouter, surfaceSession)
  });
}

export function reviewSetup(K: any): void {
  const { can, state } = K;
  K.o = { pages: {}, submit: {}, click: {}, submitPrefix: [] as any[], reviewOnly: true, backLink: '#', contentLink: (id: string) => '#c/' + id } as any;
  K.o.allowed = () => can('brand:approve') || state.me?.role === 'LOCAL_REVIEWER';
  K.o.deniedKey = 'rv.denied';
  K.o.demoEmail = 'reviewer@demo.adda.local';
}

export function reviewRouter(K: any): void {
  const { esc, t } = K;
  const O = K.o;
  O.render = async (token: number) => {
    const [page, id] = location.hash.slice(1).split('/');
    if (page === 'c' && id) { await O.pages.revision(id, token); return; }
    O.revisionTab = 0;
    O.title(t('rv.title'));
    const items = O.pendingOf(await O.loadContent());
    if (token !== O.epoch) return;
    O.view(`<p class="notice">${esc(t('rv.notice'))}</p><div class="page-head"><h2>${esc(t('rv.queue', { n: items.length }))}</h2></div>${O.contentRows(items, t('rv.empty'))}`);
  };
  let lastHash = location.hash;
  window.addEventListener('hashchange', () => {
    if (location.hash === lastHash) return;
    if (K.state.dirty && !confirm(t('shell.discardLeave'))) { history.replaceState(null, '', lastHash || location.pathname); return; }
    lastHash = location.hash; K.state.dirty = false; void O.route();
  });
}
