/** Browser kit shared by every v2 surface. Serialized with Function#toString, so it must be
 * self-contained: no imports, no closures over module scope. */
export function clientKit() {
  const LANGS = ['en', 'zh-CN', 'bn'];
  // Latin digits everywhere keep figures identical across the three languages.
  const INTL: Record<string, string> = { en: 'en-US', 'zh-CN': 'zh-CN', bn: 'bn-BD-u-nu-latn' };
  const dict: Record<string, string[]> = JSON.parse(document.getElementById('i18n')?.textContent || '{}');
  const state: Record<string, any> = { me: null, storeId: '', busy: false, dirty: false };
  const saved = (() => { try { return localStorage.getItem('adda-lang'); } catch { return null; } })();
  const browser = (navigator.language || '').toLowerCase().startsWith('zh') ? 'zh-CN' : (navigator.language || '').toLowerCase().startsWith('bn') ? 'bn' : '';
  state.lang = LANGS.includes(saved || '') ? saved : document.body.dataset.defaultLang || browser || 'en';
  const langHooks: Array<() => void> = [];

  const $ = (id: string) => document.getElementById(id) as HTMLElement;
  const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  function t(key: string, vars: Record<string, unknown> = {}) {
    const entry = dict[key];
    const text = entry ? entry[LANGS.indexOf(state.lang)] ?? entry[0] : key;
    return text.replace(/\{(\w+)\}/g, (_: string, name: string) => String(vars[name] ?? ''));
  }
  const has = (key: string) => key in dict;
  const codeText = (code: string) => has('err.' + code) ? t('err.' + code) : code;
  const errorText = (e: any) => (e?.code && has('err.' + e.code) ? t('err.' + e.code) : e?.message) || t('err.generic');
  const can = (permission: string) => Boolean(state.me?.actor?.permissions?.includes(permission));
  const locale = () => INTL[state.lang] || 'en-US';

  async function api(path: string, method = 'GET', body?: unknown): Promise<any> {
    let res: Response;
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (state.me?.csrf_token) headers['x-csrf-token'] = state.me.csrf_token;
    try { res = await fetch(path, { method, credentials: 'same-origin', headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch { throw { message: t('err.network') }; }
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json() : null;
    if (!res.ok) throw { code: data?.error_code, message: has('err.' + data?.error_code) ? t('err.' + data.error_code) : t('err.withCode', { code: data?.error_code || res.status }), data, status: res.status };
    return data;
  }
  const scoped = (path: string) => path + (path.includes('?') ? '&' : '?') + 'store_id=' + encodeURIComponent(state.storeId);

  function moneyParts(minor: number | null | undefined, currency = state.currency || 'BDT') {
    if (minor === null || minor === undefined || !Number.isFinite(minor)) return null;
    return { value: new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 }).format(minor / 100), unit: currency };
  }
  function money(minor: number | null | undefined, currency?: string) { const p = moneyParts(minor, currency); return p ? p.value + ' ' + p.unit : '—'; }
  function when(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }) {
    if (!iso) return '—';
    try { return new Intl.DateTimeFormat(locale(), { ...opts, timeZone: state.timezone || 'Asia/Dhaka' }).format(new Date(iso)); } catch { return iso; }
  }
  function ago(iso: string | null | undefined) {
    if (!iso) return '';
    const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
    if (minutes < 1) return t('common.justNow');
    if (minutes < 60) return t('common.minAgo', { n: minutes });
    if (minutes < 1440) return t('common.hAgo', { n: Math.floor(minutes / 60) });
    return when(iso, { month: 'short', day: 'numeric' });
  }
  const pct = (v: number) => new Intl.NumberFormat(locale(), { style: 'percent', maximumFractionDigits: v >= 0.1 ? 0 : 1 }).format(v);

  /** Re-applies every server-rendered label; dynamic views re-render through `onLang` hooks. */
  function applyLang() {
    document.documentElement.lang = state.lang;
    document.querySelectorAll<HTMLElement>('[data-i18n]').forEach(n => { n.textContent = t(n.dataset.i18n!); });
    document.querySelectorAll<HTMLInputElement>('[data-i18n-ph]').forEach(n => { n.placeholder = t(n.dataset.i18nPh!); });
    document.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach(n => { n.setAttribute('aria-label', t(n.dataset.i18nAria!)); });
    document.querySelectorAll<HTMLElement>('[data-lang]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === state.lang)));
  }
  function setLang(lang: string) {
    if (!LANGS.includes(lang) || lang === state.lang) return;
    if (state.dirty && !confirm(t('shell.discardLang'))) return;
    state.dirty = false; state.lang = lang;
    try { localStorage.setItem('adda-lang', lang); } catch { /* preference only */ }
    applyLang(); langHooks.forEach(fn => fn());
  }
  document.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-lang]'); if (b) setLang(b.dataset.lang!); });

  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  function toast(text: string, isError = false) {
    let node = document.getElementById('toast');
    if (!node) { node = document.createElement('div'); node.id = 'toast'; node.setAttribute('role', 'status'); document.body.append(node); }
    node.className = 'toast' + (isError ? ' err' : ''); node.textContent = text; node.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { node!.hidden = true; }, 4500);
  }
  function flash(container: HTMLElement | null, text: string) {
    if (!container) { toast(text, true); return; }
    let node = container.querySelector<HTMLElement>(':scope > .flash');
    if (!node) { node = document.createElement('div'); node.className = 'notice notice-err flash'; node.setAttribute('role', 'alert'); container.prepend(node); }
    node.textContent = text; node.scrollIntoView({ block: 'nearest' });
  }
  /** Serializes user actions: one request in flight, buttons re-enabled afterwards, errors surfaced. */
  async function run(task: () => Promise<void>, onError?: (e: any) => void): Promise<boolean> {
    if (state.busy) { toast(t('common.busy')); return false; }
    state.busy = true;
    try { await task(); }
    catch (e: any) { if (onError) onError(e); else toast(errorText(e), true); }
    finally { state.busy = false; document.querySelectorAll<HTMLButtonElement>('button[data-busy]').forEach(b => { b.disabled = false; b.removeAttribute('data-busy'); }); }
    return true;
  }
  function lock(button: HTMLElement | null | undefined) { if (button instanceof HTMLButtonElement) { button.disabled = true; button.setAttribute('data-busy', ''); } }
  function form(formEl: HTMLFormElement) { const f = new FormData(formEl); return { f, val: (k: string) => String(f.get(k) ?? '').trim(), all: (k: string) => f.getAll(k).map(String) }; }
  /** crypto.randomUUID only exists in secure contexts; the demo is also served over plain http, where
   * getRandomValues still works. Request keys only need to be unique, not secret. */
  const uuid = (): string => {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
  /** navigator.clipboard is also secure-context only; fall back to a selected textarea. */
  async function copyText(text: string): Promise<void> {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return; }
    const area = document.createElement('textarea');
    area.value = text; area.setAttribute('readonly', ''); area.style.position = 'fixed'; area.style.opacity = '0';
    document.body.append(area); area.select();
    const ok = document.execCommand('copy'); area.remove();
    if (!ok) throw { message: t('err.copyFailed') };
  }
  /** localStorage can throw (private mode, blocked storage); preferences then simply do not persist. */
  const storeGet = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
  const storeSet = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* preference only */ } };
  /** Converts a wall-clock value from a date/datetime-local input into UTC using the store's timezone,
   * not the browser's. `endOfDay` turns a bare date into 23:59:59 store time. */
  function zonedIso(value: string, endOfDay = false): string | undefined {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(value || '');
    if (!m) return undefined;
    const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
    const [h, mi, sec] = m[4] ? [Number(m[4]), Number(m[5]), 0] : endOfDay ? [23, 59, 59] : [0, 0, 0];
    const wall = Date.UTC(y, mo, d, h, mi, sec);
    const tz = state.timezone || 'UTC';
    const offset = (instant: number) => {
      const parts: Record<string, number> = {};
      for (const p of new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(instant))) if (p.type !== 'literal') parts[p.type] = Number(p.value);
      return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - instant;
    };
    const first = wall - offset(wall);
    return new Date(wall - offset(first)).toISOString();
  }
  const onLang = (fn: () => void) => { langHooks.push(fn); };

  return { state, $, esc, t, has, codeText, errorText, can, api, scoped, money, moneyParts, when, ago, pct, locale, applyLang, setLang, onLang, toast, flash, run, lock, form, uuid, copyText, storeGet, storeSet, zonedIso };
}
export type Kit = ReturnType<typeof clientKit>;
