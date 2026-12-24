import { EmbeddingError } from './embedding-errors.js';
import type { EmbeddingConfig, EmbeddingModelInfo, EmbeddingProvider } from './embedding.types.js';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

interface OllamaTagsResponse {
  readonly models?: ReadonlyArray<{ readonly name?: string; readonly model?: string }>;
}

interface OllamaEmbedResponse {
  readonly model?: string;
  readonly embeddings?: unknown;
  readonly error?: string;
}

export class OllamaEmbeddingProvider implements EmbeddingProvider {
  private readonly config: EmbeddingConfig;
  private readonly fetchFn: FetchLike;
  private cachedDimensions: number | null = null;

  constructor(config: EmbeddingConfig, fetchFn: FetchLike = fetch) {
    this.config = config;
    this.fetchFn = fetchFn;
  }

  async embedDocuments(texts: readonly string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    for (let i = 0; i < texts.length; i += 1) {
      const text = texts[i];
      if (typeof text !== 'string' || text.trim().length === 0) {
        throw new EmbeddingError(
          `Cannot generate embedding for empty text at index ${i}.`,
          'EMBEDDING_INVALID_INPUT',
        );
      }
    }

    const vectors = await this.requestEmbeddings(texts);
    this.validateBatchDimensions(vectors, texts.length);
    return vectors;
  }

  async embedQuery(text: string): Promise<number[]> {
    if (text.trim().length === 0) {
      throw new EmbeddingError('Search query cannot be empty.', 'EMBEDDING_INVALID_INPUT');
    }

    const vectors = await this.embedDocuments([text]);
    const first = vectors[0];
    if (!first) {
      throw new EmbeddingError(
        'Ollama returned no embedding vector for query.',
        'EMBEDDING_INVALID_RESPONSE',
      );
    }
    return first;
  }

  async getModelInfo(): Promise<EmbeddingModelInfo> {
    await this.ensureModelAvailable();

    if (this.cachedDimensions === null) {
      const probe = await this.embedDocuments(['pathloom model dimension check']);
      const first = probe[0];
      if (!first || first.length === 0) {
        throw new EmbeddingError(
          `Failed to determine embedding dimensions for model "${this.config.model}".`,
          'EMBEDDING_INVALID_RESPONSE',
        );
      }
      this.cachedDimensions = first.length;
    }

    return {
      provider: this.config.provider,
      model: this.config.model,
      dimensions: this.cachedDimensions,
      baseUrl: this.config.baseUrl,
    };
  }

  private async ensureModelAvailable(): Promise<void> {
    const url = `${this.config.baseUrl}/api/tags`;
    const response = await this.performFetch(url, { method: 'GET' });

    if (!response.ok) {
      throw new EmbeddingError(
        `Ollama service at ${this.config.baseUrl} returned HTTP ${response.status}.`,
        'EMBEDDING_SERVICE_UNAVAILABLE',
      );
    }

    let payload: OllamaTagsResponse;
    try {
      payload = (await response.json()) as OllamaTagsResponse;
    } catch (error: unknown) {
      throw new EmbeddingError(
        'Received malformed JSON from Ollama /api/tags endpoint.',
        'EMBEDDING_INVALID_RESPONSE',
        { cause: error },
      );
    }

    const models: ReadonlyArray<{ readonly name?: string; readonly model?: string }> =
      Array.isArray(payload.models)
        ? (payload.models as ReadonlyArray<{ readonly name?: string; readonly model?: string }>)
        : [];
    const targetName = this.config.model.toLowerCase();
    const found = models.some((entry) => {
      const rawName =
        typeof entry.name === 'string'
          ? entry.name
          : typeof entry.model === 'string'
            ? entry.model
            : '';
      const name = rawName.toLowerCase();
      return name === targetName || name.startsWith(`${targetName}:`);
    });

    if (!found) {
      throw new EmbeddingError(
        `Ollama model "${this.config.model}" is not installed. Run "ollama pull ${this.config.model}" and try again.`,
        'EMBEDDING_MODEL_NOT_FOUND',
      );
    }
  }

  private async requestEmbeddings(inputs: readonly string[]): Promise<number[][]> {
    const url = `${this.config.baseUrl}/api/embed`;
    const response = await this.performFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.config.model,
        input: inputs,
      }),
    });

    let payload: OllamaEmbedResponse;
    try {
      payload = (await response.json()) as OllamaEmbedResponse;
    } catch (error: unknown) {
      throw new EmbeddingError(
        `Received malformed JSON from Ollama /api/embed (HTTP ${response.status}).`,
        'EMBEDDING_INVALID_RESPONSE',
        { cause: error },
      );
    }

    if (!response.ok) {
      const errText = typeof payload.error === 'string' ? payload.error : `HTTP ${response.status}`;
      if (response.status === 404 || errText.toLowerCase().includes('not found')) {
        throw new EmbeddingError(
          `Ollama model "${this.config.model}" was not found (${errText}). Run "ollama pull ${this.config.model}".`,
          'EMBEDDING_MODEL_NOT_FOUND',
        );
      }
      throw new EmbeddingError(
        `Ollama embedding request failed: ${errText}`,
        'EMBEDDING_SERVICE_UNAVAILABLE',
      );
    }

    if (!Array.isArray(payload.embeddings)) {
      throw new EmbeddingError(
        'Malformed Ollama /api/embed response: "embeddings" must be an array.',
        'EMBEDDING_INVALID_RESPONSE',
      );
    }

    return payload.embeddings.map((item, idx) => validateEmbeddingVector(item, idx));
  }

  private async performFetch(url: string, init: RequestInit): Promise<Response> {
    try {
      return await this.fetchFn(url, {
        ...init,
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
    } catch (error: unknown) {
      if (
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError')
      ) {
        throw new EmbeddingError(
          `Ollama request to ${url} timed out after ${this.config.timeoutMs} ms.`,
          'EMBEDDING_TIMEOUT',
          { cause: error },
        );
      }
      throw new EmbeddingError(
        `Cannot connect to Ollama service at ${this.config.baseUrl}. Ensure Ollama is running ("ollama serve").`,
        'EMBEDDING_SERVICE_UNAVAILABLE',
        { cause: error },
      );
    }
  }

  private validateBatchDimensions(vectors: readonly number[][], expectedCount: number): void {
    if (vectors.length !== expectedCount) {
      throw new EmbeddingError(
        `Ollama returned ${vectors.length} embeddings for ${expectedCount} inputs.`,
        'EMBEDDING_INVALID_RESPONSE',
      );
    }

    for (const vec of vectors) {
      if (vec.length === 0) {
        throw new EmbeddingError(
          'Ollama returned an empty embedding vector.',
          'EMBEDDING_INVALID_RESPONSE',
        );
      }
      if (this.cachedDimensions === null) {
        this.cachedDimensions = vec.length;
      } else if (vec.length !== this.cachedDimensions) {
        throw new EmbeddingError(
          `Inconsistent embedding dimensions: expected ${this.cachedDimensions}, got ${vec.length}.`,
          'EMBEDDING_DIMENSION_MISMATCH',
        );
      }
    }
  }
}

function validateEmbeddingVector(raw: unknown, index: number): number[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new EmbeddingError(
      `Malformed embedding vector at index ${index}: expected non-empty number array.`,
      'EMBEDDING_INVALID_RESPONSE',
    );
  }

  const rawItems: readonly unknown[] = raw;
  const result: number[] = [];
  let hasNonZero = false;
  for (let i = 0; i < rawItems.length; i += 1) {
    const val = rawItems[i];
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      throw new EmbeddingError(
        `Invalid embedding value at vector[${index}][${i}]: expected finite number.`,
        'EMBEDDING_INVALID_RESPONSE',
      );
    }
    if (val !== 0) {
      hasNonZero = true;
    }
    result.push(val);
  }

  if (!hasNonZero) {
    throw new EmbeddingError(
      `Ollama returned an all-zero embedding vector at index ${index}.`,
      'EMBEDDING_INVALID_RESPONSE',
    );
  }

  return result;
}
