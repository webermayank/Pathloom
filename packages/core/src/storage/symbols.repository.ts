import type { DatabaseSync } from 'node:sqlite';
import type { SymbolInsertInput, SymbolRecord } from './storage.types.js';

interface SymbolRow {
  id: number;
  file_id: number;
  stable_id: string;
  name: string;
  kind: string;
  start_line: number;
  start_column: number;
  end_line: number;
  end_column: number;
  parent_symbol_id: string | null;
  is_exported: number;
  modifiers: string | null;
  source_range: string;
}

export class SymbolsRepository {
  constructor(private readonly db: DatabaseSync) {}

  replaceForFile(fileId: number, symbols: readonly SymbolInsertInput[]): void {
    this.db.prepare('DELETE FROM symbols WHERE file_id = ?').run(fileId);
    if (symbols.length === 0) {
      return;
    }

    const insert = this.db.prepare(
      `INSERT INTO symbols (
        file_id, stable_id, name, kind, start_line, start_column,
        end_line, end_column, parent_symbol_id, is_exported, modifiers, source_range
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const symbol of symbols) {
      insert.run(
        fileId,
        symbol.stableId,
        symbol.name,
        symbol.kind,
        symbol.startLine,
        symbol.startColumn,
        symbol.endLine,
        symbol.endColumn,
        symbol.parentSymbolId,
        symbol.isExported ? 1 : 0,
        symbol.modifiers,
        symbol.sourceRange,
      );
    }
  }

  countByRepositoryId(repositoryId: number): number {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM symbols s
         INNER JOIN files f ON f.id = s.file_id
         WHERE f.repository_id = ?`,
      )
      .get(repositoryId) as { count: number } | undefined;

    return row?.count ?? 0;
  }

  findByRepositoryId(repositoryId: number): SymbolRecord[] {
    const rows = this.db
      .prepare(
        `SELECT s.*
         FROM symbols s
         INNER JOIN files f ON f.id = s.file_id
         WHERE f.repository_id = ?
         ORDER BY s.file_id ASC, s.start_line ASC, s.start_column ASC`,
      )
      .all(repositoryId) as unknown as SymbolRow[];

    return rows.map((row) => ({
      id: row.id,
      fileId: row.file_id,
      stableId: row.stable_id,
      name: row.name,
      kind: row.kind,
      startLine: row.start_line,
      startColumn: row.start_column,
      endLine: row.end_line,
      endColumn: row.end_column,
      parentSymbolId: row.parent_symbol_id,
      isExported: row.is_exported === 1,
      modifiers: row.modifiers,
      sourceRange: row.source_range,
    }));
  }
}
