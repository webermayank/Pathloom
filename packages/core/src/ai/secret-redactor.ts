export interface RedactionResult {
  readonly text: string;
  readonly redacted: boolean;
  readonly redactionCount: number;
}

interface RedactionRule {
  readonly label: string;
  readonly pattern: RegExp;
  readonly replace?: (match: string, ...groups: string[]) => string;
}

const PRIVATE_KEY_BLOCK_RE =
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;

const REDACTION_RULES: readonly RedactionRule[] = [
  {
    label: 'AWS_KEY',
    pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  },
  {
    label: 'GITHUB_TOKEN',
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
  },
  {
    label: 'SLACK_TOKEN',
    pattern: /\bxox[baprs]-[A-Za-z0-9-]{16,}\b/g,
  },
  {
    label: 'STRIPE_KEY',
    pattern: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g,
  },
  {
    label: 'GEMINI_KEY',
    pattern: /\bAIza[0-9A-Za-z\-_]{30,}\b/g,
  },
  {
    label: 'GEMINI_KEY',
    pattern: /\bAQ\.[0-9A-Za-z\-_]{20,}\b/g,
  },
  {
    label: 'OPENAI_KEY',
    pattern: /\bsk-(?:proj-)?[A-Za-z0-9\-_]{20,}\b/g,
  },
  {
    label: 'JWT',
    pattern: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
  },
  {
    label: 'AUTH_HEADER',
    pattern: /\b(Bearer|Basic)\s+([A-Za-z0-9\-._~+/]+=*){1,}/gi,
    replace: (_match: string, scheme: string) => `${scheme} [REDACTED:AUTH_TOKEN]`,
  },
  {
    label: 'SECRET_ASSIGNMENT',
    pattern:
      /(\b(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|refresh[_-]?token|private[_-]?key|client[_-]?secret)\b\s*[:=]\s*)(["'`])([^"'`\r\n]{6,})\2/gi,
    replace: (_match: string, prefix: string, quote: string) =>
      `${prefix}${quote}[REDACTED:SECRET]${quote}`,
  },
];

/**
 * Best-effort redaction of common credentials and private-key blocks in source snippets.
 * This cannot guarantee detection of all secrets (e.g. encoded, split, or custom formats).
 * Preserves line structure where practical.
 */
export function redactSecretsInSource(input: string): RedactionResult {
  let redactionCount = 0;

  let text = input.replace(PRIVATE_KEY_BLOCK_RE, (block: string) => {
    redactionCount += 1;
    const lineCount = block.split(/\r?\n/).length;
    if (lineCount <= 1) {
      return '[REDACTED:PRIVATE_KEY]';
    }
    const placeholders = Array.from({ length: lineCount }, (_unused, idx) =>
      idx === 0 ? '[REDACTED:PRIVATE_KEY]' : '[REDACTED:PRIVATE_KEY_LINE]',
    );
    return placeholders.join('\n');
  });

  for (const rule of REDACTION_RULES) {
    text = text.replace(rule.pattern, (match: string, ...args: string[]) => {
      if (match.includes('[REDACTED:')) {
        return match;
      }
      redactionCount += 1;
      if (rule.replace) {
        return rule.replace(match, ...args);
      }
      return `[REDACTED:${rule.label}]`;
    });
  }

  return {
    text,
    redacted: redactionCount > 0,
    redactionCount,
  };
}
