import type { DatabaseSync } from 'node:sqlite';

export type ParseStatus = 'parsed' | 'syntax_error' | 'read_error';

export interface RepositoryRecord {
  readonly id: number;
  readonly rootPath: string;
  readonly name: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly lastIndexedAt: string | null;
  readonly schemaVersion: number;
}

export interface FileRecord {
  readonly id: number;
  readonly repositoryId: number;
  readonly relativePath: string;
  readonly absolutePath: string;
  readonly extension: string;
  readonly language: string;
  readonly sizeBytes: number;
  readonly lineCount: number;
  readonly contentHash: string;
  readonly indexedAt: string;
  readonly parseStatus: ParseStatus;
  readonly lastError: string | null;
}

export interface UpsertFileInput {
  readonly repositoryId: number;
  readonly relativePath: string;
  readonly absolutePath: string;
  readonly extension: string;
  readonly language: string;
  readonly sizeBytes: number;
  readonly lineCount: number;
  readonly contentHash: string;
  readonly indexedAt: string;
  readonly parseStatus: ParseStatus;
  readonly lastError: string | null;
}

export interface SymbolInsertInput {
  readonly fileId: number;
  readonly stableId: string;
  readonly name: string;
  readonly kind: string;
  readonly startLine: number;
  readonly startColumn: number;
  readonly endLine: number;
  readonly endColumn: number;
  readonly parentSymbolId: string | null;
  readonly isExported: boolean;
  readonly modifiers: string | null;
  readonly sourceRange: string;
}

export interface ImportInsertInput {
  readonly fileId: number;
  readonly sourceSpecifier: string;
  readonly importKind: string;
  readonly importedName: string;
  readonly localName: string;
  readonly resolvedTargetFile: string | null;
  readonly resolutionStatus: string;
  readonly resolutionMethod: string;
  readonly isTypeOnly: boolean;
  readonly startLine: number;
  readonly startColumn: number;
  readonly endLine: number;
  readonly endColumn: number;
}

export interface ExportInsertInput {
  readonly fileId: number;
  readonly exportedName: string;
  readonly localName: string | null;
  readonly exportKind: string;
  readonly sourceSpecifier: string | null;
  readonly resolvedTargetFile: string | null;
  readonly isTypeOnly: boolean;
  readonly startLine: number;
  readonly startColumn: number;
  readonly endLine: number;
  readonly endColumn: number;
}

export interface ReferenceInsertInput {
  readonly fileId: number;
  readonly sourceSymbolId: string | null;
  readonly targetSymbolId: string | null;
  readonly referencedName: string;
  readonly referenceKind: string;
  readonly resolutionStatus: string;
  readonly startLine: number;
  readonly startColumn: number;
  readonly endLine: number;
  readonly endColumn: number;
}

export interface DiagnosticInsertInput {
  readonly fileId: number | null;
  readonly severity: string;
  readonly diagnosticCode: string;
  readonly message: string;
  readonly startLine: number | null;
  readonly startColumn: number | null;
  readonly endLine: number | null;
  readonly endColumn: number | null;
  readonly createdAt: string;
}

export interface SymbolRecord extends SymbolInsertInput {
  readonly id: number;
}

export interface ImportRecord extends ImportInsertInput {
  readonly id: number;
}

export interface ExportRecord extends ExportInsertInput {
  readonly id: number;
}

export interface ReferenceRecord extends ReferenceInsertInput {
  readonly id: number;
}

export type SearchDocumentKind = 'file' | 'symbol';

export interface SearchDocumentInsertInput {
  readonly stableDocId: string;
  readonly repositoryId: number;
  readonly fileId: number;
  readonly symbolId: string | null;
  readonly docKind: SearchDocumentKind;
  readonly filePath: string;
  readonly fileName: string;
  readonly symbolName: string;
  readonly symbolType: string;
  readonly parentSymbolName: string | null;
  readonly content: string;
  readonly startLine: number;
  readonly endLine: number;
}

export interface SearchDocumentRecord extends SearchDocumentInsertInput {
  readonly id: number;
}

export interface DatabaseMigration {
  readonly version: number;
  readonly name: string;
  readonly up: (db: DatabaseSync) => void;
}

export interface DatabasePaths {
  readonly pathloomDir: string;
  readonly dbPath: string;
  readonly migrationsDir: string;
}

export interface OpenDatabaseOptions {
  readonly repositoryRoot: string;
  readonly busyTimeoutMs?: number;
}
