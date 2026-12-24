import type { DatabaseSync } from 'node:sqlite';

export type VectorIndexStatus = 'pending' | 'completed' | 'failed';

export interface VectorIndexMetadataRecord {
  readonly repositoryId: number;
  readonly provider: string;
  readonly model: string;
  readonly dimensions: number;
  readonly updatedAt: string;
}

export interface FileVectorStateRecord {
  readonly fileId: number;
  readonly repositoryId: number;
  readonly contentHash: string;
  readonly model: string;
  readonly status: VectorIndexStatus;
  readonly chunkCount: number;
  readonly lastError: string | null;
  readonly updatedAt: string;
}

interface MetadataRow {
  repository_id: number;
  provider: string;
  model: string;
  dimensions: number;
  updated_at: string;
}

interface StateRow {
  file_id: number;
  repository_id: number;
  content_hash: string;
  model: string;
  status: string;
  chunk_count: number;
  last_error: string | null;
  updated_at: string;
}

export class VectorsRepository {
  constructor(private readonly db: DatabaseSync) {}

  getMetadata(repositoryId: number): VectorIndexMetadataRecord | null {
    const row = this.db
      .prepare('SELECT * FROM vector_index_metadata WHERE repository_id = ?')
      .get(repositoryId) as MetadataRow | undefined;

    if (!row) {
      return null;
    }

    return {
      repositoryId: row.repository_id,
      provider: row.provider,
      model: row.model,
      dimensions: row.dimensions,
      updatedAt: row.updated_at,
    };
  }

  upsertMetadata(input: VectorIndexMetadataRecord): void {
    this.db
      .prepare(
        `INSERT INTO vector_index_metadata (repository_id, provider, model, dimensions, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(repository_id) DO UPDATE SET
           provider = excluded.provider,
           model = excluded.model,
           dimensions = excluded.dimensions,
           updated_at = excluded.updated_at`,
      )
      .run(input.repositoryId, input.provider, input.model, input.dimensions, input.updatedAt);
  }

  deleteMetadata(repositoryId: number): void {
    this.db.prepare('DELETE FROM vector_index_metadata WHERE repository_id = ?').run(repositoryId);
  }

  findStatesByRepositoryId(repositoryId: number): FileVectorStateRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM file_vector_states WHERE repository_id = ?')
      .all(repositoryId) as unknown as StateRow[];

    return rows.map((row) => ({
      fileId: row.file_id,
      repositoryId: row.repository_id,
      contentHash: row.content_hash,
      model: row.model,
      status: row.status as VectorIndexStatus,
      chunkCount: row.chunk_count,
      lastError: row.last_error,
      updatedAt: row.updated_at,
    }));
  }

  upsertFileState(input: FileVectorStateRecord): void {
    this.db
      .prepare(
        `INSERT INTO file_vector_states (
          file_id, repository_id, content_hash, model, status, chunk_count, last_error, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(file_id) DO UPDATE SET
          content_hash = excluded.content_hash,
          model = excluded.model,
          status = excluded.status,
          chunk_count = excluded.chunk_count,
          last_error = excluded.last_error,
          updated_at = excluded.updated_at`,
      )
      .run(
        input.fileId,
        input.repositoryId,
        input.contentHash,
        input.model,
        input.status,
        input.chunkCount,
        input.lastError,
        input.updatedAt,
      );
  }

  deleteStatesByRepositoryId(repositoryId: number): void {
    this.db.prepare('DELETE FROM file_vector_states WHERE repository_id = ?').run(repositoryId);
  }
}
