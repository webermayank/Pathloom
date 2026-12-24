import type { DatabaseSync } from 'node:sqlite';
import type { DiagnosticInsertInput } from './storage.types.js';

export class DiagnosticsRepository {
  constructor(private readonly db: DatabaseSync) {}

  replaceForFile(fileId: number, diagnostics: readonly DiagnosticInsertInput[]): void {
    this.db.prepare('DELETE FROM diagnostics WHERE file_id = ?').run(fileId);
    this.insertMany(diagnostics);
  }

  clearRepositoryLevelDiagnostics(): void {
    this.db.prepare('DELETE FROM diagnostics WHERE file_id IS NULL').run();
  }

  insertMany(diagnostics: readonly DiagnosticInsertInput[]): void {
    if (diagnostics.length === 0) {
      return;
    }

    const insert = this.db.prepare(
      `INSERT INTO diagnostics (
        file_id, severity, diagnostic_code, message,
        start_line, start_column, end_line, end_column, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const item of diagnostics) {
      insert.run(
        item.fileId,
        item.severity,
        item.diagnosticCode,
        item.message,
        item.startLine,
        item.startColumn,
        item.endLine,
        item.endColumn,
        item.createdAt,
      );
    }
  }

  countByRepositoryId(repositoryId: number): number {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM diagnostics d
         LEFT JOIN files f ON f.id = d.file_id
         WHERE f.repository_id = ? OR d.file_id IS NULL`,
      )
      .get(repositoryId) as { count: number } | undefined;

    return row?.count ?? 0;
  }
}
