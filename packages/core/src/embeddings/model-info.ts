import { EmbeddingError } from './embedding-errors.js';
import type { EmbeddingConfig, EmbeddingProviderName } from './embedding.types.js';

export const DEFAULT_EMBEDDING_PROVIDER: EmbeddingProviderName = 'ollama';
export const DEFAULT_EMBEDDING_MODEL = 'nomic-embed-text';
export const DEFAULT_OLLAMA_BASE_URL = 'http://127.0.0.1:11434';
export const DEFAULT_EMBEDDING_TIMEOUT_MS = 30000;
export const DEFAULT_EMBEDDING_BATCH_SIZE = 16;

export interface EmbeddingConfigOverrides {
  readonly provider?: string;
  readonly model?: string;
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly batchSize?: number;
}

export function resolveEmbeddingConfig(overrides: EmbeddingConfigOverrides = {}): EmbeddingConfig {
  const rawProvider =
    overrides.provider ?? process.env['PATHLOOM_EMBEDDING_PROVIDER'] ?? DEFAULT_EMBEDDING_PROVIDER;
  if (rawProvider !== 'ollama') {
    throw new EmbeddingError(
      `Unsupported embedding provider "${rawProvider}". Supported providers: ollama.`,
      'EMBEDDING_INVALID_INPUT',
    );
  }

  const rawModel =
    overrides.model ?? process.env['PATHLOOM_EMBEDDING_MODEL'] ?? DEFAULT_EMBEDDING_MODEL;
  const model = rawModel.trim();
  if (model.length === 0) {
    throw new EmbeddingError('Embedding model name cannot be empty.', 'EMBEDDING_INVALID_INPUT');
  }

  const rawBaseUrl =
    overrides.baseUrl ?? process.env['PATHLOOM_OLLAMA_BASE_URL'] ?? DEFAULT_OLLAMA_BASE_URL;
  const baseUrl = rawBaseUrl.trim().replace(/\/+$/, '');
  if (!baseUrl.startsWith('http://') && !baseUrl.startsWith('https://')) {
    throw new EmbeddingError(
      `Invalid Ollama base URL "${rawBaseUrl}". Expected http:// or https:// URL.`,
      'EMBEDDING_INVALID_INPUT',
    );
  }

  const timeoutMs = overrides.timeoutMs ?? DEFAULT_EMBEDDING_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new EmbeddingError(
      `Invalid embedding timeoutMs: ${timeoutMs}. Expected a positive number.`,
      'EMBEDDING_INVALID_INPUT',
    );
  }

  const batchSize = overrides.batchSize ?? DEFAULT_EMBEDDING_BATCH_SIZE;
  if (!Number.isInteger(batchSize) || batchSize <= 0 || batchSize > 128) {
    throw new EmbeddingError(
      `Invalid embedding batchSize: ${batchSize}. Expected an integer between 1 and 128.`,
      'EMBEDDING_INVALID_INPUT',
    );
  }

  return {
    provider: rawProvider,
    model,
    baseUrl,
    timeoutMs,
    batchSize,
  };
}
