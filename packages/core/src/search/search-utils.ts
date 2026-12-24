import { PathloomError } from '@pathloom/shared';

const MAX_COMMENT_LOOKBACK_LINES = 15;

export function splitSourceLines(source: string): string[] {
  if (source.length === 0) {
    return [];
  }
  return source.split(/\r?\n/);
}

export function sliceLineRange(
  lines: readonly string[],
  startLine: number,
  endLine: number,
): string {
  if (lines.length === 0) {
    return '';
  }
  const safeStart = Math.max(1, startLine);
  const safeEnd = Math.min(lines.length, Math.max(safeStart, endLine));
  return lines.slice(safeStart - 1, safeEnd).join('\n');
}

export function extractLeadingCommentLines(
  lines: readonly string[],
  symbolStartLine: number,
): string {
  if (symbolStartLine <= 1 || lines.length === 0) {
    return '';
  }

  const collected: string[] = [];
  let inBlockComment = false;
  const minLine = Math.max(1, symbolStartLine - MAX_COMMENT_LOOKBACK_LINES);

  for (let lineNum = symbolStartLine - 1; lineNum >= minLine; lineNum -= 1) {
    const raw = lines[lineNum - 1];
    if (raw === undefined) {
      break;
    }
    const trimmed = raw.trim();

    if (inBlockComment) {
      collected.push(raw);
      if (trimmed.startsWith('/*')) {
        inBlockComment = false;
        break;
      }
      continue;
    }

    if (trimmed.endsWith('*/')) {
      inBlockComment = true;
      collected.push(raw);
      if (trimmed.startsWith('/*')) {
        inBlockComment = false;
        break;
      }
      continue;
    }

    if (trimmed.startsWith('//')) {
      collected.push(raw);
      continue;
    }

    if (trimmed === '' && collected.length === 0) {
      continue;
    }

    break;
  }

  if (collected.length === 0) {
    return '';
  }

  return collected.reverse().join('\n');
}

export function buildContextSnippet(
  content: string,
  terms: readonly string[],
  phrases: readonly string[],
  maxLength = 160,
): string {
  const lines = splitSourceLines(content)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    return '';
  }

  const needles = [...phrases, ...terms].map((t) => t.toLowerCase()).filter((t) => t.length > 0);

  let matchedLine = lines[0] ?? '';
  if (needles.length > 0) {
    const found = lines.find((line) => {
      const lower = line.toLowerCase();
      return needles.some((needle) => lower.includes(needle));
    });
    if (found) {
      matchedLine = found;
    }
  }

  if (matchedLine.length <= maxLength) {
    return matchedLine;
  }
  return `${matchedLine.slice(0, maxLength - 3)}...`;
}

export function normalizeFilterPath(rawPath: string): string {
  const posix = rawPath.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
  if (posix === '..' || posix.startsWith('../') || posix.includes('/../')) {
    throw new PathloomError(
      `Invalid path filter "${rawPath}": path traversal outside the repository is not allowed.`,
      'INVALID_SEARCH_FILTER',
    );
  }
  return posix;
}
