import type { ChatMessage, ExplanationContext, RelationshipSummary } from './ai.types.js';

const MAX_RELATIONSHIPS_PER_SECTION = 12;

export function truncateSourceSnippet(
  rawSource: string,
  maxChars: number,
): { readonly text: string; readonly truncated: boolean } {
  const safeMax = Math.max(500, maxChars);
  if (rawSource.length <= safeMax) {
    return { text: rawSource, truncated: false };
  }
  return {
    text: `${rawSource.slice(0, safeMax)}\n// ... truncated to fit context budget`,
    truncated: true,
  };
}

function formatRelationshipList(
  label: string,
  items: readonly RelationshipSummary[],
): { readonly text: string; readonly count: number } {
  if (items.length === 0) {
    return { text: `${label}: none resolved`, count: 0 };
  }
  const bounded = items.slice(0, MAX_RELATIONSHIPS_PER_SECTION);
  const lines = bounded.map((item) => {
    const linePart = item.startLine !== null ? `:${item.startLine}` : '';
    return `- ${item.name} (${item.kind}) — ${item.filePath}${linePart}`;
  });
  const remainder = items.length - bounded.length;
  if (remainder > 0) {
    lines.push(`- ... and ${remainder} more`);
  }
  return {
    text: `${label} (${items.length}):\n${lines.join('\n')}`,
    count: bounded.length,
  };
}

export function buildExplanationMessages(context: ExplanationContext): {
  readonly messages: readonly ChatMessage[];
  readonly relationshipsIncluded: number;
} {
  const systemMessage: ChatMessage = {
    role: 'system',
    content: [
      'You are Pathloom, a concise code explanation assistant.',
      'Explain only using the provided source snippet and direct dependency graph relationships.',
      'Rules:',
      '- Describe the symbol or file purpose concisely.',
      '- Explain how it fits into the repository using only the supplied relationships.',
      '- Cite file paths and line ranges from the provided context.',
      '- Clearly label any inference that is not explicit in the code.',
      '- State explicitly when evidence is insufficient.',
      '- Never invent callers, imports, behaviors, or line numbers.',
      '- Do not claim causation solely because two nodes are nearby.',
    ].join('\n'),
  };

  const sections = [
    formatRelationshipList('Callers (incoming CALLS)', context.callers),
    formatRelationshipList('Callees (outgoing CALLS)', context.callees),
    formatRelationshipList('Imports / Dependencies', context.imports),
    formatRelationshipList('Imported by / Dependents', context.importedBy),
    formatRelationshipList('Parent / Containing', context.parent),
    formatRelationshipList('Inheritance (EXTENDS / IMPLEMENTS)', context.inheritance),
  ];

  const relationshipsIncluded = sections.reduce((sum, s) => sum + s.count, 0);
  const lineRange =
    context.startLine !== null && context.endLine !== null
      ? `:${context.startLine}-${context.endLine}`
      : '';

  const userLines = [
    `Target: ${context.name} (${context.kind})${context.isExported ? ' [exported]' : ''}`,
    `Location: ${context.filePath}${lineRange}`,
    context.sourceTruncated
      ? 'Note: Source snippet was truncated to respect the context limit.'
      : '',
    context.unresolvedCount > 0
      ? `Note: ${context.unresolvedCount} unresolved/syntactic reference(s) exist and must not be treated as confirmed targets.`
      : '',
    '',
    'Direct graph relationships:',
    ...sections.map((s) => s.text),
    '',
    'Source snippet:',
    '```',
    context.sourceSnippet,
    '```',
  ].filter((line) => line !== '');

  return {
    messages: [
      systemMessage,
      {
        role: 'user',
        content: userLines.join('\n'),
      },
    ],
    relationshipsIncluded,
  };
}
