import type { ParsedSearchQuery, SearchMatchCategory, SearchResultItem } from './search.types.js';
import { buildContextSnippet } from './search-utils.js';

export interface RankCandidateInput {
  readonly stableDocId: string;
  readonly docKind: 'file' | 'symbol';
  readonly symbolId: string | null;
  readonly symbolName: string;
  readonly symbolType: string;
  readonly parentSymbolName: string | null;
  readonly filePath: string;
  readonly fileName: string;
  readonly content: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly bm25Score: number;
}

const HIGH_VALUE_SYMBOL_TYPES: ReadonlySet<string> = new Set([
  'class',
  'interface',
  'function',
  'method',
  'type_alias',
  'enum',
]);

export function rankSearchResults(
  candidates: readonly RankCandidateInput[],
  parsedQuery: ParsedSearchQuery,
): SearchResultItem[] {
  const rawLower = parsedQuery.rawQuery
    .trim()
    .replace(/^"+|"+$/g, '')
    .toLowerCase();
  const termsLower = parsedQuery.terms.map((t) => t.toLowerCase()).filter((t) => t.length > 0);
  const phrasesLower = parsedQuery.phrases.map((p) => p.toLowerCase()).filter((p) => p.length > 0);

  const scored = candidates.map((candidate): SearchResultItem => {
    const bm25Magnitude = Math.max(0, -candidate.bm25Score);
    let score = bm25Magnitude;
    let matchCategory: SearchMatchCategory = 'content';

    const symbolLower = candidate.symbolName.toLowerCase();
    const fileNameLower = candidate.fileName.toLowerCase();
    const fileNameStem = fileNameLower.replace(/\.[^.]+$/, '');
    const filePathLower = candidate.filePath.toLowerCase();
    const contentLower = candidate.content.toLowerCase();

    if (candidate.docKind === 'symbol') {
      if (symbolLower === rawLower) {
        score += 3.0;
        matchCategory = 'symbol_name';
      } else if (termsLower.some((term) => symbolLower.includes(term))) {
        score += 1.5;
        matchCategory = 'symbol_name';
      }

      if (HIGH_VALUE_SYMBOL_TYPES.has(candidate.symbolType)) {
        score += 0.3;
      }
    }

    if (fileNameLower === rawLower || fileNameStem === rawLower) {
      score += 2.0;
      if (matchCategory === 'content') {
        matchCategory = 'file_path';
      }
    } else if (termsLower.some((term) => filePathLower.includes(term))) {
      score += 0.8;
      if (matchCategory === 'content') {
        matchCategory = 'file_path';
      }
    }

    if (
      phrasesLower.some((phrase) => contentLower.includes(phrase)) ||
      (termsLower.length > 1 && contentLower.includes(rawLower))
    ) {
      score += 0.7;
    }

    const roundedScore = Math.round(score * 10000) / 10000;

    return {
      stableDocId: candidate.stableDocId,
      docKind: candidate.docKind,
      symbolId: candidate.symbolId,
      symbolName: candidate.symbolName,
      symbolType: candidate.symbolType,
      parentSymbolName: candidate.parentSymbolName,
      filePath: candidate.filePath,
      fileName: candidate.fileName,
      startLine: candidate.startLine,
      endLine: candidate.endLine,
      score: roundedScore,
      bm25Score: Math.round(candidate.bm25Score * 10000) / 10000,
      matchCategory,
      snippet: buildContextSnippet(candidate.content, parsedQuery.terms, parsedQuery.phrases),
    };
  });

  return scored.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    if (a.docKind !== b.docKind) {
      return a.docKind === 'symbol' ? -1 : 1;
    }
    const pathCmp = a.filePath.localeCompare(b.filePath);
    if (pathCmp !== 0) {
      return pathCmp;
    }
    if (a.startLine !== b.startLine) {
      return a.startLine - b.startLine;
    }
    return a.stableDocId.localeCompare(b.stableDocId);
  });
}
