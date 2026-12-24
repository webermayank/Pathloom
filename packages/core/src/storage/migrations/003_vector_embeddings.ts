import type { DatabaseMigration } from '../storage.types.js';

export const vectorEmbeddingsMigration: DatabaseMigration = {
  version: 3,
  name: '003_vector_embeddings',
  up: (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS vector_index_metadata (
        repository_id INTEGER PRIMARY KEY,
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        dimensions INTEGER NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS file_vector_states (
        file_id INTEGER PRIMARY KEY,
        repository_id INTEGER NOT NULL,
        content_hash TEXT NOT NULL,
        model TEXT NOT NULL,
        status TEXT NOT NULL,
        chunk_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_file_vector_states_repo_status
        ON file_vector_states(repository_id, status);
    `);
  },
};
