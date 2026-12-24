export {
  DEFAULT_BUSY_TIMEOUT_MS,
  INDEX_DB_FILE_NAME,
  MIGRATIONS_DIR_NAME,
  PATHLOOM_DIR_NAME,
  openDatabaseConnection,
  resolveDatabasePaths,
} from './connection.js';
export { PathloomDatabase } from './database.js';
export { DiagnosticsRepository } from './diagnostics.repository.js';
export { ExportsRepository } from './exports.repository.js';
export { FilesRepository } from './files.repository.js';
export { ImportsRepository } from './imports.repository.js';
export { initialSchemaMigration } from './migrations/001_initial_schema.js';
export { assertFts5Supported, fts5SearchMigration } from './migrations/002_fts5_search.js';
export { vectorEmbeddingsMigration } from './migrations/003_vector_embeddings.js';
export { DEFAULT_MIGRATIONS, getCurrentSchemaVersion, runMigrations } from './migrations/runner.js';
export { ReferencesRepository } from './references.repository.js';
export { RepositoriesRepository } from './repositories.repository.js';
export { SearchDocumentsRepository } from './search-documents.repository.js';
export {
  VectorsRepository,
  type FileVectorStateRecord,
  type VectorIndexMetadataRecord,
  type VectorIndexStatus,
} from './vectors.repository.js';
export type {
  DatabaseMigration,
  DatabasePaths,
  DiagnosticInsertInput,
  ExportInsertInput,
  ExportRecord,
  FileRecord,
  ImportInsertInput,
  ImportRecord,
  OpenDatabaseOptions,
  ParseStatus,
  ReferenceInsertInput,
  ReferenceRecord,
  RepositoryRecord,
  SearchDocumentInsertInput,
  SearchDocumentKind,
  SearchDocumentRecord,
  SymbolInsertInput,
  SymbolRecord,
  UpsertFileInput,
} from './storage.types.js';
export { SymbolsRepository } from './symbols.repository.js';
