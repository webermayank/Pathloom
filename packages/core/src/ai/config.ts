import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AiError, isRemoteProvider, sanitizeBaseUrl } from './ai-errors.js';
import type { AiConfig, AiProviderKind, CredentialStore, EffectiveAiConfig } from './ai.types.js';
import { createSystemCredentialStore } from './credential-store.js';

export const DEFAULT_OLLAMA_CHAT_BASE_URL = 'http://127.0.0.1:11434';
export const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
export const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
export const DEFAULT_AI_TIMEOUT_MS = 45_000;
export const DEFAULT_MAX_CONTEXT_CHARS = 6_000;

export const AI_ENV_VARS = {
  provider: 'PATHLOOM_AI_PROVIDER',
  model: 'PATHLOOM_AI_MODEL',
  baseUrl: 'PATHLOOM_AI_BASE_URL',
  apiKey: 'PATHLOOM_AI_API_KEY',
  geminiApiKey: 'GEMINI_API_KEY',
  timeoutMs: 'PATHLOOM_AI_TIMEOUT_MS',
} as const;

export function getUserAiConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  if (process.platform === 'win32') {
    const appData = env['APPDATA'] ?? path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'Pathloom', 'ai-config.json');
  }
  const xdgConfig = env['XDG_CONFIG_HOME'] ?? path.join(os.homedir(), '.config');
  return path.join(xdgConfig, 'pathloom', 'ai-config.json');
}

export function getDefaultBaseUrl(provider: AiProviderKind): string {
  switch (provider) {
    case 'ollama':
      return DEFAULT_OLLAMA_CHAT_BASE_URL;
    case 'openai':
      return DEFAULT_OPENAI_BASE_URL;
    case 'gemini':
      return DEFAULT_GEMINI_BASE_URL;
    case 'openai-compatible':
      return '';
  }
}

export function isValidProviderKind(raw: string): raw is AiProviderKind {
  return raw === 'ollama' || raw === 'openai' || raw === 'openai-compatible' || raw === 'gemini';
}

export function loadAiConfigFile(configPath = getUserAiConfigPath()): AiConfig | null {
  if (!existsSync(configPath)) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(configPath, 'utf8'));
  } catch {
    throw new AiError(
      `Failed to parse AI configuration at ${configPath}. Run "pathloom ai remove" or fix the JSON.`,
      'AI_INVALID_CONFIG',
    );
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new AiError(`Invalid AI configuration at ${configPath}.`, 'AI_INVALID_CONFIG');
  }

  const record = parsed as Record<string, unknown>;
  const provider = record['provider'];
  const model = record['model'];
  const baseUrl = record['baseUrl'];
  const timeoutMs = record['timeoutMs'];
  const maxContextChars = record['maxContextChars'];

  if (typeof provider !== 'string' || !isValidProviderKind(provider)) {
    throw new AiError(`Invalid AI provider in ${configPath}.`, 'AI_INVALID_CONFIG');
  }
  if (typeof model !== 'string' || model.trim().length === 0) {
    throw new AiError(`Missing AI model in ${configPath}.`, 'AI_INVALID_CONFIG');
  }
  if (typeof baseUrl !== 'string' || baseUrl.trim().length === 0) {
    throw new AiError(`Missing AI baseUrl in ${configPath}.`, 'AI_INVALID_CONFIG');
  }

  const rawConsent = record['remoteConsentProviders'];
  const remoteConsentProviders: AiProviderKind[] = Array.isArray(rawConsent)
    ? rawConsent.filter(
        (item): item is AiProviderKind => typeof item === 'string' && isValidProviderKind(item),
      )
    : [];

  return {
    provider,
    model: model.trim(),
    baseUrl: sanitizeBaseUrl(baseUrl),
    timeoutMs:
      typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs >= 1000
        ? Math.floor(timeoutMs)
        : DEFAULT_AI_TIMEOUT_MS,
    maxContextChars:
      typeof maxContextChars === 'number' &&
      Number.isFinite(maxContextChars) &&
      maxContextChars >= 500
        ? Math.floor(maxContextChars)
        : DEFAULT_MAX_CONTEXT_CHARS,
    ...(remoteConsentProviders.length > 0 ? { remoteConsentProviders } : {}),
  };
}

/**
 * Persists non-secret AI settings only. API keys are never written to disk.
 */
export function saveAiConfigFile(config: AiConfig, configPath = getUserAiConfigPath()): void {
  const dir = path.dirname(configPath);
  mkdirSync(dir, { recursive: true });

  const safeConsent = Array.from(
    new Set((config.remoteConsentProviders ?? []).filter((p) => isValidProviderKind(p))),
  );

  const safeConfig = {
    provider: config.provider,
    model: config.model.trim(),
    baseUrl: sanitizeBaseUrl(config.baseUrl),
    timeoutMs: config.timeoutMs,
    maxContextChars: config.maxContextChars,
    ...(safeConsent.length > 0 ? { remoteConsentProviders: safeConsent } : {}),
  };

  writeFileSync(configPath, `${JSON.stringify(safeConfig, null, 2)}\n`, 'utf8');
}

export function setRemoteConsentForProvider(
  provider: AiProviderKind,
  granted: boolean,
  configPath = getUserAiConfigPath(),
): boolean {
  const existing = loadAiConfigFile(configPath);
  if (!existing) {
    return false;
  }
  const current = new Set(existing.remoteConsentProviders ?? []);
  if (granted) {
    current.add(provider);
  } else {
    current.delete(provider);
  }
  saveAiConfigFile({ ...existing, remoteConsentProviders: Array.from(current) }, configPath);
  return true;
}

export function revokeAllRemoteConsent(configPath = getUserAiConfigPath()): boolean {
  const existing = loadAiConfigFile(configPath);
  if (!existing || !existing.remoteConsentProviders?.length) {
    return false;
  }
  saveAiConfigFile({ ...existing, remoteConsentProviders: [] }, configPath);
  return true;
}

export function removeAiConfigFile(configPath = getUserAiConfigPath()): boolean {
  if (!existsSync(configPath)) {
    return false;
  }
  unlinkSync(configPath);
  return true;
}

export function credentialAccountForProvider(provider: AiProviderKind): string {
  return `provider:${provider}`;
}

export async function resolveEffectiveAiConfig(options?: {
  readonly env?: NodeJS.ProcessEnv;
  readonly configPath?: string;
  readonly credentialStore?: CredentialStore;
}): Promise<{ readonly effective: EffectiveAiConfig; readonly apiKey: string | null }> {
  const env = options?.env ?? process.env;
  const configPath = options?.configPath ?? getUserAiConfigPath(env);
  const store = options?.credentialStore ?? createSystemCredentialStore();

  const fileConfig = loadAiConfigFile(configPath);

  const envProvider = env[AI_ENV_VARS.provider]?.trim();
  const envModel = env[AI_ENV_VARS.model]?.trim();
  const envBaseUrl = env[AI_ENV_VARS.baseUrl]?.trim();
  const envApiKey =
    env[AI_ENV_VARS.apiKey]?.trim() ||
    ((envProvider ?? fileConfig?.provider) === 'gemini'
      ? env[AI_ENV_VARS.geminiApiKey]?.trim()
      : undefined);
  const envTimeoutRaw = env[AI_ENV_VARS.timeoutMs]?.trim();

  if (envProvider && !isValidProviderKind(envProvider)) {
    throw new AiError(
      `Invalid ${AI_ENV_VARS.provider} value "${envProvider}". Expected ollama, openai, gemini, or openai-compatible.`,
      'AI_INVALID_CONFIG',
    );
  }

  const provider: AiProviderKind | null =
    (envProvider as AiProviderKind | undefined) ?? fileConfig?.provider ?? null;
  const model: string | null = envModel || fileConfig?.model || null;

  if (!provider || !model) {
    return {
      effective: {
        configured: false,
        provider,
        model,
        baseUrl: null,
        isRemote: false,
        timeoutMs: DEFAULT_AI_TIMEOUT_MS,
        maxContextChars: DEFAULT_MAX_CONTEXT_CHARS,
        configPath,
        credentialSource: 'none',
        remoteConsentGranted: false,
      },
      apiKey: null,
    };
  }

  const rawBaseUrl = envBaseUrl || fileConfig?.baseUrl || getDefaultBaseUrl(provider);
  if (!rawBaseUrl) {
    throw new AiError(
      `Missing base URL for provider "${provider}". Configure it with "pathloom ai setup" or ${AI_ENV_VARS.baseUrl}.`,
      'AI_INVALID_CONFIG',
    );
  }

  const baseUrl = sanitizeBaseUrl(rawBaseUrl);
  const parsedTimeout = envTimeoutRaw ? Number(envTimeoutRaw) : undefined;
  const timeoutMs =
    parsedTimeout !== undefined && Number.isFinite(parsedTimeout) && parsedTimeout >= 1000
      ? Math.floor(parsedTimeout)
      : (fileConfig?.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS);

  const maxContextChars = fileConfig?.maxContextChars ?? DEFAULT_MAX_CONTEXT_CHARS;
  const isRemote = isRemoteProvider(provider, baseUrl);

  let apiKey: string | null = null;
  let credentialSource: EffectiveAiConfig['credentialSource'] = 'none';

  if (provider !== 'ollama') {
    if (envApiKey) {
      apiKey = envApiKey;
      credentialSource = 'env';
    } else if (store.isSupported()) {
      const stored = await store.get(credentialAccountForProvider(provider));
      if (stored) {
        apiKey = stored;
        credentialSource = 'keychain';
      } else {
        credentialSource = 'missing';
      }
    } else {
      credentialSource = 'missing';
    }
  }

  const remoteConsentGranted =
    !isRemote || (fileConfig?.remoteConsentProviders?.includes(provider) ?? false);

  return {
    effective: {
      configured: true,
      provider,
      model,
      baseUrl,
      isRemote,
      timeoutMs,
      maxContextChars,
      configPath,
      credentialSource,
      remoteConsentGranted,
    },
    apiKey,
  };
}
