import path from 'node:path';

export type AppMode = 'production' | 'demo' | 'test' | 'local';
export type AiProviderMode = 'deterministic_offline' | 'codebuddy_cli';
export type CodeBuddyEffort = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type CodeBuddyTransport = 'cli' | 'web_acp';

export interface AppConfig {
  mode: AppMode;
  host: string;
  port: number;
  dataFile: string;
  sessionSecret: string;
  sessionTtlSeconds: number;
  workerHeartbeatSeconds: number;
  allowTestOutbox: boolean;
  /** Hides the one-click demo sign-in when a hosted demo has rotated away from the public demo password. */
  hideDemoLogin: boolean;
  /** Lets compatible-model settings point at loopback (tests, or a local install that opts in). Off on hosted servers. */
  allowLoopbackModel?: boolean;
  databaseAdapter: 'file-dev' | 'postgres';
  whatsappAppSecret?: string;
  whatsappVerifyToken?: string;
  whatsappAccessToken?: string;
  whatsappPhoneNumberId?: string;
  whatsappGraphVersion?: string;
  externalWritesEnabled?: boolean;
  /** The deterministic provider is the safe default. Live CLI calls are opt-in. */
  aiProvider: AiProviderMode;
  codebuddyBin: string;
  codebuddyModel: string;
  codebuddyEffort?: CodeBuddyEffort;
  /** CLI `--autocompact` window (e.g. `1m` for the 1M-token context); omitted when unset. */
  codebuddyAutocompact?: string;
  /** Server-side transport for the opt-in CodeBuddy provider. */
  codebuddyTransport?: CodeBuddyTransport;
  /** Local CodeBuddy Web URL. Credentials never leave the server. */
  codebuddyWebUrl?: string;
  /** Working directory sent to isolated CodeBuddy Web sessions. */
  codebuddyWebCwd?: string;
  codebuddyWebToken?: string;
  codebuddyTimeoutMs: number;
  codebuddyMaxOutputBytes: number;
}

function asMode(value: string | undefined): AppMode {
  if (value === 'demo' || value === 'test' || value === 'production' || value === 'local') return value;
  return 'production';
}

function asPositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function asAiProvider(value: string | undefined): AiProviderMode {
  return value === 'codebuddy_cli' ? 'codebuddy_cli' : 'deterministic_offline';
}

function asCodeBuddyEffort(value: string | undefined): CodeBuddyEffort {
  return ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'].includes(value || '') ? value as CodeBuddyEffort : 'low';
}

function asCodeBuddyTransport(value: string | undefined): CodeBuddyTransport {
  return value === 'web_acp' ? 'web_acp' : 'cli';
}

/**
 * Read configuration without silently enabling demo data or external writes.
 * A development fallback secret is intentionally available only outside production.
 */
export function readConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const mode = asMode(env.APP_MODE);
  const dataDir = env.ADDA_DATA_DIR || path.resolve(process.cwd(), 'data');
  const sessionSecret = env.SESSION_SECRET || (mode === 'production' ? '' : 'local-only-development-secret-change-me');
  const databaseAdapter = env.DATABASE_URL ? 'postgres' : 'file-dev';
  return {
    mode,
    host: env.HOST || '127.0.0.1',
    port: asPositiveInt(env.PORT, 3000),
    dataFile: env.ADDA_DATA_FILE || path.join(dataDir, `${mode}-db.json`),
    sessionSecret,
    sessionTtlSeconds: asPositiveInt(env.SESSION_TTL_SECONDS, 8 * 60 * 60),
    workerHeartbeatSeconds: asPositiveInt(env.WORKER_HEARTBEAT_SECONDS, 10),
    allowTestOutbox: mode === 'test' && env.ALLOW_TEST_OUTBOX === 'true',
    hideDemoLogin: env.ADDA_HIDE_DEMO_LOGIN === 'true',
    allowLoopbackModel: mode === 'test' || mode === 'local' || env.ADDA_ALLOW_LOOPBACK_MODEL === 'true',
    databaseAdapter,
    whatsappAppSecret: env.WHATSAPP_APP_SECRET || '',
    whatsappVerifyToken: env.WHATSAPP_VERIFY_TOKEN || '',
    whatsappAccessToken: env.WHATSAPP_ACCESS_TOKEN || '',
    whatsappPhoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID || '',
    whatsappGraphVersion: env.WHATSAPP_GRAPH_VERSION || 'v23.0',
    externalWritesEnabled: env.LIVE_EXTERNAL_WRITES === 'true',
    aiProvider: asAiProvider(env.AI_PROVIDER),
    codebuddyBin: env.CODEBUDDY_BIN || 'codebuddy',
    codebuddyModel: env.CODEBUDDY_MODEL || 'deepseek-v4.1-flash',
    codebuddyEffort: asCodeBuddyEffort(env.CODEBUDDY_EFFORT),
    codebuddyAutocompact: env.CODEBUDDY_AUTOCOMPACT?.trim() || undefined,
    codebuddyTransport: asCodeBuddyTransport(env.CODEBUDDY_TRANSPORT),
    codebuddyWebUrl: env.CODEBUDDY_WEB_URL || 'http://127.0.0.1:64178',
    codebuddyWebCwd: env.CODEBUDDY_WEB_CWD || process.cwd(),
    codebuddyWebToken: env.CODEBUDDY_WEB_TOKEN || '',
    codebuddyTimeoutMs: asPositiveInt(env.CODEBUDDY_TIMEOUT_MS, 120_000),
    codebuddyMaxOutputBytes: asPositiveInt(env.CODEBUDDY_MAX_OUTPUT_BYTES, 2_000_000)
  };
}

export function validateConfig(config: AppConfig): string[] {
  const errors: string[] = [];
  if (config.mode === 'local' && (!['127.0.0.1', '::1', 'localhost'].includes(config.host) || config.sessionSecret.length < 32 || config.allowTestOutbox || config.externalWritesEnabled)) errors.push('local_mode_requires_loopback_secret_and_no_external_writes');
  if (config.mode === 'production' && config.sessionSecret.length < 32) {
    errors.push('SESSION_SECRET must be at least 32 characters in production');
  }
  if (config.mode === 'production' && config.allowTestOutbox) {
    errors.push('test outbox is disabled in production');
  }
  if (config.databaseAdapter === 'postgres') errors.push('postgres_adapter_not_implemented_use_file_dev_explicitly');
  if (!config.codebuddyBin.trim()) errors.push('codebuddy_binary_required');
  if (!config.codebuddyModel.trim()) errors.push('codebuddy_model_required');
  if (config.codebuddyEffort && !['minimal', 'low', 'medium', 'high', 'xhigh', 'max'].includes(config.codebuddyEffort)) errors.push('codebuddy_effort_invalid');
  if (config.codebuddyTransport && !['cli', 'web_acp'].includes(config.codebuddyTransport)) errors.push('codebuddy_transport_invalid');
  if (config.codebuddyAutocompact && !/^(auto|\d{1,7}k?|[1-9]m)$/i.test(config.codebuddyAutocompact)) errors.push('codebuddy_autocompact_invalid');
  if (config.codebuddyTransport === 'web_acp') {
    try { new URL(config.codebuddyWebUrl || ''); } catch { errors.push('codebuddy_web_url_invalid'); }
    if (!(config.codebuddyWebCwd || '').trim()) errors.push('codebuddy_web_cwd_required');
  }
  if (config.codebuddyTimeoutMs < 1_000 || config.codebuddyTimeoutMs > 600_000) errors.push('codebuddy_timeout_out_of_range');
  if (config.codebuddyMaxOutputBytes < 16_384 || config.codebuddyMaxOutputBytes > 10_000_000) errors.push('codebuddy_output_limit_out_of_range');
  if (config.mode === 'production' && config.externalWritesEnabled && (!config.whatsappAppSecret || !config.whatsappAccessToken || !config.whatsappPhoneNumberId)) errors.push('live_external_writes_require_whatsapp_credentials');
  return errors;
}

export function connectorSnapshot(config: AppConfig): Record<string, unknown> {
  return {
    whatsapp: { mode: 'unconfigured', enabled: false, reason: 'credentials_and_approved_template_required' },
    ai: { mode: config.aiProvider, enabled: config.aiProvider === 'codebuddy_cli', provider: config.aiProvider === 'codebuddy_cli' ? `codebuddy-${config.codebuddyTransport || 'cli'}` : 'deterministic-fake', transport: config.aiProvider === 'codebuddy_cli' ? (config.codebuddyTransport || 'cli') : null, endpoint: config.aiProvider === 'codebuddy_cli' && (config.codebuddyTransport || 'cli') === 'web_acp' ? config.codebuddyWebUrl : null, model: config.aiProvider === 'codebuddy_cli' ? config.codebuddyModel : null, external_call: config.aiProvider === 'codebuddy_cli' },
    pos: { mode: 'manual', enabled: true, reason: 'CSV import adapter is available; live connector not configured' },
    testOutbox: { mode: config.allowTestOutbox ? 'demo' : 'disabled', enabled: config.allowTestOutbox }
  };
}
