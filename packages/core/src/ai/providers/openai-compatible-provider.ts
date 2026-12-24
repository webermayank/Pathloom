import { AiError, isRemoteProvider, sanitizeBaseUrl } from '../ai-errors.js';
import type {
  GenerationProvider,
  GenerationRequest,
  GenerationResponse,
  ProviderHealthCheck,
} from '../ai.types.js';

export interface OpenAiCompatibleProviderOptions {
  readonly kind: 'openai' | 'openai-compatible';
  readonly baseUrl: string;
  readonly model: string;
  readonly apiKey: string | null;
  readonly timeoutMs?: number;
}

interface OpenAiModelsResponse {
  readonly data?: ReadonlyArray<{ readonly id?: string }>;
}

interface OpenAiChatResponse {
  readonly choices?: ReadonlyArray<{
    readonly message?: { readonly content?: string | null };
  }>;
}

export class OpenAiCompatibleProvider implements GenerationProvider {
  readonly kind: 'openai' | 'openai-compatible';
  readonly model: string;
  readonly isRemote: boolean;
  private readonly baseUrl: string;
  private readonly apiKey: string | null;
  private readonly timeoutMs: number;

  constructor(options: OpenAiCompatibleProviderOptions) {
    this.kind = options.kind;
    this.baseUrl = sanitizeBaseUrl(options.baseUrl);
    this.model = options.model.trim();
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs ?? 45_000;
    this.isRemote = isRemoteProvider(options.kind, this.baseUrl);
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.apiKey) {
      headers['Authorization'] = `Bearer ${this.apiKey}`;
    }
    return headers;
  }

  async checkAvailability(signal?: AbortSignal): Promise<ProviderHealthCheck> {
    if (!this.apiKey && this.kind === 'openai') {
      return {
        available: false,
        modelAvailable: null,
        message: 'API key is missing. Set PATHLOOM_AI_API_KEY or run "pathloom ai setup".',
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
          message: 'Authentication failed (HTTP 401/403). Verify your API key.',
        };
      }

      if (response.status === 429) {
        return {
          available: false,
          modelAvailable: null,
          message: 'Provider rate limit reached (HTTP 429) during availability check.',
        };
      }

      if (!response.ok) {
        return {
          available: false,
          modelAvailable: null,
          message: `Provider endpoint returned HTTP ${response.status} from /models.`,
        };
      }

      let modelAvailable: boolean | null = null;
      try {
        const data = (await response.json()) as OpenAiModelsResponse;
        if (Array.isArray(data.data) && data.data.length > 0) {
          modelAvailable = data.data.some((m: { readonly id?: string }) => m.id === this.model);
        }
      } catch {
        modelAvailable = null;
      }

      return {
        available: true,
        modelAvailable,
        message:
          modelAvailable === false
            ? `Endpoint is reachable, but model "${this.model}" was not listed in /models.`
            : `Endpoint is reachable and credentials were accepted.`,
      };
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'AbortError') {
        return {
          available: false,
          modelAvailable: null,
          message: `Timed out reaching endpoint at ${this.baseUrl}.`,
        };
      }
      return {
        available: false,
        modelAvailable: null,
        message: `Could not reach endpoint at ${this.baseUrl}.`,
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async generate(request: GenerationRequest): Promise<GenerationResponse> {
    if (!this.apiKey && this.kind === 'openai') {
      throw new AiError(
        'OpenAI API key is missing. Set PATHLOOM_AI_API_KEY or run "pathloom ai setup".',
        'AI_AUTH_FAILED',
      );
    }

    const started = performance.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);
    const combined = request.signal
      ? AbortSignal.any([request.signal, controller.signal])
      : controller.signal;

    try {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: this.buildHeaders(),
        body: JSON.stringify({
          model: this.model,
          messages: request.messages,
          ...(request.maxTokens !== undefined ? { max_tokens: request.maxTokens } : {}),
        }),
        signal: combined,
      });

      if (response.status === 401 || response.status === 403) {
        throw new AiError(
          'Authentication failed (HTTP 401/403). Check or rotate your API key.',
          'AI_AUTH_FAILED',
        );
      }

      if (response.status === 429) {
        throw new AiError(
          'Provider rate limit reached (HTTP 429). Wait and try again.',
          'AI_RATE_LIMITED',
        );
      }

      if (response.status === 404) {
        throw new AiError(
          `Endpoint or model "${this.model}" was not found (HTTP 404).`,
          'AI_MODEL_NOT_FOUND',
        );
      }

      if (!response.ok) {
        throw new AiError(
          `Provider chat request failed with HTTP ${response.status}.`,
          'AI_PROVIDER_UNAVAILABLE',
        );
      }

      let data: OpenAiChatResponse;
      try {
        data = (await response.json()) as OpenAiChatResponse;
      } catch {
        throw new AiError('Provider returned malformed JSON.', 'AI_INVALID_RESPONSE');
      }

      const content = data.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || content.trim().length === 0) {
        throw new AiError(
          'Provider returned an empty or malformed chat response.',
          'AI_INVALID_RESPONSE',
        );
      }

      return {
        text: content.trim(),
        provider: this.kind,
        model: this.model,
        durationMs: performance.now() - started,
      };
    } catch (error: unknown) {
      if (error instanceof AiError) {
        throw error;
      }
      if (error instanceof Error && error.name === 'AbortError') {
        throw new AiError(`Provider request timed out after ${this.timeoutMs} ms.`, 'AI_TIMEOUT');
      }
      throw new AiError(
        `Could not connect to AI endpoint at ${this.baseUrl}.`,
        'AI_PROVIDER_UNAVAILABLE',
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
