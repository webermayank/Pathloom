import { realpathSync } from 'node:fs';
import path from 'node:path';
import { PathloomError } from '@pathloom/shared';
import { EmbeddingError } from '../embeddings/embedding-errors.js';
import { createEmbeddingProvider } from '../embeddings/embedding-provider.js';
import { DEFAULT_SEARCH_LIMIT, MAX_SEARCH_LIMIT } from '../search/search-engine.js';
import { buildContextSnippet } from '../search/search-utils.js';
import { PathloomDatabase } from '../storage/database.js';
import { LanceVectorStore } from '../vector-store/lance-store.js';
import type { SemanticSearchOptions, SemanticSearchResponse } from './semantic.types.js';

export async function semanticSearch(
  targetPath: string,
  rawQuery: string,
  options: SemanticSearchOptions = {},
): Promise<SemanticSearchResponse> {
  const startTime = performance.now();
  const query = rawQuery.trim();
  if (query.length === 0) {
    throw new EmbeddingError('Semantic search query cannot be empty.', 'EMBEDDING_INVALID_INPUT');
  }

  const limit = validateLimit(options.limit);
  const repositoryRoot = resolveRepoRoot(targetPath);
  const db = PathloomDatabase.openExisting({ repositoryRoot });

  let vectorStore: LanceVectorStore | null = null;

  try {
    const repository = db.repositories.findByRootPath(repositoryRoot);
    if (!repository) {
      throw new PathloomError(
        'No Pathloom index found.\nRun `pathloom index .` before searching.',
        'REPOSITORY_NOT_INDEXED',
      );
    }

    const meta = db.vectors.getMetadata(repository.id);
    if (!meta) {
      throw new PathloomError(
        'No Pathloom vector index found.\nRun `pathloom embeddings build .` first.',
        'VECTOR_INDEX_NOT_FOUND',
      );
    }

    const provider = options.provider ?? createEmbeddingProvider(options.embeddingConfig);
    const modelInfo = await provider.getModelInfo();

    if (modelInfo.model !== meta.model || modelInfo.dimensions !== meta.dimensions) {
      throw new EmbeddingError(
        `Vector index model mismatch: index uses "${meta.model}" (${meta.dimensions}d), but configured model is "${modelInfo.model}" (${modelInfo.dimensions}d). Run "pathloom embeddings rebuild ." to rebuild incompatible vectors.`,
        'EMBEDDING_MODEL_MISMATCH',
      );
    }

    const queryVector = await provider.embedQuery(query);
    if (queryVector.length !== meta.dimensions) {
      throw new EmbeddingError(
        `Query embedding dimension mismatch: expected ${meta.dimensions}, got ${queryVector.length}.`,
        'EMBEDDING_DIMENSION_MISMATCH',
      );
    }

    vectorStore = await LanceVectorStore.openExisting(repositoryRoot);
    const hits = await vectorStore.searchNearest(
      queryVector,
      limit,
      {
        repositoryId: repository.id,
        ...(options.symbolType !== undefined ? { symbolType: options.symbolType } : {}),
        ...(options.pathPattern !== undefined ? { pathPattern: options.pathPattern } : {}),
        ...(options.filePattern !== undefined ? { filePattern: options.filePattern } : {}),
      },
      meta.dimensions,
    );

    const queryTerms = query.split(/\s+/).filter((t) => t.length > 0);
    const results = hits.map((hit) => ({
      chunkId: hit.record.chunk_id,
      symbolId: hit.record.symbol_id.length > 0 ? hit.record.symbol_id : null,
      symbolName: hit.record.symbol_name,
      symbolType: hit.record.symbol_type,
      parentSymbolName:
        hit.record.parent_symbol_name.length > 0 ? hit.record.parent_symbol_name : null,
      filePath: hit.record.relative_path,
      fileName: hit.record.file_name,
      startLine: hit.record.start_line,
      endLine: hit.record.end_line,
      distance: hit.distance,
      similarityScore: hit.similarityScore,
      model: hit.record.model,
      snippet: buildContextSnippet(hit.record.content, queryTerms, []),
    }));

    const durationMs = Math.round((performance.now() - startTime) * 100) / 100;

    return {
      repositoryRoot,
      query: rawQuery,
      model: meta.model,
      dimensions: meta.dimensions,
      scoreType: 'similarity_from_l2_distance',
      totalReturned: results.length,
      durationMs,
      results,
    };
  } finally {
    vectorStore?.close();
    db.close();
  }
}

function validateLimit(limit: number | undefined): number {
  if (limit === undefined) {
    return DEFAULT_SEARCH_LIMIT;
  }
  if (!Number.isInteger(limit) || limit <= 0 || limit > MAX_SEARCH_LIMIT) {
    throw new PathloomError(
      `Invalid --limit value "${limit}". Expected an integer between 1 and ${MAX_SEARCH_LIMIT}.`,
      'INVALID_VECTOR_FILTER',
    );
  }
  return limit;
}

function resolveRepoRoot(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  try {
    return realpathSync.native(resolved);
  } catch {
    return resolved;
  }
}
