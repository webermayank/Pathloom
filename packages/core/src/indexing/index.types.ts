import type { ScanOptions } from '../scanner/types.js';

export interface IndexProgress {
  readonly indexedFiles: number;
  readonly totalToParse: number;
  readonly currentFile: string;
}

export interface IndexOptions {
  readonly force?: boolean;
  readonly scanOptions?: ScanOptions;
  readonly busyTimeoutMs?: number;
  readonly onProgress?: (progress: IndexProgress) => void;
}

export interface IndexSummary {
  readonly repositoryRoot: string;
  readonly databasePath: string;
  readonly isInitialIndex: boolean;
  readonly schemaVersion: number;
  readonly totalDiscoveredFiles: number;
  readonly supportedSourceFiles: number;
  readonly newFiles: number;
  readonly modifiedFiles: number;
  readonly unchangedFiles: number;
  readonly deletedFiles: number;
  readonly filesParsed: number;
  readonly filesWithErrors: number;
  readonly symbolsPersisted: number;
  readonly importsPersisted: number;
  readonly exportsPersisted: number;
  readonly referencesPersisted: number;
  readonly diagnosticsPersisted: number;
  readonly searchDocumentsPersisted: number;
  readonly durationMs: number;
}

export interface IndexResult {
  readonly summary: IndexSummary;
}
