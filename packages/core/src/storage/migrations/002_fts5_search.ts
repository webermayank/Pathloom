import type { DatabaseSync } from 'node:sqlite';
import { PathloomError } from '@pathloom/shared';
import type { DatabaseMigration } from '../storage.types.js';

export function assertFts5Supported(db: DatabaseSync): void {
  try {
    const row = db.prepare("SELECT sqlite_compileoption_used('ENABLE_FTS5') AS enabled").get() as
      { enabled: number } | undefined;

    if (!row || row.enabled !== 1) {
      throw new PathloomError(
        'SQLite FTS5 is not enabled in the current Node.js SQLite runtime. Full-text search requires FTS5 support.',
        'FTS5_UNSUPPORTED',
      );
    }
  } catch (error: unknown) {
    if (error instanceof PathloomError) {
      throw error;
    }
    throw new PathloomError(
      `Failed to verify SQLite FTS5 support: ${error instanceof Error ? error.message : String(error)}`,
      'FTS5_UNSUPPORTED',
      { cause: error },
    );
  }
}

export const fts5SearchMigration: DatabaseMigration = {
  version: 2,
  name: '002_fts5_search',
  up: (db) => {
    assertFts5Supported(db);

    db.exec(`
      CREATE TABLE IF NOT EXISTS search_documents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        stable_doc_id TEXT NOT NULL UNIQUE,
        repository_id INTEGER NOT NULL,
        file_id INTEGER NOT NULL,
        symbol_id TEXT,
        doc_kind TEXT NOT NULL,
        file_path TEXT NOT NULL,
        file_name TEXT NOT NULL,
        symbol_name TEXT NOT NULL,
        symbol_type TEXT NOT NULL,
        parent_symbol_name TEXT,
        content TEXT NOT NULL,
        start_line INTEGER NOT NULL,
        end_line INTEGER NOT NULL,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE,
        FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_search_docs_repo_file
        ON search_documents(repository_id, file_id);
      CREATE INDEX IF NOT EXISTS idx_search_docs_symbol_type
        ON search_documents(symbol_type);
      CREATE INDEX IF NOT EXISTS idx_search_docs_file_name
        ON search_documents(file_name);
      CREATE INDEX IF NOT EXISTS idx_search_docs_file_path
        ON search_documents(file_path);

      CREATE VIRTUAL TABLE IF NOT EXISTS search_documents_fts USING fts5(
        file_path,
        file_name,
        symbol_name,
        symbol_type,
        content,
        content='search_documents',
        content_rowid='id',
        tokenize='unicode61 tokenchars ''_'''
      );

      CREATE TRIGGER IF NOT EXISTS trg_search_documents_ai
      AFTER INSERT ON search_documents BEGIN
        INSERT INTO search_documents_fts(
          rowid, file_path, file_name, symbol_name, symbol_type, content
        ) VALUES (
          new.id, new.file_path, new.file_name, new.symbol_name, new.symbol_type, new.content
        );
      END;

      CREATE TRIGGER IF NOT EXISTS trg_search_documents_ad
      AFTER DELETE ON search_documents BEGIN
        INSERT INTO search_documents_fts(
          search_documents_fts, rowid, file_path, file_name, symbol_name, symbol_type, content
        ) VALUES (
          'delete', old.id, old.file_path, old.file_name, old.symbol_name, old.symbol_type, old.content
        );
      END;

      CREATE TRIGGER IF NOT EXISTS trg_search_documents_au
      AFTER UPDATE ON search_documents BEGIN
        INSERT INTO search_documents_fts(
          search_documents_fts, rowid, file_path, file_name, symbol_name, symbol_type, content
        ) VALUES (
          'delete', old.id, old.file_path, old.file_name, old.symbol_name, old.symbol_type, old.content
        );
        INSERT INTO search_documents_fts(
          rowid, file_path, file_name, symbol_name, symbol_type, content
        ) VALUES (
          new.id, new.file_path, new.file_name, new.symbol_name, new.symbol_type, new.content
        );
      END;
    `);
  },
};
