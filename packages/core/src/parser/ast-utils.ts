import { createHash } from 'node:crypto';
import type { SyntaxNode } from 'web-tree-sitter';
import type { ParseDiagnostic, SourceLocation } from './types.js';

export function getNodeLocation(node: SyntaxNode): SourceLocation {
  return {
    start: {
      line: node.startPosition.row + 1,
      column: node.startPosition.column + 1,
    },
    end: {
      line: node.endPosition.row + 1,
      column: node.endPosition.column + 1,
    },
  };
}

export function makeStableId(
  prefix: string,
  filePath: string,
  key: string,
  location: SourceLocation,
): string {
  const raw = `${filePath}|${key}|${location.start.line}:${location.start.column}-${location.end.line}:${location.end.column}`;
  const digest = createHash('sha256').update(raw).digest('hex').slice(0, 16);
  return `${prefix}_${digest}`;
}

export function stripQuotes(rawText: string): string {
  if (rawText.length >= 2) {
    const first = rawText[0];
    const last = rawText[rawText.length - 1];
    if ((first === "'" || first === '"' || first === '`') && first === last) {
      return rawText.slice(1, -1);
    }
  }
  return rawText;
}

export function collectSyntaxDiagnostics(
  rootNode: SyntaxNode,
  filePath: string,
): ParseDiagnostic[] {
  if (!rootNode.hasError) {
    return [];
  }

  const diagnostics: ParseDiagnostic[] = [];
  const stack: SyntaxNode[] = [rootNode];

  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) {
      continue;
    }

    if (node.type === 'ERROR') {
      diagnostics.push({
        filePath,
        severity: 'error',
        message: `Syntax error near "${truncateSnippet(node.text)}"`,
        location: getNodeLocation(node),
      });
      continue;
    }

    if (node.isMissing) {
      diagnostics.push({
        filePath,
        severity: 'error',
        message: `Missing expected syntax token (${node.type})`,
        location: getNodeLocation(node),
      });
      continue;
    }

    if (node.hasError) {
      for (let i = node.children.length - 1; i >= 0; i -= 1) {
        const child = node.children[i];
        if (child) {
          stack.push(child);
        }
      }
    }
  }

  if (diagnostics.length === 0) {
    diagnostics.push({
      filePath,
      severity: 'error',
      message: 'Syntax error detected in file',
      location: getNodeLocation(rootNode),
    });
  }

  return diagnostics;
}

function truncateSnippet(text: string, maxLength = 40): string {
  const singleLine = text.replace(/\s+/g, ' ').trim();
  if (singleLine.length <= maxLength) {
    return singleLine;
  }
  return `${singleLine.slice(0, maxLength - 3)}...`;
}
