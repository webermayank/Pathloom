import { existsSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { PathloomError } from '@pathloom/shared';
import { mapSqliteError, openDatabaseConnection, resolveDatabasePaths } from './connection.js';
import { DiagnosticsRepository } from './diagnostics.repository.js';
import { ExportsRepository } from './exports.repository.js';
import { FilesRepository } from './files.repository.js';
import { ImportsRepository } from './imports.repository.js';
import { runMigrations } from './migrations/runner.js';
import { ReferencesRepository } from './references.repository.js';
import { RepositoriesRepository } from './repositories.repository.js';
import { SearchDocumentsRepository } from './search-documents.repository.js';
import type { DatabaseMigration, DatabasePaths, OpenDatabaseOptions } from './storage.types.js';
import { SymbolsRepository } from './symbols.repository.js';
import { VectorsRepository } from './vectors.repository.js';

export class PathloomDatabase {
  readonly db: DatabaseSync;
  readonly paths: DatabasePaths;
  readonly schemaVersion: number;
  readonly repositories: RepositoriesRepository;
  readonly files: FilesRepository;
  readonly symbols: SymbolsRepository;
  readonly imports: ImportsRepository;
  readonly exports: ExportsRepository;
  readonly references: ReferencesRepository;
  readonly diagnostics: DiagnosticsRepository;
  readonly searchDocuments: SearchDocumentsRepository;
  readonly vectors: VectorsRepository;

  private closed = false;

  private constructor(db: DatabaseSync, paths: DatabasePaths, schemaVersion: number) {
    this.db = db;
    this.paths = paths;
    this.schemaVersion = schemaVersion;
    this.repositories = new RepositoriesRepository(db);
    this.files = new FilesRepository(db);
    this.symbols = new SymbolsRepository(db);
    this.imports = new ImportsRepository(db);
    this.exports = new ExportsRepository(db);
    this.references = new ReferencesRepository(db);
    this.diagnostics = new DiagnosticsRepository(db);
    this.searchDocuments = new SearchDocumentsRepository(db);
    this.vectors = new VectorsRepository(db);
  }

  static open(
    options: OpenDatabaseOptions,
    migrations?: readonly DatabaseMigration[],
  ): PathloomDatabase {
    const { db, paths } = openDatabaseConnection(options);
    try {
      const schemaVersion = runMigrations(db, migrations);
      return new PathloomDatabase(db, paths, schemaVersion);
    } catch (error: unknown) {
      db.close();
      throw error;
    }
  }

  static openExisting(options: OpenDatabaseOptions): PathloomDatabase {
    const paths = resolveDatabasePaths(options.repositoryRoot);
    if (!existsSync(paths.dbPath)) {
      throw new PathloomError(
        `No Pathloom index database found at ${paths.dbPath}. Run "pathloom index ." first.`,
        'DATABASE_NOT_FOUND',
      );
    }
    return PathloomDatabase.open(options);
  }

  runInTransaction<T>(fn: () => T): T {
    try {
      this.db.exec('BEGIN IMMEDIATE;');
      const result = fn();
      this.db.exec('COMMIT;');
      return result;
    } catch (error: unknown) {
      try {
        this.db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback failure if transaction was already aborted by SQLite
      }
      throw mapSqliteError(error, 'Database transaction failed');
    }
  }

  close(): void {
    if (!this.closed) {
      this.closed = true;
      this.db.close();
    }
  }
}
