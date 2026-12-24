import type { DatabaseSync } from 'node:sqlite';
import { PathloomError } from '@pathloom/shared';
import { mapSqliteError } from '../connection.js';
import type { DatabaseMigration } from '../storage.types.js';
import { initialSchemaMigration } from './001_initial_schema.js';
import { fts5SearchMigration } from './002_fts5_search.js';
import { vectorEmbeddingsMigration } from './003_vector_embeddings.js';

export const DEFAULT_MIGRATIONS: readonly DatabaseMigration[] = [
  initialSchemaMigration,
  fts5SearchMigration,
  vectorEmbeddingsMigration,
];

export function runMigrations(
  db: DatabaseSync,
  migrations: readonly DatabaseMigration[] = DEFAULT_MIGRATIONS,
): number {
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    `);

    const appliedRows = db
      .prepare('SELECT version FROM schema_migrations ORDER BY version ASC')
      .all() as Array<{ version: number }>;
    const appliedVersions = new Set(appliedRows.map((row) => row.version));

    const sorted = [...migrations].sort((a, b) => a.version - b.version);
    const insertMigration = db.prepare(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
    );

    let latestVersion = appliedRows.at(-1)?.version ?? 0;

    for (const migration of sorted) {
      if (appliedVersions.has(migration.version)) {
        continue;
      }

      db.exec('BEGIN IMMEDIATE;');
      try {
        migration.up(db);
        insertMigration.run(migration.version, migration.name, new Date().toISOString());
        db.exec('COMMIT;');
        latestVersion = migration.version;
      } catch (error: unknown) {
        try {
          db.exec('ROLLBACK;');
        } catch {
          // Ignore rollback failure if transaction was already aborted by SQLite
        }
        throw new PathloomError(
          `Migration ${migration.version} (${migration.name}) failed: ${error instanceof Error ? error.message : String(error)}`,
          'MIGRATION_FAILED',
          { cause: error },
        );
      }
    }

    return latestVersion;
  } catch (error: unknown) {
    throw mapSqliteError(error, 'Database migration failed');
  }
}

export function getCurrentSchemaVersion(db: DatabaseSync): number {
  const row = db.prepare('SELECT MAX(version) AS version FROM schema_migrations').get() as
    { version: number | null } | undefined;
  return row?.version ?? 0;
}
