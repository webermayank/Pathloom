import type { ExplanationContext, ExplanationResult, GenerationProvider } from './ai.types.js';
import { buildExplanationMessages } from './context-builder.js';
import { redactSecretsInSource } from './secret-redactor.js';

export async function explainSymbolWithAi(
  context: ExplanationContext,
  provider: GenerationProvider,
  signal?: AbortSignal,
): Promise<ExplanationResult> {
  const redaction = provider.isRemote
    ? redactSecretsInSource(context.sourceSnippet)
    : { text: context.sourceSnippet, redacted: false, redactionCount: 0 };

  const effectiveContext: ExplanationContext = redaction.redacted
    ? { ...context, sourceSnippet: redaction.text }
    : context;

  const { messages, relationshipsIncluded } = buildExplanationMessages(effectiveContext);
  const response = await provider.generate({
    messages,
    maxTokens: 700,
    ...(signal ? { signal } : {}),
  });

  return {
    explanation: response.text,
    provider: response.provider,
    model: response.model,
    isRemote: provider.isRemote,
    durationMs: response.durationMs,
    contextTruncated: context.sourceTruncated,
    relationshipsIncluded,
    secretsRedacted: redaction.redacted,
    redactionCount: redaction.redactionCount,
  };
}
