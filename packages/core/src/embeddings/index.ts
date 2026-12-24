export { EmbeddingError, type EmbeddingErrorCode } from './embedding-errors.js';
export { createEmbeddingProvider } from './embedding-provider.js';
export type {
  EmbeddingConfig,
  EmbeddingModelInfo,
  EmbeddingProvider,
  EmbeddingProviderName,
} from './embedding.types.js';
export {
  DEFAULT_EMBEDDING_BATCH_SIZE,
  DEFAULT_EMBEDDING_MODEL,
  DEFAULT_EMBEDDING_PROVIDER,
  DEFAULT_EMBEDDING_TIMEOUT_MS,
  DEFAULT_OLLAMA_BASE_URL,
  resolveEmbeddingConfig,
  type EmbeddingConfigOverrides,
} from './model-info.js';
export { OllamaEmbeddingProvider, type FetchLike } from './ollama-provider.js';
