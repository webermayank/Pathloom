import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { PathloomError } from '@pathloom/shared';
import { resolveDatabasePaths } from '../storage/connection.js';
import { PathloomDatabase } from '../storage/database.js';
import { assertFts5Supported } from '../storage/migrations/002_fts5_search.js';
import type { SearchDocumentKind } from '../storage/storage.types.js';
import { parseSearchQuery } from './query-parser.js';
import { rankSearchResults, type RankCandidateInput } from './ranking.js';
import type { SearchQueryOptions, SearchResponse } from './search.types.js';
import { normalizeFilterPath } from './search-utils.js';

export const DEFAULT_SEARCH_LIMIT = 20;
export const MAX_SEARCH_LIMIT = 100;

interface SearchRow {
  stable_doc_id: string;
  doc_kind: string;
  symbol_id: string | null;
  symbol_name: string;
  symbol_type: string;
  parent_symbol_name: string | null;
  file_path: string;
  file_name: string;
  content: string;
  start_line: number;
  end_line: number;
  bm25_score: number;
}

export function searchRepository(
  targetPath: string,
  rawQuery: string,
  options: SearchQueryOptions = {},
): SearchResponse {
  const startTime = performance.now();
  const limit = validateLimit(options.limit);
  const symbolType = validateOptionalTextFilter(options.symbolType, '--type');
  const filePattern = validateOptionalTextFilter(options.filePattern, '--file');
  const pathPattern =
    options.pathPattern !== undefined ? normalizeFilterPath(options.pathPattern) : undefined;

  const parsedQuery = parseSearchQuery(rawQuery, Boolean(options.advanced));
  const repositoryRoot = resolveExistingRepoRoot(targetPath);

  const dbPaths = resolveDatabasePaths(repositoryRoot);
  if (!existsSync(dbPaths.dbPath)) {
    throw new PathloomError(
      'No Pathloom index found.\nRun `pathloom index .` before searching.',
      'DATABASE_NOT_FOUND',
    );
  }

  const db = PathloomDatabase.openExisting({ repositoryRoot });

  try {
    assertFts5Supported(db.db);

    const repository = db.repositories.findByRootPath(repositoryRoot);
    if (!repository) {
      throw new PathloomError(
        'No Pathloom index found.\nRun `pathloom index .` before searching.',
        'REPOSITORY_NOT_INDEXED',
      );
    }

    const whereClauses: string[] = ['d.repository_id = ?', 'search_documents_fts MATCH ?'];
    const params: Array<string | number> = [repository.id, parsedQuery.ftsQuery];

    if (symbolType) {
      whereClauses.push('d.symbol_type = ?');
      params.push(symbolType);
    }

    if (pathPattern && pathPattern.length > 0) {
      if (pathPattern.includes('*')) {
        whereClauses.push("d.file_path LIKE ? ESCAPE '\\'");
        params.push(wildcardToLikePattern(pathPattern));
      } else {
        whereClauses.push("(d.file_path = ? OR d.file_path LIKE ? ESCAPE '\\')");
        params.push(pathPattern, `${escapeLikeLiteral(pathPattern)}/%`);
      }
    }

    if (filePattern) {
      if (filePattern.includes('*')) {
        whereClauses.push("d.file_name LIKE ? ESCAPE '\\'");
        params.push(wildcardToLikePattern(filePattern));
      } else {
        whereClauses.push('d.file_name = ?');
        params.push(filePattern);
      }
    }

    const candidateLimit = Math.min(Math.max(limit * 5, 50), 500);
    params.push(candidateLimit);

    const sql = `
      SELECT
        d.stable_doc_id,
        d.doc_kind,
        d.symbol_id,
        d.symbol_name,
        d.symbol_type,
        d.parent_symbol_name,
        d.file_path,
        d.file_name,
        d.content,
        d.start_line,
        d.end_line,
        bm25(search_documents_fts, 2.0, 2.5, 4.0, 1.0, 1.0) AS bm25_score
      FROM search_documents_fts
      INNER JOIN search_documents d ON d.id = search_documents_fts.rowid
      WHERE ${whereClauses.join(' AND ')}
      ORDER BY bm25_score ASC
      LIMIT ?
    `;

    let rows: SearchRow[];
    try {
      rows = db.db.prepare(sql).all(...params) as unknown as SearchRow[];
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.toLowerCase().includes('fts5') || msg.toLowerCase().includes('syntax error')) {
        throw new PathloomError(`Invalid search query: ${msg}`, 'INVALID_SEARCH_QUERY', {
          cause: error,
        });
      }
      throw error;
    }

    const candidates: RankCandidateInput[] = rows.map((row) => ({
      stableDocId: row.stable_doc_id,
      docKind: row.doc_kind as SearchDocumentKind,
      symbolId: row.symbol_id,
      symbolName: row.symbol_name,
      symbolType: row.symbol_type,
      parentSymbolName: row.parent_symbol_name,
      filePath: row.file_path,
      fileName: row.file_name,
      content: row.content,
      startLine: row.start_line,
      endLine: row.end_line,
      bm25Score: row.bm25_score,
    }));

    const ranked = rankSearchResults(candidates, parsedQuery).slice(0, limit);
    const durationMs = Math.round((performance.now() - startTime) * 100) / 100;

    return {
      repositoryRoot,
      query: rawQuery,
      ftsQuery: parsedQuery.ftsQuery,
      totalReturned: ranked.length,
      durationMs,
      results: ranked,
    };
  } finally {
    db.close();
  }
}

function resolveExistingRepoRoot(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  try {
    return realpathSync.native(resolved);
  } catch {
    return resolved;
  }
}

function validateLimit(limit: number | undefined): number {
  if (limit === undefined) {
    return DEFAULT_SEARCH_LIMIT;
  }
  if (!Number.isInteger(limit) || limit <= 0 || limit > MAX_SEARCH_LIMIT) {
    throw new PathloomError(
      `Invalid --limit value "${limit}". Expected an integer between 1 and ${MAX_SEARCH_LIMIT}.`,
      'INVALID_SEARCH_FILTER',
    );
  }
  return limit;
}

function validateOptionalTextFilter(
  value: string | undefined,
  flagName: string,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new PathloomError(`Filter ${flagName} cannot be empty.`, 'INVALID_SEARCH_FILTER');
  }
  return trimmed;
}

function escapeLikeLiteral(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function wildcardToLikePattern(pattern: string): string {
  return escapeLikeLiteral(pattern).replace(/\*/g, '%');
}
