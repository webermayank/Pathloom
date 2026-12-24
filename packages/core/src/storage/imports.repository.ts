import type { DatabaseSync } from 'node:sqlite';
import type { ImportInsertInput, ImportRecord } from './storage.types.js';

interface ImportRow {
  id: number;
  file_id: number;
  source_specifier: string;
  import_kind: string;
  imported_name: string;
  local_name: string;
  resolved_target_file: string | null;
  resolution_status: string;
  resolution_method: string;
  is_type_only: number;
  start_line: number;
  start_column: number;
  end_line: number;
  end_column: number;
}

export class ImportsRepository {
  constructor(private readonly db: DatabaseSync) {}

  replaceForFile(fileId: number, imports: readonly ImportInsertInput[]): void {
    this.db.prepare('DELETE FROM imports WHERE file_id = ?').run(fileId);
    if (imports.length === 0) {
      return;
    }

    const insert = this.db.prepare(
      `INSERT INTO imports (
        file_id, source_specifier, import_kind, imported_name, local_name,
        resolved_target_file, resolution_status, resolution_method, is_type_only,
        start_line, start_column, end_line, end_column
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const item of imports) {
      insert.run(
        fileId,
        item.sourceSpecifier,
        item.importKind,
        item.importedName,
        item.localName,
        item.resolvedTargetFile,
        item.resolutionStatus,
        item.resolutionMethod,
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
         FROM imports i
         INNER JOIN files f ON f.id = i.file_id
         WHERE f.repository_id = ?`,
      )
      .get(repositoryId) as { count: number } | undefined;

    return row?.count ?? 0;
  }

  findByRepositoryId(repositoryId: number): ImportRecord[] {
    const rows = this.db
      .prepare(
        `SELECT i.*
         FROM imports i
         INNER JOIN files f ON f.id = i.file_id
         WHERE f.repository_id = ?
         ORDER BY i.file_id ASC, i.start_line ASC, i.start_column ASC`,
      )
      .all(repositoryId) as unknown as ImportRow[];

    return rows.map((row) => ({
      id: row.id,
      fileId: row.file_id,
      sourceSpecifier: row.source_specifier,
      importKind: row.import_kind,
      importedName: row.imported_name,
      localName: row.local_name,
      resolvedTargetFile: row.resolved_target_file,
      resolutionStatus: row.resolution_status,
      resolutionMethod: row.resolution_method,
      isTypeOnly: row.is_type_only === 1,
      startLine: row.start_line,
      startColumn: row.start_column,
      endLine: row.end_line,
      endColumn: row.end_column,
    }));
  }
}
