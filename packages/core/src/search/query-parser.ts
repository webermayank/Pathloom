import { PathloomError } from '@pathloom/shared';
import type { ParsedSearchQuery } from './search.types.js';

export function parseSearchQuery(rawQuery: string, advanced = false): ParsedSearchQuery {
  const trimmed = rawQuery.trim();
  if (trimmed.length === 0) {
    throw new PathloomError('Search query cannot be empty.', 'INVALID_SEARCH_QUERY');
  }

  if (advanced) {
    validateAdvancedFtsQuery(trimmed);
    const terms = extractSimpleWords(trimmed);
    return {
      rawQuery,
      ftsQuery: trimmed,
      terms,
      phrases: [],
      isAdvanced: true,
    };
  }

  const tokens = tokenizeNormalQuery(trimmed);
  if (tokens.length === 0) {
    throw new PathloomError(
      'Search query does not contain any searchable terms.',
      'INVALID_SEARCH_QUERY',
    );
  }

  const ftsParts: string[] = [];
  const terms: string[] = [];
  const phrases: string[] = [];

  for (const token of tokens) {
    if (token.isPhrase) {
      const escaped = escapeFtsPhrase(token.value);
      if (escaped.length > 0) {
        ftsParts.push(`"${escaped}"`);
        phrases.push(token.value);
      }
      continue;
    }

    if (token.value.endsWith('*') && token.value.length > 1) {
      const stem = token.value.slice(0, -1);
      const escapedStem = escapeFtsPhrase(stem);
      if (escapedStem.length > 0) {
        ftsParts.push(`"${escapedStem}"*`);
        terms.push(stem);
      }
      continue;
    }

    const escaped = escapeFtsPhrase(token.value);
    if (escaped.length > 0) {
      ftsParts.push(`"${escaped}"`);
      terms.push(token.value);
    }
  }

  if (ftsParts.length === 0) {
    throw new PathloomError(
      'Search query does not contain any searchable terms.',
      'INVALID_SEARCH_QUERY',
    );
  }

  return {
    rawQuery,
    ftsQuery: ftsParts.join(' AND '),
    terms,
    phrases,
    isAdvanced: false,
  };
}

interface QueryToken {
  readonly value: string;
  readonly isPhrase: boolean;
}

function tokenizeNormalQuery(input: string): QueryToken[] {
  const tokens: QueryToken[] = [];
  let i = 0;

  while (i < input.length) {
    while (i < input.length && /\s/.test(input[i] ?? '')) {
      i += 1;
    }
    if (i >= input.length) {
      break;
    }

    if (input[i] === '"') {
      const closeIndex = input.indexOf('"', i + 1);
      if (closeIndex === -1) {
        throw new PathloomError(
          'Malformed search query: unclosed double quote.',
          'INVALID_SEARCH_QUERY',
        );
      }
      const phrase = input.slice(i + 1, closeIndex).trim();
      if (phrase.length > 0) {
        tokens.push({ value: phrase, isPhrase: true });
      }
      i = closeIndex + 1;
      continue;
    }

    let end = i;
    while (end < input.length && !/\s/.test(input[end] ?? '')) {
      end += 1;
    }
    const word = input.slice(i, end);
    if (word.length > 0) {
      tokens.push({ value: word, isPhrase: false });
    }
    i = end;
  }

  return tokens;
}

function validateAdvancedFtsQuery(query: string): void {
  let inQuotes = false;
  let parenDepth = 0;

  for (let i = 0; i < query.length; i += 1) {
    const ch = query[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === '(') {
        parenDepth += 1;
      } else if (ch === ')') {
        parenDepth -= 1;
        if (parenDepth < 0) {
          throw new PathloomError(
            'Malformed FTS query: unmatched closing parenthesis.',
            'INVALID_SEARCH_QUERY',
          );
        }
      }
    }
  }

  if (inQuotes) {
    throw new PathloomError('Malformed FTS query: unclosed double quote.', 'INVALID_SEARCH_QUERY');
  }
  if (parenDepth !== 0) {
    throw new PathloomError(
      'Malformed FTS query: unclosed opening parenthesis.',
      'INVALID_SEARCH_QUERY',
    );
  }
  if (/^(AND|OR|NOT)\b|\b(AND|OR|NOT)$/i.test(query)) {
    throw new PathloomError(
      'Malformed FTS query: boolean operator cannot appear at the start or end.',
      'INVALID_SEARCH_QUERY',
    );
  }
}

function escapeFtsPhrase(value: string): string {
  return value.replace(/"/g, '""').trim();
}

function extractSimpleWords(query: string): string[] {
  return query
    .replace(/["()*]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^(AND|OR|NOT|NEAR)$/i.test(w));
}
