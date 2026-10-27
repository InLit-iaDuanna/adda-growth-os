import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { request as requestHttp } from 'node:http';
import { request as requestHttps } from 'node:https';
import type { TaskModelSettings } from '../../domain/src/work-tasks';
import { DomainError, requireCondition } from '../../domain/src/validation';

const privateIp = (ip: string) => /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.|::|f[cd]|fe[89ab]|::ffff:)/i.test(ip);
/** Loopback model servers are allowed only where the operator opted in (tests, an explicitly local install);
 * a hosted server must never let a store owner point it at its own ports. */
export function selectModelAddresses(hostname: string, addresses: { address: string; family: number }[], errorStatus = 503, allowLoopback = false) {
  const local = allowLoopback && ['localhost', '127.0.0.1', '::1'].includes(hostname);
  const allowed = addresses.filter(a => local || !privateIp(a.address));
  requireCondition(allowed.length > 0, 'model_private_address_blocked', errorStatus);
  return allowed;
}
export async function validateModelUrl(raw: string, resolveDns = true, allowLoopback = false): Promise<string> {
  let url: URL;
  try { url = new URL(raw); } catch { throw new DomainError('model_url_invalid', 400); }
  const local = allowLoopback && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  requireCondition(!url.username && !url.password && !url.search && !url.hash && (url.protocol === 'https:' || (local && url.protocol === 'http:')), 'model_url_invalid', 400);
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  if (!local && (resolveDns || isIP(hostname))) {
    const addresses = isIP(hostname) ? [{ address: hostname, family: isIP(hostname) }] : await lookup(hostname, { all: true }).catch(() => { throw new DomainError('model_dns_failed', 400); });
    selectModelAddresses(hostname, addresses, 400, allowLoopback);
  }
  return url.toString().replace(/\/+$/, '');
}

function encryptionKey(secret: string) { return createHash('sha256').update('task-model-key:v1:' + secret).digest(); }
export function sealModelKey(raw: string, secret: string, scope: string): string {
  if (!raw) return '';
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', encryptionKey(secret), iv);
  cipher.setAAD(Buffer.from(scope));
  const value = Buffer.concat([cipher.update(raw, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), value]).toString('base64');
}
function openKey(value: string, secret: string, scope: string): string {
  if (!value) return '';
  try {
    const bytes = Buffer.from(value, 'base64'), cipher = createDecipheriv('aes-256-gcm', encryptionKey(secret), bytes.subarray(0, 12));
    cipher.setAAD(Buffer.from(scope)); cipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8');
  } catch { throw new DomainError('model_key_unreadable', 409); }
}
export function publicModelSettings(s?: TaskModelSettings) {
  if (!s) return { mode: 'template', baseUrl: '', model: '', keyConfigured: false, maxTokens: 2048, timeoutMs: 60000, tokenField: 'max_tokens' };
  const { encryptedKey, tenantId: _tenantId, storeId: _storeId, ...settings } = s;
  return { ...settings, keyConfigured: !!encryptedKey };
}

/** Explicit Chat Completions JSON contract; no tools, redirects or template fallback. */
export async function callCompatibleModel(s: TaskModelSettings, secret: string, prompt: string, allowLoopback = false): Promise<unknown> {
  const endpoint = await validateModelUrl(s.baseUrl, false, allowLoopback);
  const key = openKey(s.encryptedKey, secret, `${s.tenantId}:${s.storeId}`);
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), s.timeoutMs);
  try {
    const url = new URL(`${endpoint}/chat/completions`);
    const body = JSON.stringify({ model: s.model, messages: [{ role: 'system', content: 'Return one JSON object only. Use only the supplied approved facts. Do not invoke tools or invent prices, discounts, dates, people, metrics or approval.' }, { role: 'user', content: prompt }], response_format: { type: 'json_object' }, [s.tokenField]: s.maxTokens });
    const payload = await new Promise<Buffer>((resolve, reject) => {
      const request = (url.protocol === 'https:' ? requestHttps : requestHttp)(url, { method: 'POST', signal: abort.signal,
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), ...(key ? { authorization: `Bearer ${key}` } : {}) },
        // Validate the exact address used by this connection, closing the DNS-rebinding gap.
        lookup: (hostname, options, callback) => {
          void lookup(hostname, { all: true }).then(addresses => {
            const allowed = selectModelAddresses(hostname, addresses, 503, allowLoopback);
            if (options.all) callback(null, allowed);
            else callback(null, allowed[0].address, allowed[0].family);
          }).catch(error => callback(error instanceof DomainError ? error : new DomainError('model_dns_failed', 503), '', 4));
        }
      }, response => {
        const status = response.statusCode || 0;
        if (status < 200 || status >= 300) { response.resume(); reject(new DomainError(status === 401 || status === 403 ? 'model_auth_failed' : status === 429 ? 'model_rate_limited' : status >= 300 && status < 400 ? 'model_redirect_blocked' : 'model_http_failed', 503)); return; }
        let bytes = 0; const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => { bytes += chunk.length; if (bytes > 512000) { request.destroy(); reject(new DomainError('model_response_too_large', 503)); } else chunks.push(chunk); });
        response.on('end', () => resolve(Buffer.concat(chunks))); response.on('error', reject);
      });
      request.on('error', reject); request.end(body);
    });
    let envelope: any;
    try { envelope = JSON.parse(payload.toString('utf8')); } catch { throw new DomainError('model_response_invalid', 503); }
    const choice = envelope?.choices?.[0];
    requireCondition(choice?.finish_reason === 'stop' && typeof choice.message?.content === 'string' && !choice.message?.tool_calls?.length, 'model_output_incomplete', 503);
    try { return JSON.parse(choice.message.content); } catch { throw new DomainError('model_json_invalid', 503); }
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw new DomainError(abort.signal.aborted ? 'model_timeout' : 'model_connection_failed', 503);
  } finally { clearTimeout(timer); }
}
