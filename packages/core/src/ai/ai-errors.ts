import { PathloomError } from '@pathloom/shared';

export type AiErrorCode =
  | 'AI_NOT_CONFIGURED'
  | 'AI_AUTH_FAILED'
  | 'AI_RATE_LIMITED'
  | 'AI_TIMEOUT'
  | 'AI_MODEL_NOT_FOUND'
  | 'AI_PROVIDER_UNAVAILABLE'
  | 'AI_INVALID_RESPONSE'
  | 'AI_INVALID_CONFIG'
  | 'AI_SECRET_STORAGE_UNAVAILABLE'
  | 'AI_CONSENT_REQUIRED';

export class AiError extends PathloomError {
  readonly aiCode: AiErrorCode;

  constructor(message: string, code: AiErrorCode) {
    super(message, code);
    this.name = 'AiError';
    this.aiCode = code;
  }
}

export function sanitizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AiError(
      `Invalid base URL "${rawUrl}". Expected an http:// or https:// URL.`,
      'AI_INVALID_CONFIG',
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AiError(
      `Unsupported URL protocol "${parsed.protocol}". Use http:// or https://.`,
      'AI_INVALID_CONFIG',
    );
  }

  return trimmed;
}

export function isRemoteProvider(
  provider: 'ollama' | 'openai' | 'openai-compatible' | 'gemini',
  baseUrl: string,
): boolean {
  if (provider === 'openai' || provider === 'gemini') {
    return true;
  }
  try {
    const parsed = new URL(baseUrl);
    const host = parsed.hostname.toLowerCase();
    return host !== '127.0.0.1' && host !== 'localhost' && host !== '::1';
  } catch {
    return true;
  }
}
