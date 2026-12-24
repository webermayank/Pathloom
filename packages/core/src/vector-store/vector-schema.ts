import path from 'node:path';
import { PathloomError } from '@pathloom/shared';
import { normalizeFilterPath } from '../search/search-utils.js';
import { PATHLOOM_DIR_NAME } from '../storage/connection.js';
import type { VectorRecord, VectorSearchFilter } from './vector.types.js';

export const VECTORS_DIR_NAME = 'vectors';
export const VECTOR_TABLE_NAME = 'code_chunks';

export function resolveVectorsDir(repositoryRoot: string): string {
  return path.join(repositoryRoot, PATHLOOM_DIR_NAME, VECTORS_DIR_NAME);
}

export function validateVectorRecords(
  records: readonly VectorRecord[],
  expectedDimensions?: number,
): number {
  if (records.length === 0) {
    return expectedDimensions ?? 0;
  }

  let dim = expectedDimensions;

  for (const record of records) {
    if (record.vector.length === 0) {
      throw new PathloomError(
        `Vector record "${record.chunk_id}" has an empty embedding vector.`,
        'VECTOR_DIMENSION_MISMATCH',
      );
    }

    if (dim === undefined) {
      dim = record.vector.length;
    } else if (record.vector.length !== dim) {
      throw new PathloomError(
        `Vector dimension mismatch for "${record.chunk_id}": expected ${dim}, got ${record.vector.length}.`,
        'VECTOR_DIMENSION_MISMATCH',
      );
    }

    for (let i = 0; i < record.vector.length; i += 1) {
      const value = record.vector[i];
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new PathloomError(
          `Vector record "${record.chunk_id}" contains non-finite value at index ${i}.`,
          'INVALID_VECTOR_DATA',
        );
      }
    }
  }

  return dim ?? 0;
}

export function buildLanceWhereClause(filter: VectorSearchFilter): string {
  if (!Number.isInteger(filter.repositoryId) || filter.repositoryId <= 0) {
    throw new PathloomError(
      `Invalid repositoryId for vector search: ${filter.repositoryId}`,
      'INVALID_VECTOR_FILTER',
    );
  }

  const clauses: string[] = [`repository_id = ${filter.repositoryId}`];

  if (filter.symbolType !== undefined) {
    const trimmedType = filter.symbolType.trim();
    if (trimmedType.length === 0) {
      throw new PathloomError('Filter --type cannot be empty.', 'INVALID_VECTOR_FILTER');
    }
    clauses.push(`symbol_type = '${escapeSqlString(trimmedType)}'`);
  }

  if (filter.pathPattern !== undefined) {
    const normalized = normalizeFilterPath(filter.pathPattern);
    if (normalized.length > 0) {
      if (normalized.includes('*')) {
        clauses.push(`relative_path LIKE '${escapeSqlLikePattern(normalized)}'`);
      } else {
        const escaped = escapeSqlString(normalized);
        clauses.push(`(relative_path = '${escaped}' OR relative_path LIKE '${escaped}/%')`);
      }
    }
  }

  if (filter.filePattern !== undefined) {
    const trimmedFile = filter.filePattern.trim();
    if (trimmedFile.length === 0) {
      throw new PathloomError('Filter --file cannot be empty.', 'INVALID_VECTOR_FILTER');
    }
    if (trimmedFile.includes('*')) {
      clauses.push(`file_name LIKE '${escapeSqlLikePattern(trimmedFile)}'`);
    } else {
      clauses.push(`file_name = '${escapeSqlString(trimmedFile)}'`);
    }
  }

  return clauses.join(' AND ');
}

export function escapeSqlString(value: string): string {
  return value.replace(/'/g, "''");
}

function escapeSqlLikePattern(pattern: string): string {
  return escapeSqlString(pattern).replace(/%/g, '\\%').replace(/_/g, '\\_').replace(/\*/g, '%');
}
