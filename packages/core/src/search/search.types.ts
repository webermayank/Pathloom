import type { SearchDocumentKind } from '../storage/storage.types.js';

export type SearchMatchCategory = 'symbol_name' | 'file_path' | 'content';

export interface SearchQueryOptions {
  readonly limit?: number;
  readonly symbolType?: string;
  readonly pathPattern?: string;
  readonly filePattern?: string;
  readonly advanced?: boolean;
}

export interface ParsedSearchQuery {
  readonly rawQuery: string;
  readonly ftsQuery: string;
  readonly terms: readonly string[];
  readonly phrases: readonly string[];
  readonly isAdvanced: boolean;
}

export interface SearchResultItem {
  readonly stableDocId: string;
  readonly docKind: SearchDocumentKind;
  readonly symbolId: string | null;
  readonly symbolName: string;
  readonly symbolType: string;
  readonly parentSymbolName: string | null;
  readonly filePath: string;
  readonly fileName: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly score: number;
  readonly bm25Score: number;
  readonly matchCategory: SearchMatchCategory;
  readonly snippet: string;
}

export interface SearchResponse {
  readonly repositoryRoot: string;
  readonly query: string;
  readonly ftsQuery: string;
  readonly totalReturned: number;
  readonly durationMs: number;
  readonly results: readonly SearchResultItem[];
}
