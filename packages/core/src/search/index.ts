export { parseSearchQuery } from './query-parser.js';
export { rankSearchResults, type RankCandidateInput } from './ranking.js';
export { DEFAULT_SEARCH_LIMIT, MAX_SEARCH_LIMIT, searchRepository } from './search-engine.js';
export {
  INDEXABLE_SYMBOL_KINDS,
  buildSearchDocumentsForFile,
  type BuildSearchDocumentsInput,
} from './search-indexer.js';
export type {
  ParsedSearchQuery,
  SearchMatchCategory,
  SearchQueryOptions,
  SearchResponse,
  SearchResultItem,
} from './search.types.js';
export {
  buildContextSnippet,
  extractLeadingCommentLines,
  normalizeFilterPath,
  sliceLineRange,
  splitSourceLines,
} from './search-utils.js';
