import { describe, expect, it } from 'vitest';
import {
  EmbeddingError,
  OllamaEmbeddingProvider,
  resolveEmbeddingConfig,
  type FetchLike,
} from '../src/embeddings/index.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('OllamaEmbeddingProvider', () => {
  it('embeds documents and queries and retrieves model info with mocked HTTP responses', async () => {
    const fetchMock: FetchLike = (_url, init) => {
      if (_url.endsWith('/api/tags')) {
        return Promise.resolve(jsonResponse({ models: [{ name: 'nomic-embed-text:latest' }] }));
      }
      if (_url.endsWith('/api/embed')) {
        const bodyText = typeof init?.body === 'string' ? init.body : '{}';
        const parsed = JSON.parse(bodyText) as { input?: string[] };
        const count = Array.isArray(parsed.input) ? parsed.input.length : 1;
        return Promise.resolve(
          jsonResponse({
            model: 'nomic-embed-text',
            embeddings: Array.from({ length: count }, () => [0.1, 0.2, 0.3]),
          }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    };

    const provider = new OllamaEmbeddingProvider(resolveEmbeddingConfig(), fetchMock);
    const info = await provider.getModelInfo();
    expect(info).toEqual({
      provider: 'ollama',
      model: 'nomic-embed-text',
      dimensions: 3,
      baseUrl: 'http://127.0.0.1:11434',
    });

    const singleFetch: FetchLike = () =>
      Promise.resolve(jsonResponse({ model: 'nomic-embed-text', embeddings: [[0.7, 0.8, 0.9]] }));
    const queryProvider = new OllamaEmbeddingProvider(resolveEmbeddingConfig(), singleFetch);
    expect(await queryProvider.embedQuery('authentication')).toEqual([0.7, 0.8, 0.9]);
    expect(await queryProvider.embedDocuments([])).toEqual([]);
  });

  it('rejects empty inputs, invalid responses, all-zero vectors, and inconsistent dimensions', async () => {
    const okProvider = new OllamaEmbeddingProvider(resolveEmbeddingConfig(), () =>
      Promise.resolve(jsonResponse({ embeddings: [[0, 0, 0]] })),
    );
    await expect(okProvider.embedQuery('   ')).rejects.toMatchObject({
      code: 'EMBEDDING_INVALID_INPUT',
    });
    await expect(okProvider.embedDocuments(['valid'])).rejects.toMatchObject({
      code: 'EMBEDDING_INVALID_RESPONSE',
    });

    const badShapeProvider = new OllamaEmbeddingProvider(resolveEmbeddingConfig(), () =>
      Promise.resolve(jsonResponse({ embeddings: 'not-an-array' })),
    );
    await expect(badShapeProvider.embedDocuments(['a'])).rejects.toBeInstanceOf(EmbeddingError);

    const inconsistentProvider = new OllamaEmbeddingProvider(resolveEmbeddingConfig(), () =>
      Promise.resolve(
        jsonResponse({
          embeddings: [
            [0.1, 0.2],
            [0.1, 0.2, 0.3],
          ],
        }),
      ),
    );
    await expect(inconsistentProvider.embedDocuments(['a', 'b'])).rejects.toMatchObject({
      code: 'EMBEDDING_DIMENSION_MISMATCH',
    });
  });

  it('reports missing model, unavailable Ollama service, and timeouts clearly', async () => {
    const missingModelProvider = new OllamaEmbeddingProvider(resolveEmbeddingConfig(), () =>
      Promise.resolve(jsonResponse({ models: [{ name: 'other-model:latest' }] })),
    );
    await expect(missingModelProvider.getModelInfo()).rejects.toMatchObject({
      code: 'EMBEDDING_MODEL_NOT_FOUND',
    });

    const unavailableProvider = new OllamaEmbeddingProvider(resolveEmbeddingConfig(), () =>
      Promise.reject(new Error('connect ECONNREFUSED')),
    );
    await expect(unavailableProvider.embedQuery('hello')).rejects.toMatchObject({
      code: 'EMBEDDING_SERVICE_UNAVAILABLE',
    });

    const timeoutProvider = new OllamaEmbeddingProvider(resolveEmbeddingConfig(), () => {
      const err = new Error('The operation timed out');
      err.name = 'TimeoutError';
      return Promise.reject(err);
    });
    await expect(timeoutProvider.embedQuery('hello')).rejects.toMatchObject({
      code: 'EMBEDDING_TIMEOUT',
    });
  });
});
