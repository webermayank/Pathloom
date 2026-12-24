import type { DatabaseMigration } from '../storage.types.js';

export const initialSchemaMigration: DatabaseMigration = {
  version: 1,
  name: '001_initial_schema',
  up: (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS repositories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        root_path TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_indexed_at TEXT,
        schema_version INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS files (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        repository_id INTEGER NOT NULL,
        relative_path TEXT NOT NULL,
        absolute_path TEXT NOT NULL,
        extension TEXT NOT NULL,
        language TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        line_count INTEGER NOT NULL,
        content_hash TEXT NOT NULL,
        indexed_at TEXT NOT NULL,
        parse_status TEXT NOT NULL,
        last_error TEXT,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE,
        UNIQUE (repository_id, relative_path)
      );

      CREATE TABLE IF NOT EXISTS symbols (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        file_id INTEGER NOT NULL,
        stable_id TEXT NOT NULL,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        start_line INTEGER NOT NULL,
        start_column INTEGER NOT NULL,
        end_line INTEGER NOT NULL,
        end_column INTEGER NOT NULL,
        parent_symbol_id TEXT,
        is_exported INTEGER NOT NULL,
        modifiers TEXT,
        source_range TEXT NOT NULL,
        FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE,
        UNIQUE (file_id, stable_id)
      );

      CREATE TABLE IF NOT EXISTS imports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        file_id INTEGER NOT NULL,
        source_specifier TEXT NOT NULL,
        import_kind TEXT NOT NULL,
        imported_name TEXT NOT NULL,
        local_name TEXT NOT NULL,
        resolved_target_file TEXT,
        resolution_status TEXT NOT NULL,
        resolution_method TEXT NOT NULL,
        is_type_only INTEGER NOT NULL,
        start_line INTEGER NOT NULL,
        start_column INTEGER NOT NULL,
        end_line INTEGER NOT NULL,
        end_column INTEGER NOT NULL,
        FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS exports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        file_id INTEGER NOT NULL,
        exported_name TEXT NOT NULL,
        local_name TEXT,
        export_kind TEXT NOT NULL,
        source_specifier TEXT,
        resolved_target_file TEXT,
        is_type_only INTEGER NOT NULL,
        start_line INTEGER NOT NULL,
        start_column INTEGER NOT NULL,
        end_line INTEGER NOT NULL,
        end_column INTEGER NOT NULL,
        FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS "references" (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        file_id INTEGER NOT NULL,
        source_symbol_id TEXT,
        target_symbol_id TEXT,
        referenced_name TEXT NOT NULL,
        reference_kind TEXT NOT NULL,
        resolution_status TEXT NOT NULL,
        start_line INTEGER NOT NULL,
        start_column INTEGER NOT NULL,
        end_line INTEGER NOT NULL,
        end_column INTEGER NOT NULL,
        FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS diagnostics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        file_id INTEGER,
        severity TEXT NOT NULL,
        diagnostic_code TEXT NOT NULL,
        message TEXT NOT NULL,
        start_line INTEGER,
        start_column INTEGER,
        end_line INTEGER,
        end_column INTEGER,
        created_at TEXT NOT NULL,
        FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_files_repo_hash ON files(repository_id, content_hash);
      CREATE INDEX IF NOT EXISTS idx_symbols_file_id ON symbols(file_id);
      CREATE INDEX IF NOT EXISTS idx_symbols_stable_id ON symbols(stable_id);
      CREATE INDEX IF NOT EXISTS idx_imports_file_id ON imports(file_id);
      CREATE INDEX IF NOT EXISTS idx_exports_file_id ON exports(file_id);
      CREATE INDEX IF NOT EXISTS idx_references_file_id ON "references"(file_id);
      CREATE INDEX IF NOT EXISTS idx_diagnostics_file_id ON diagnostics(file_id);
    `);
  },
};
