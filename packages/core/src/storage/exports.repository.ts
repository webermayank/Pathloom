import type { DatabaseSync } from 'node:sqlite';
import type { ExportInsertInput, ExportRecord } from './storage.types.js';

interface ExportRow {
  id: number;
  file_id: number;
  exported_name: string;
  local_name: string | null;
  export_kind: string;
  source_specifier: string | null;
  resolved_target_file: string | null;
  is_type_only: number;
  start_line: number;
  start_column: number;
  end_line: number;
  end_column: number;
}

export class ExportsRepository {
  constructor(private readonly db: DatabaseSync) {}

  replaceForFile(fileId: number, exportsList: readonly ExportInsertInput[]): void {
    this.db.prepare('DELETE FROM exports WHERE file_id = ?').run(fileId);
    if (exportsList.length === 0) {
      return;
    }

    const insert = this.db.prepare(
      `INSERT INTO exports (
        file_id, exported_name, local_name, export_kind, source_specifier,
        resolved_target_file, is_type_only, start_line, start_column, end_line, end_column
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const item of exportsList) {
      insert.run(
        fileId,
        item.exportedName,
        item.localName,
        item.exportKind,
        item.sourceSpecifier,
        item.resolvedTargetFile,
        item.isTypeOnly ? 1 : 0,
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
         FROM exports e
         INNER JOIN files f ON f.id = e.file_id
         WHERE f.repository_id = ?`,
      )
      .get(repositoryId) as { count: number } | undefined;

    return row?.count ?? 0;
  }

  findByRepositoryId(repositoryId: number): ExportRecord[] {
    const rows = this.db
      .prepare(
        `SELECT e.*
         FROM exports e
         INNER JOIN files f ON f.id = e.file_id
         WHERE f.repository_id = ?
         ORDER BY e.file_id ASC, e.start_line ASC, e.start_column ASC`,
      )
      .all(repositoryId) as unknown as ExportRow[];

    return rows.map((row) => ({
      id: row.id,
      fileId: row.file_id,
      exportedName: row.exported_name,
      localName: row.local_name,
      exportKind: row.export_kind,
      sourceSpecifier: row.source_specifier,
      resolvedTargetFile: row.resolved_target_file,
      isTypeOnly: row.is_type_only === 1,
      startLine: row.start_line,
      startColumn: row.start_column,
      endLine: row.end_line,
      endColumn: row.end_column,
    }));
  }
}
