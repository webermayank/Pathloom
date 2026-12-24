import type { DatabaseSync } from 'node:sqlite';
import type { FileRecord, ParseStatus, UpsertFileInput } from './storage.types.js';

interface FileRow {
  id: number;
  repository_id: number;
  relative_path: string;
  absolute_path: string;
  extension: string;
  language: string;
  size_bytes: number;
  line_count: number;
  content_hash: string;
  indexed_at: string;
  parse_status: string;
  last_error: string | null;
}

export class FilesRepository {
  constructor(private readonly db: DatabaseSync) {}

  findByRepositoryId(repositoryId: number): FileRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM files WHERE repository_id = ? ORDER BY relative_path ASC')
      .all(repositoryId) as unknown as FileRow[];

    return rows.map(mapFileRow);
  }

  upsertFile(input: UpsertFileInput): FileRecord {
    const existing = this.db
      .prepare('SELECT id FROM files WHERE repository_id = ? AND relative_path = ?')
      .get(input.repositoryId, input.relativePath) as { id: number } | undefined;

    if (existing) {
      this.db
        .prepare(
          `UPDATE files
           SET absolute_path = ?, extension = ?, language = ?, size_bytes = ?, line_count = ?,
               content_hash = ?, indexed_at = ?, parse_status = ?, last_error = ?
           WHERE id = ?`,
        )
        .run(
          input.absolutePath,
          input.extension,
          input.language,
          input.sizeBytes,
          input.lineCount,
          input.contentHash,
          input.indexedAt,
          input.parseStatus,
          input.lastError,
          existing.id,
        );

      return {
        id: existing.id,
        ...input,
      };
    }

    const result = this.db
      .prepare(
        `INSERT INTO files (
          repository_id, relative_path, absolute_path, extension, language,
          size_bytes, line_count, content_hash, indexed_at, parse_status, last_error
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.repositoryId,
        input.relativePath,
        input.absolutePath,
        input.extension,
        input.language,
        input.sizeBytes,
        input.lineCount,
        input.contentHash,
        input.indexedAt,
        input.parseStatus,
        input.lastError,
      );

    return {
      id: Number(result.lastInsertRowid),
      ...input,
    };
  }

  deleteByIds(fileIds: readonly number[]): void {
    if (fileIds.length === 0) {
      return;
    }
    const stmt = this.db.prepare('DELETE FROM files WHERE id = ?');
    for (const fileId of fileIds) {
      stmt.run(fileId);
    }
  }
}

function mapFileRow(row: FileRow): FileRecord {
  return {
    id: row.id,
    repositoryId: row.repository_id,
    relativePath: row.relative_path,
    absolutePath: row.absolute_path,
    extension: row.extension,
    language: row.language,
    sizeBytes: row.size_bytes,
    lineCount: row.line_count,
    contentHash: row.content_hash,
    indexedAt: row.indexed_at,
    parseStatus: row.parse_status as ParseStatus,
    lastError: row.last_error,
  };
}
