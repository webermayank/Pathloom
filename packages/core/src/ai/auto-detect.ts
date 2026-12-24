import type { AiProviderKind } from './ai.types.js';
import { DEFAULT_GEMINI_BASE_URL, DEFAULT_OPENAI_BASE_URL } from './config.js';

const GEMINI_MODEL_PREFERENCES: readonly string[] = [
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.0-flash-lite',
  'gemini-2.0-flash',
  'gemini-pro-latest',
  'gemini-2.5-pro',
];

const OPENAI_MODEL_PREFERENCES: readonly string[] = [
  'gpt-4o-mini',
  'gpt-4.1-mini',
  'gpt-4.1-nano',
  'gpt-4o',
  'gpt-4.1',
];

export interface AutoDetectResult {
  readonly provider: AiProviderKind;
  readonly baseUrl: string;
  readonly model: string;
  readonly availableModels: readonly string[];
}

function choosePreferred(
  available: readonly string[],
  preferences: readonly string[],
): string | null {
  for (const pref of preferences) {
    if (available.includes(pref)) {
      return pref;
    }
  }
  return available[0] ?? null;
}

interface GeminiModelsListResponse {
  readonly models?: ReadonlyArray<{
    readonly name?: string;
    readonly supportedGenerationMethods?: readonly string[];
  }>;
}

interface OpenAiModelsListResponse {
  readonly data?: ReadonlyArray<{ readonly id?: string }>;
}

/**
 * Fetches available chat/generation models via /models (no generation call, no source sent)
 * and picks the best fast model actually enabled for the provided API key.
 */
export async function detectModelForKey(
  provider: 'gemini' | 'openai',
  apiKey: string,
  timeoutMs = 10_000,
  baseUrlOverride?: string,
): Promise<AutoDetectResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (provider === 'gemini') {
      const baseUrl = (baseUrlOverride ?? DEFAULT_GEMINI_BASE_URL).replace(/\/+$/, '');
      const response = await fetch(`${baseUrl}/models`, {
        method: 'GET',
        headers: { 'x-goog-api-key': apiKey },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`Gemini /models returned HTTP ${response.status}.`);
      }

      const data = (await response.json()) as GeminiModelsListResponse;
      const models = (data.models ?? [])
        .filter(
          (m: {
            readonly name?: string;
            readonly supportedGenerationMethods?: readonly string[];
          }) =>
            typeof m.name === 'string' &&
            (m.supportedGenerationMethods?.includes('generateContent') ?? true),
        )
        .map((m: { readonly name?: string }) => (m.name ?? '').replace(/^models\//, ''))
        .filter(
          (id: string) =>
            id.includes('gemini') &&
            !id.includes('tts') &&
            !id.includes('embedding') &&
            !id.includes('imagen') &&
            !id.includes('veo'),
        );

      const chosen =
        choosePreferred(models, GEMINI_MODEL_PREFERENCES) ?? 'gemini-flash-lite-latest';
      return {
        provider: 'gemini',
        baseUrl,
        model: chosen,
        availableModels: models,
      };
    }

    const baseUrl = (baseUrlOverride ?? DEFAULT_OPENAI_BASE_URL).replace(/\/+$/, '');
    const response = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`OpenAI /models returned HTTP ${response.status}.`);
    }

    const data = (await response.json()) as OpenAiModelsListResponse;
    const models = (data.data ?? [])
      .map((m: { readonly id?: string }) => m.id ?? '')
      .filter(
        (id: string) =>
          id.startsWith('gpt-') &&
          !id.includes('realtime') &&
          !id.includes('audio') &&
          !id.includes('embedding') &&
          !id.includes('tts') &&
          !id.includes('whisper'),
      );

    const chosen = choosePreferred(models, OPENAI_MODEL_PREFERENCES) ?? 'gpt-4o-mini';
    return {
      provider: 'openai',
      baseUrl,
      model: chosen,
      availableModels: models,
    };
  } finally {
    clearTimeout(timer);
  }
}
