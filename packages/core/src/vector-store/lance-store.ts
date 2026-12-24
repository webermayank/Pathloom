import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import * as lancedb from '@lancedb/lancedb';
import { PathloomError } from '@pathloom/shared';
import {
  VECTOR_TABLE_NAME,
  buildLanceWhereClause,
  resolveVectorsDir,
  validateVectorRecords,
} from './vector-schema.js';
import type { VectorRecord, VectorSearchFilter, VectorSearchHit } from './vector.types.js';

export class LanceVectorStore {
  readonly vectorsDir: string;
  private readonly connection: lancedb.Connection;
  private closed = false;

  private constructor(vectorsDir: string, connection: lancedb.Connection) {
    this.vectorsDir = vectorsDir;
    this.connection = connection;
  }

  static async open(repositoryRoot: string): Promise<LanceVectorStore> {
    const vectorsDir = resolveVectorsDir(repositoryRoot);
    await mkdir(vectorsDir, { recursive: true });
    try {
      const connection = await lancedb.connect(vectorsDir);
      return new LanceVectorStore(vectorsDir, connection);
    } catch (error: unknown) {
      throw new PathloomError(
        `Failed to open LanceDB vector store at ${vectorsDir}: ${error instanceof Error ? error.message : String(error)}`,
        'VECTOR_STORE_ERROR',
        { cause: error },
      );
    }
  }

  static async openExisting(repositoryRoot: string): Promise<LanceVectorStore> {
    const vectorsDir = resolveVectorsDir(repositoryRoot);
    if (!existsSync(vectorsDir)) {
      throw new PathloomError(
        'No Pathloom vector index found.\nRun `pathloom embeddings build .` first.',
        'VECTOR_INDEX_NOT_FOUND',
      );
    }
    return LanceVectorStore.open(repositoryRoot);
  }

  async hasTable(): Promise<boolean> {
    const names = await this.connection.tableNames();
    return names.includes(VECTOR_TABLE_NAME);
  }

  async upsertRecords(
    records: readonly VectorRecord[],
    expectedDimensions?: number,
  ): Promise<void> {
    if (records.length === 0) {
      return;
    }

    validateVectorRecords(records, expectedDimensions);
    const mutableRows = records.map((r) => ({ ...r, vector: [...r.vector] }));

    try {
      const exists = await this.hasTable();
      if (!exists) {
        await this.connection.createTable(VECTOR_TABLE_NAME, mutableRows);
        return;
      }

      const table = await this.connection.openTable(VECTOR_TABLE_NAME);
      await table
        .mergeInsert('chunk_id')
        .whenMatchedUpdateAll()
        .whenNotMatchedInsertAll()
        .execute(mutableRows);
    } catch (error: unknown) {
      if (error instanceof PathloomError) {
        throw error;
      }
      throw new PathloomError(
        `Failed to upsert vectors in LanceDB: ${error instanceof Error ? error.message : String(error)}`,
        'VECTOR_STORE_ERROR',
        { cause: error },
      );
    }
  }

  async deleteByFileIds(repositoryId: number, fileIds: readonly number[]): Promise<void> {
    if (fileIds.length === 0 || !(await this.hasTable())) {
      return;
    }

    const table = await this.connection.openTable(VECTOR_TABLE_NAME);
    const validIds = fileIds.filter((id) => Number.isInteger(id) && id > 0);
    if (validIds.length === 0) {
      return;
    }

    const batchSize = 100;
    for (let i = 0; i < validIds.length; i += batchSize) {
      const slice = validIds.slice(i, i + batchSize);
      await table.delete(`repository_id = ${repositoryId} AND file_id IN (${slice.join(', ')})`);
    }
  }

  async deleteByRepositoryId(repositoryId: number): Promise<void> {
    if (!(await this.hasTable())) {
      return;
    }
    const table = await this.connection.openTable(VECTOR_TABLE_NAME);
    await table.delete(`repository_id = ${repositoryId}`);
  }

  async dropTable(): Promise<void> {
    if (await this.hasTable()) {
      await this.connection.dropTable(VECTOR_TABLE_NAME);
    }
  }

  async countByRepositoryId(repositoryId: number): Promise<number> {
    if (!(await this.hasTable())) {
      return 0;
    }
    const table = await this.connection.openTable(VECTOR_TABLE_NAME);
    return table.countRows(`repository_id = ${repositoryId}`);
  }

  async searchNearest(
    queryVector: readonly number[],
    limit: number,
    filter: VectorSearchFilter,
    expectedDimensions?: number,
  ): Promise<VectorSearchHit[]> {
    if (queryVector.length === 0) {
      throw new PathloomError(
        'Query embedding vector cannot be empty.',
        'VECTOR_DIMENSION_MISMATCH',
      );
    }
    if (expectedDimensions !== undefined && queryVector.length !== expectedDimensions) {
      throw new PathloomError(
        `Query embedding dimension mismatch: expected ${expectedDimensions}, got ${queryVector.length}.`,
        'VECTOR_DIMENSION_MISMATCH',
      );
    }

    if (!(await this.hasTable())) {
      throw new PathloomError(
        'No Pathloom vector index found.\nRun `pathloom embeddings build .` first.',
        'VECTOR_INDEX_NOT_FOUND',
      );
    }

    const table = await this.connection.openTable(VECTOR_TABLE_NAME);
    const whereClause = buildLanceWhereClause(filter);

    const rawRows = (await table
      .vectorSearch([...queryVector])
      .where(whereClause)
      .limit(limit)
      .toArray()) as Array<VectorRecord & { _distance?: number }>;

    return rawRows.map((row) => {
      const rawDistance =
        typeof row._distance === 'number' && Number.isFinite(row._distance) ? row._distance : 0;
      const clampedDistance = Math.max(0, rawDistance);
      const similarityScore = Math.round((1 / (1 + clampedDistance)) * 10000) / 10000;

      return {
        record: {
          chunk_id: row.chunk_id,
          repository_id: row.repository_id,
          file_id: row.file_id,
          symbol_id: row.symbol_id,
          relative_path: row.relative_path,
          file_name: row.file_name,
          symbol_name: row.symbol_name,
          symbol_type: row.symbol_type,
          parent_symbol_name: row.parent_symbol_name,
          start_line: row.start_line,
          end_line: row.end_line,
          content: row.content,
          content_hash: row.content_hash,
          model: row.model,
          vector: [...row.vector],
        },
        distance: Math.round(clampedDistance * 10000) / 10000,
        similarityScore,
      };
    });
  }

  close(): void {
    if (!this.closed) {
      this.closed = true;
      this.connection.close();
    }
  }
}
