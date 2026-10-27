import assert from 'node:assert/strict';
import { chmod, mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parseAcpSse, runCodeBuddyRole } from '../packages/adapters/src/codebuddy';
import type { AppConfig } from '../packages/adapters/src/config';

const config = (codebuddyBin: string, aiProvider: 'codebuddy_cli' | 'deterministic_offline'): AppConfig => ({
  mode: 'test', host: '127.0.0.1', port: 0, dataFile: '/tmp/adda-codebuddy-test.json', sessionSecret: 'test-session-secret-that-is-at-least-32-characters',
  sessionTtlSeconds: 3600, workerHeartbeatSeconds: 10, allowTestOutbox: true, hideDemoLogin: false, databaseAdapter: 'file-dev', aiProvider,
  codebuddyBin, codebuddyModel: 'synthetic-test-model', codebuddyTimeoutMs: 2_000, codebuddyMaxOutputBytes: 100_000
});

test('CodeBuddy provider is disabled unless explicitly selected', async () => {
  const result = await runCodeBuddyRole(config('missing-binary', 'deterministic_offline'), { role: 'data_generator', prompt: '{}' });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.errorCode, 'provider_disabled');
});

test('CodeBuddy provider executes without a shell and unwraps structured JSON', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'adda-codebuddy-'));
  const binary = path.join(directory, 'fake-codebuddy');
  await writeFile(binary, '#!/usr/bin/env node\nprocess.stdout.write(JSON.stringify({type:"result",result:JSON.stringify({rows:[{id:"synthetic-1"}],notes:[]})}));\n');
  await chmod(binary, 0o755);
  const result = await runCodeBuddyRole(config(binary, 'codebuddy_cli'), { role: 'data_generator', conversationId: 'data-test-1', prompt: '{"synthetic":true}' });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.conversationId, 'data-test-1');
    assert.deepEqual(result.value, { rows: [{ id: 'synthetic-1' }], notes: [] });
    assert.deepEqual(result.checks, { transport_ok: true, parse_ok: true, schema_ok: true, evidence_ok: null, policy_ok: null, human_review_status: 'not_assessed' });
  }
});

test('CodeBuddy provider rejects parseable JSON that violates the role contract', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'adda-codebuddy-invalid-'));
  const binary = path.join(directory, 'fake-codebuddy');
  await writeFile(binary, '#!/usr/bin/env node\nprocess.stdout.write(JSON.stringify({structured_output:{rows:[],extra:true}}));\n');
  await chmod(binary, 0o755);
  const result = await runCodeBuddyRole(config(binary, 'codebuddy_cli'), { role: 'data_generator', prompt: '{}' });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.errorCode, 'schema_invalid');
    assert.deepEqual(result.checks, { transport_ok: true, parse_ok: true, schema_ok: false, evidence_ok: null, policy_ok: null, human_review_status: 'not_assessed' });
  }
});

test('CodeBuddy CLI 2.x message array: only the StructuredOutput tool is enabled and the final result is used', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'adda-codebuddy-array-'));
  const binary = path.join(directory, 'fake-codebuddy');
  // Mirrors CodeBuddy CLI 2.164 `--output-format json`: a message log ending in a `result` record.
  await writeFile(binary, `#!/usr/bin/env node
const args = process.argv.slice(2), tools = args[args.indexOf('--tools') + 1];
const done = tools === 'StructuredOutput' ? { structured_output: { status: 'pass', issues: [], evidence_refs: [] }, result: '' } : { result: 'StructuredOutput tool unavailable' };
process.stdout.write(JSON.stringify([
  { type: 'message', role: 'user', content: [{ type: 'input_text', text: '{"status":"fail","issues":[],"evidence_refs":[]}' }] },
  { type: 'function_call', name: 'StructuredOutput', arguments: '{}' },
  { type: 'result', subtype: 'success', is_error: false, ...done }
]));
`);
  await chmod(binary, 0o755);
  const result = await runCodeBuddyRole(config(binary, 'codebuddy_cli'), { role: 'reviewer', prompt: '{}' });
  assert.equal(result.ok, true);
  if (result.ok) assert.deepEqual(result.value, { status: 'pass', issues: [], evidence_refs: [] });
});

test('CodeBuddy CLI result marked is_error is a process failure, not a schema guess', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'adda-codebuddy-error-'));
  const binary = path.join(directory, 'fake-codebuddy');
  await writeFile(binary, '#!/usr/bin/env node\nprocess.stdout.write(JSON.stringify([{type:"result",subtype:"error_max_turns",is_error:true,result:"Authentication required"}]));\n');
  await chmod(binary, 0o755);
  const result = await runCodeBuddyRole(config(binary, 'codebuddy_cli'), { role: 'reviewer', prompt: '{}' });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.errorCode, 'process_failed');
    assert.match(result.message, /Authentication required/);
  }
});

test('CodeBuddy CLI that is not logged in reports a login failure', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'adda-codebuddy-login-'));
  const binary = path.join(directory, 'fake-codebuddy');
  await writeFile(binary, '#!/usr/bin/env node\nprocess.stdout.write("Authentication required. Please use /login command to sign in to your account\\n");\n');
  await chmod(binary, 0o755);
  const result = await runCodeBuddyRole(config(binary, 'codebuddy_cli'), { role: 'reviewer', prompt: '{}' });
  assert.equal(result.ok, false);
  if (!result.ok) { assert.equal(result.errorCode, 'auth_required'); assert.match(result.message, /未登录/); }
});

test('CodeBuddy CLI that reports 401 on stderr with exit code 0 is a login failure, not invalid JSON', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'adda-codebuddy-login-stderr-'));
  const binary = path.join(directory, 'fake-codebuddy');
  await writeFile(binary, '#!/usr/bin/env node\nprocess.stderr.write("401 Authentication required. Please use /login\\n");\n');
  await chmod(binary, 0o755);
  const result = await runCodeBuddyRole(config(binary, 'codebuddy_cli'), { role: 'reviewer', prompt: '{}' });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.errorCode, 'auth_required');
});

test('CodeBuddy Web ACP parser collects JSON-RPC SSE frames', () => {
  const frames = parseAcpSse('event: message\ndata: {"jsonrpc":"2.0","method":"session/update"}\n\n:keepalive\n\n' + 'data: {"jsonrpc":"2.0","id":1,"result":{"ok":true}}\n\n');
  assert.deepEqual(frames, [{ jsonrpc: '2.0', method: 'session/update' }, { jsonrpc: '2.0', id: 1, result: { ok: true } }]);
});

test('CodeBuddy Web ACP uses an isolated plan session and preserves role validation', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body?: Record<string, unknown> }> = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const method = String(init?.method || 'GET');
    let body: Record<string, unknown> | undefined;
    if (typeof init?.body === 'string' && init.body) body = JSON.parse(init.body) as Record<string, unknown>;
    calls.push({ url, method, body });
    if (url.endsWith('/api/v1/acp/connect')) return new Response(JSON.stringify({ connectionId: 'test-connection' }), { status: 200 });
    if (method === 'DELETE') return new Response('{}', { status: 200 });
    const rpcMethod = body?.method;
    const id = body?.id;
    let result: unknown = {};
    if (rpcMethod === 'session/new') result = { sessionId: 'test-session' };
    if (rpcMethod === 'session/prompt') {
      const text = JSON.stringify({ rows: [], notes: [] });
      const sse = `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: 'test-session', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } } })}\n\n` +
        `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: 'test-session', update: { sessionUpdate: 'session_end', stopReason: 'end_turn' } } })}\n\n` +
        `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id, result: { stopReason: 'end_turn' } })}\n\n`;
      return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }
    const sse = `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id, result })}\n\n`;
    return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }) as typeof fetch;
  try {
    const result = await runCodeBuddyRole({ ...config('unused', 'codebuddy_cli'), codebuddyTransport: 'web_acp', codebuddyWebUrl: 'http://codebuddy.test', codebuddyWebCwd: '/tmp/adda' }, { role: 'data_generator', prompt: '{}' });
    assert.equal(result.ok, true);
    if (result.ok) assert.deepEqual(result.value, { rows: [], notes: [] });
    assert.deepEqual(calls.map(call => call.body?.method).filter(Boolean), ['initialize', 'session/new', 'session/set_model', 'session/set_mode', 'session/set_config_option', 'session/prompt']);
    const newSession = calls.find(call => call.body?.method === 'session/new')?.body?.params as Record<string, unknown>;
    assert.equal(newSession.cwd, '/tmp/adda');
    const mode = calls.find(call => call.body?.method === 'session/set_mode')?.body?.params as Record<string, unknown>;
    assert.equal(mode.modeId, 'plan');
    assert.equal(calls.at(-1)?.method, 'DELETE');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('CodeBuddy Web ACP timeout covers a stalled response body', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (): Promise<Response> => ({ ok: true, status: 200, text: async () => await new Promise<string>(() => undefined) } as Response)) as typeof fetch;
  try {
    const started = Date.now();
    const result = await runCodeBuddyRole({ ...config('unused', 'codebuddy_cli'), codebuddyTransport: 'web_acp', codebuddyWebUrl: 'http://codebuddy.test', codebuddyWebCwd: '/tmp/adda', codebuddyTimeoutMs: 1_000 }, { role: 'data_generator', prompt: '{}' });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.errorCode, 'timeout');
      assert.equal(result.checks.transport_ok, false);
    }
    assert.ok(Date.now() - started < 4_000, 'stalled ACP response must honor the configured timeout');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
