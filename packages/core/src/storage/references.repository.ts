import type { DatabaseSync } from 'node:sqlite';
import type { ReferenceInsertInput, ReferenceRecord } from './storage.types.js';

interface ReferenceRow {
  id: number;
  file_id: number;
  source_symbol_id: string | null;
  target_symbol_id: string | null;
  referenced_name: string;
  reference_kind: string;
  resolution_status: string;
  start_line: number;
  start_column: number;
  end_line: number;
  end_column: number;
}

export class ReferencesRepository {
  constructor(private readonly db: DatabaseSync) {}

  replaceForFile(fileId: number, references: readonly ReferenceInsertInput[]): void {
    this.db.prepare('DELETE FROM "references" WHERE file_id = ?').run(fileId);
    if (references.length === 0) {
      return;
    }

    const insert = this.db.prepare(
      `INSERT INTO "references" (
        file_id, source_symbol_id, target_symbol_id, referenced_name,
        reference_kind, resolution_status, start_line, start_column, end_line, end_column
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const item of references) {
      insert.run(
        fileId,
        item.sourceSymbolId,
        item.targetSymbolId,
        item.referencedName,
        item.referenceKind,
        item.resolutionStatus,
        item.startLine,
        item.startColumn,
        item.endLine,
        item.endColumn,
      );
    }
  }

  countByRepositoryId(repositoryId: number): number {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM "references" r
         INNER JOIN files f ON f.id = r.file_id
         WHERE f.repository_id = ?`,
      )
      .get(repositoryId) as { count: number } | undefined;

    return row?.count ?? 0;
  }

  findByRepositoryId(repositoryId: number): ReferenceRecord[] {
    const rows = this.db
      .prepare(
        `SELECT r.*
         FROM "references" r
         INNER JOIN files f ON f.id = r.file_id
         WHERE f.repository_id = ?
         ORDER BY r.file_id ASC, r.start_line ASC, r.start_column ASC`,
      )
      .all(repositoryId) as unknown as ReferenceRow[];

    return rows.map((row) => ({
      id: row.id,
      fileId: row.file_id,
      sourceSymbolId: row.source_symbol_id,
      targetSymbolId: row.target_symbol_id,
      referencedName: row.referenced_name,
      referenceKind: row.reference_kind,
      resolutionStatus: row.resolution_status,
      startLine: row.start_line,
      startColumn: row.start_column,
      endLine: row.end_line,
      endColumn: row.end_column,
    }));
  }

  updateResolutions(
    updates: readonly {
      readonly id: number;
      readonly targetSymbolId: string | null;
      readonly resolutionStatus: string;
    }[],
  ): void {
    if (updates.length === 0) {
      return;
    }

    const stmt = this.db.prepare(
      'UPDATE "references" SET target_symbol_id = ?, resolution_status = ? WHERE id = ?',
    );
    for (const update of updates) {
      stmt.run(update.targetSymbolId, update.resolutionStatus, update.id);
    }
  }
}
