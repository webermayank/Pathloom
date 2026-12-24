import { AiError } from './ai-errors.js';
import type { EffectiveAiConfig, GenerationProvider } from './ai.types.js';
import { GeminiProvider } from './providers/gemini-provider.js';
import { OllamaChatProvider } from './providers/ollama-chat-provider.js';
import { OpenAiCompatibleProvider } from './providers/openai-compatible-provider.js';

export function createGenerationProvider(
  effective: EffectiveAiConfig,
  apiKey: string | null,
): GenerationProvider {
  if (!effective.configured || !effective.provider || !effective.model || !effective.baseUrl) {
    throw new AiError(
      'AI is not configured. Run "pathloom ai setup" or set PATHLOOM_AI_PROVIDER and PATHLOOM_AI_MODEL.',
      'AI_NOT_CONFIGURED',
    );
  }

  if (effective.provider === 'ollama') {
    return new OllamaChatProvider({
      baseUrl: effective.baseUrl,
      model: effective.model,
      timeoutMs: effective.timeoutMs,
    });
  }

  if (effective.provider === 'gemini') {
    return new GeminiProvider({
      baseUrl: effective.baseUrl,
      model: effective.model,
      apiKey,
      timeoutMs: effective.timeoutMs,
    });
  }

  return new OpenAiCompatibleProvider({
    kind: effective.provider,
    baseUrl: effective.baseUrl,
    model: effective.model,
    apiKey,
    timeoutMs: effective.timeoutMs,
  });
}
