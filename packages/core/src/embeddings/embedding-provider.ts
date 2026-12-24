import type { EmbeddingProvider } from './embedding.types.js';
import { resolveEmbeddingConfig, type EmbeddingConfigOverrides } from './model-info.js';
import { OllamaEmbeddingProvider, type FetchLike } from './ollama-provider.js';

export function createEmbeddingProvider(
  overrides: EmbeddingConfigOverrides = {},
  fetchFn?: FetchLike,
): EmbeddingProvider {
  const config = resolveEmbeddingConfig(overrides);
  return new OllamaEmbeddingProvider(config, fetchFn);
}
