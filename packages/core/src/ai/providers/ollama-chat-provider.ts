import { AiError, isRemoteProvider, sanitizeBaseUrl } from '../ai-errors.js';
import type {
  GenerationProvider,
  GenerationRequest,
  GenerationResponse,
  ProviderHealthCheck,
} from '../ai.types.js';

export interface OllamaChatProviderOptions {
  readonly baseUrl: string;
  readonly model: string;
  readonly timeoutMs?: number;
}

interface OllamaTagsResponse {
  readonly models?: ReadonlyArray<{ readonly name?: string }>;
}

interface OllamaChatResponse {
  readonly message?: { readonly content?: string };
  readonly error?: string;
}

export class OllamaChatProvider implements GenerationProvider {
  readonly kind = 'ollama' as const;
  readonly model: string;
  readonly isRemote: boolean;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options: OllamaChatProviderOptions) {
    this.baseUrl = sanitizeBaseUrl(options.baseUrl);
    this.model = options.model.trim();
    this.timeoutMs = options.timeoutMs ?? 45_000;
    this.isRemote = isRemoteProvider('ollama', this.baseUrl);
  }

  async checkAvailability(signal?: AbortSignal): Promise<ProviderHealthCheck> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), Math.min(this.timeoutMs, 8_000));
    const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;

    try {
      const response = await fetch(`${this.baseUrl}/api/tags`, {
        method: 'GET',
        signal: combined,
      });

      if (!response.ok) {
        return {
          available: false,
          modelAvailable: null,
          message: `Ollama responded with HTTP ${response.status} at ${this.baseUrl}.`,
        };
      }

      const data = (await response.json()) as OllamaTagsResponse;
      const installed = (data.models ?? [])
        .map((m) => m.name)
        .filter((n): n is string => typeof n === 'string');

      const matched = installed.some(
        (name) => name === this.model || name === `${this.model}:latest`,
      );

      return {
        available: true,
        modelAvailable: matched,
        message: matched
          ? `Ollama is reachable and model "${this.model}" is installed.`
          : `Ollama is reachable, but chat model "${this.model}" is not installed. Run "ollama pull ${this.model}".`,
      };
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'AbortError') {
        return {
          available: false,
          modelAvailable: null,
          message: `Timed out reaching Ollama at ${this.baseUrl}.`,
        };
      }
      return {
        available: false,
        modelAvailable: null,
        message: `Could not reach Ollama at ${this.baseUrl}. Ensure "ollama serve" is running.`,
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async generate(request: GenerationRequest): Promise<GenerationResponse> {
    const started = performance.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);
    const combined = request.signal
      ? AbortSignal.any([request.signal, controller.signal])
      : controller.signal;

    try {
      const response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          messages: request.messages,
          stream: false,
        }),
        signal: combined,
      });

      if (response.status === 404) {
        throw new AiError(
          `Ollama model "${this.model}" was not found. Install it with "ollama pull ${this.model}".`,
          'AI_MODEL_NOT_FOUND',
        );
      }

      if (!response.ok) {
        throw new AiError(
          `Ollama chat request failed with HTTP ${response.status}.`,
          'AI_PROVIDER_UNAVAILABLE',
        );
      }

      let data: OllamaChatResponse;
      try {
        data = (await response.json()) as OllamaChatResponse;
      } catch {
        throw new AiError('Ollama returned malformed JSON.', 'AI_INVALID_RESPONSE');
      }

      if (typeof data.error === 'string' && data.error.length > 0) {
        const lower = data.error.toLowerCase();
        if (lower.includes('not found') || lower.includes('pull')) {
          throw new AiError(
            `Ollama model "${this.model}" is not installed. Run "ollama pull ${this.model}".`,
            'AI_MODEL_NOT_FOUND',
          );
        }
        throw new AiError('Ollama returned a provider error.', 'AI_PROVIDER_UNAVAILABLE');
      }

      const content = data.message?.content;
      if (typeof content !== 'string' || content.trim().length === 0) {
        throw new AiError('Ollama returned an empty or malformed response.', 'AI_INVALID_RESPONSE');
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
        throw new AiError(
          `Ollama chat request timed out after ${this.timeoutMs} ms.`,
          'AI_TIMEOUT',
        );
      }
      throw new AiError(
        `Could not connect to Ollama at ${this.baseUrl}. Ensure Ollama is running.`,
        'AI_PROVIDER_UNAVAILABLE',
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
