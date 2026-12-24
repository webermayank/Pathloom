import { AiError, isRemoteProvider, sanitizeBaseUrl } from '../ai-errors.js';
import type {
  GenerationProvider,
  GenerationRequest,
  GenerationResponse,
  ProviderHealthCheck,
} from '../ai.types.js';

export interface GeminiProviderOptions {
  readonly baseUrl: string;
  readonly model: string;
  readonly apiKey: string | null;
  readonly timeoutMs?: number;
}

interface GeminiModelsResponse {
  readonly models?: ReadonlyArray<{
    readonly name?: string;
    readonly supportedGenerationMethods?: readonly string[];
  }>;
  readonly nextPageToken?: string;
}

interface GeminiGenerateContentResponse {
  readonly candidates?: ReadonlyArray<{
    readonly content?: {
      readonly parts?: ReadonlyArray<{ readonly text?: string }>;
    };
    readonly finishReason?: string;
  }>;
  readonly promptFeedback?: {
    readonly blockReason?: string;
  };
}

/**
 * Native Google Gemini REST API adapter using Node's built-in fetch.
 * Sends the API key strictly via the `x-goog-api-key` header (never in URLs).
 */
export class GeminiProvider implements GenerationProvider {
  readonly kind = 'gemini' as const;
  readonly model: string;
  readonly isRemote: boolean;
  private readonly baseUrl: string;
  private readonly apiKey: string | null;
  private readonly timeoutMs: number;

  constructor(options: GeminiProviderOptions) {
    this.baseUrl = sanitizeBaseUrl(options.baseUrl);
    this.model = options.model.trim().replace(/^models\//, '');
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs ?? 45_000;
    this.isRemote = isRemoteProvider('gemini', this.baseUrl);
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.apiKey) {
      headers['x-goog-api-key'] = this.apiKey;
    }
    return headers;
  }

  async checkAvailability(signal?: AbortSignal): Promise<ProviderHealthCheck> {
    if (!this.apiKey) {
      return {
        available: false,
        modelAvailable: null,
        message:
          'Gemini API key is missing. Run "pathloom ai setup" or set PATHLOOM_AI_API_KEY (or GEMINI_API_KEY).',
      };
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), Math.min(this.timeoutMs, 10_000));
    const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;

    try {
      const response = await fetch(`${this.baseUrl}/models`, {
        method: 'GET',
        headers: this.buildHeaders(),
        signal: combined,
      });

      if (response.status === 401 || response.status === 403) {
        return {
          available: false,
          modelAvailable: null,
          message:
            'Gemini authentication/permission failed (HTTP 401/403). Check your API key and project access in Google AI Studio.',
        };
      }

      if (response.status === 429) {
        return {
          available: false,
          modelAvailable: null,
          message:
            'Gemini rate limit or quota restriction reached (HTTP 429) during availability check.',
        };
      }

      if (!response.ok) {
        return {
          available: false,
          modelAvailable: null,
          message: `Gemini endpoint returned HTTP ${response.status} from /models.`,
        };
      }

      let modelAvailable: boolean | null = null;
      let suggestedModels: string[] = [];
      try {
        const data = (await response.json()) as GeminiModelsResponse;
        if (Array.isArray(data.models) && data.models.length > 0) {
          modelAvailable = data.models.some(
            (m: { readonly name?: string }) =>
              m.name === `models/${this.model}` || m.name === this.model,
          );
          if (!modelAvailable) {
            suggestedModels = data.models
              .filter(
                (m: {
                  readonly name?: string;
                  readonly supportedGenerationMethods?: readonly string[];
                }) =>
                  typeof m.name === 'string' &&
                  (m.supportedGenerationMethods?.includes('generateContent') ?? true),
              )
              .map((m: { readonly name?: string }) => (m.name ?? '').replace(/^models\//, ''))
              .filter((name: string) => name.includes('gemini'))
              .slice(0, 6);
          }
        }
      } catch {
        modelAvailable = null;
      }

      const suggestionSuffix =
        suggestedModels.length > 0 ? ` Available examples: ${suggestedModels.join(', ')}.` : '';

      return {
        available: true,
        modelAvailable,
        message:
          modelAvailable === false
            ? `Gemini API is reachable, but model "${this.model}" was not listed for this account.${suggestionSuffix}`
            : 'Gemini API is reachable and credentials were accepted (no generation call made).',
      };
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'AbortError') {
        return {
          available: false,
          modelAvailable: null,
          message: 'Timed out reaching the Gemini API endpoint.',
        };
      }
      return {
        available: false,
        modelAvailable: null,
        message: 'Could not reach the Gemini API endpoint. Check your network connection.',
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async generate(request: GenerationRequest): Promise<GenerationResponse> {
    if (!this.apiKey) {
      throw new AiError(
        'Gemini API key is missing. Run "pathloom ai setup" or set PATHLOOM_AI_API_KEY (or GEMINI_API_KEY).',
        'AI_AUTH_FAILED',
      );
    }

    const systemParts = request.messages
      .filter((m) => m.role === 'system')
      .map((m) => ({ text: m.content }));
    const contents = request.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

    if (contents.length === 0) {
      throw new AiError('Gemini request requires at least one user message.', 'AI_INVALID_CONFIG');
    }

    const body: Record<string, unknown> = {
      contents,
      ...(systemParts.length > 0 ? { systemInstruction: { parts: systemParts } } : {}),
      ...(request.maxTokens !== undefined
        ? { generationConfig: { maxOutputTokens: request.maxTokens } }
        : {}),
    };

    const started = performance.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);
    const combined = request.signal
      ? AbortSignal.any([request.signal, controller.signal])
      : controller.signal;

    try {
      const endpoint = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: this.buildHeaders(),
        body: JSON.stringify(body),
        signal: combined,
      });

      if (response.status === 401 || response.status === 403) {
        throw new AiError(
          'Gemini authentication or permission failed (HTTP 401/403). Verify or rotate your API key in Google AI Studio.',
          'AI_AUTH_FAILED',
        );
      }

      if (response.status === 429) {
        throw new AiError(
          'Gemini rate limit or quota exceeded (HTTP 429). Free-tier and quota limits depend on your Google account/project.',
          'AI_RATE_LIMITED',
        );
      }

      if (response.status === 404) {
        throw new AiError(
          `Gemini model "${this.model}" was not found or is unavailable for this API key (HTTP 404).`,
          'AI_MODEL_NOT_FOUND',
        );
      }

      if (!response.ok) {
        throw new AiError(
          `Gemini request failed with HTTP ${response.status}.`,
          'AI_PROVIDER_UNAVAILABLE',
        );
      }

      let data: GeminiGenerateContentResponse;
      try {
        data = (await response.json()) as GeminiGenerateContentResponse;
      } catch {
        throw new AiError('Gemini returned malformed JSON.', 'AI_INVALID_RESPONSE');
      }

      if (data.promptFeedback?.blockReason) {
        throw new AiError(
          `Gemini blocked the explanation request (${data.promptFeedback.blockReason}).`,
          'AI_INVALID_RESPONSE',
        );
      }

      const parts = data.candidates?.[0]?.content?.parts ?? [];
      const text = parts
        .map((p: { readonly text?: string }) => p.text ?? '')
        .join('')
        .trim();

      if (text.length === 0) {
        throw new AiError(
          'Gemini returned an empty or malformed explanation response.',
          'AI_INVALID_RESPONSE',
        );
      }

      return {
        text,
        provider: this.kind,
        model: this.model,
        durationMs: performance.now() - started,
      };
    } catch (error: unknown) {
      if (error instanceof AiError) {
        throw error;
      }
      if (error instanceof Error && error.name === 'AbortError') {
        throw new AiError(`Gemini request timed out after ${this.timeoutMs} ms.`, 'AI_TIMEOUT');
      }
      throw new AiError(
        'Could not connect to the Gemini API endpoint. Check your network connection.',
        'AI_PROVIDER_UNAVAILABLE',
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
