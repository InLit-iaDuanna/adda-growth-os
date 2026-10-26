import { randomBytes } from 'node:crypto';
import { v2Base, v2Tokens } from './theme';
import { LANGS, type Dict, type Lang } from './i18n/common';

export interface V2Document {
  surface: 'owner' | 'staff' | 'review' | 'consumer';
  title: string;
  css: string;
  body: string;
  /** Browser code, already serialized. Runs after the body with the page nonce. */
  script: string;
  /** Interface strings for this surface; every key carries English, Chinese and Bengali. */
  dict: Dict;
  defaultLang: Lang;
}

export interface RenderedPage { html: string; csp: string }

/** Every v2 page is self-contained: one inline style and one inline script, both bound to a
 * per-response nonce so the CSP forbids every other inline or third-party script. The dictionary
 * travels as inert JSON (never executed), so language switching needs no extra request. */
export function renderV2(doc: V2Document): RenderedPage {
  const nonce = randomBytes(16).toString('base64');
  const i18n = JSON.stringify(doc.dict).replace(/</g, '\\u003c');
  const html = `<!doctype html><html lang="${doc.defaultLang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="strict-origin-when-cross-origin"><title>${escapeHtml(doc.title)}</title><style nonce="${nonce}">${v2Tokens}${v2Base}${doc.css}</style></head><body data-surface="${doc.surface}" data-default-lang="${doc.defaultLang}">${doc.body}<script type="application/json" id="i18n">${i18n}</script><script nonce="${nonce}">${doc.script}</script></body></html>`;
  const csp = [
    "default-src 'self'",
    `script-src 'nonce-${nonce}'`,
    `style-src 'nonce-${nonce}'`,
    "img-src 'self' data:",
    "connect-src 'self'",
    "font-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "object-src 'none'"
  ].join('; ');
  return { html, csp };
}

/** Merges dictionaries, refusing duplicate keys so one string can never silently shadow another. */
export function mergeDicts(...dicts: Dict[]): Dict {
  const merged: Record<string, Dict[string]> = {};
  for (const dict of dicts) for (const [key, value] of Object.entries(dict)) {
    if (key in merged) throw new Error(`duplicate i18n key: ${key}`);
    merged[key] = value;
  }
  return merged;
}

/** Same three-language switcher on every surface; the client kit wires `[data-lang]`. */
export function langSwitch(): string {
  const names: Record<Lang, string> = { en: 'EN', 'zh-CN': '中文', bn: 'বাংলা' };
  return `<div class="lang-switch" role="group" data-i18n-aria="lang.label">${LANGS.map(l => `<button type="button" data-lang="${l}" lang="${l}" aria-pressed="false">${names[l]}</button>`).join('')}</div>`;
}

/** Serializes browser entry points: the shared kit first, then each module receiving it. */
export function clientScript(...parts: Array<(...args: any[]) => unknown>): string {
  const [kit, ...apps] = parts;
  return `function __name(t,v){Object.defineProperty(t,'name',{value:v,configurable:true});return t}`
    + `const K=(${kit.toString()})();`
    + apps.map(app => `(${app.toString()})(K);`).join('')
    + 'K.applyLang();';
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c);
}
