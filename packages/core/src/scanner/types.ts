export type ScanWarningCode =
  | 'PERMISSION_DENIED'
  | 'FILE_DELETED'
  | 'BROKEN_SYMLINK'
  | 'SYMLINK_SKIPPED'
  | 'UNREADABLE_FILE'
  | 'BINARY_FILE'
  | 'FILE_TOO_LARGE'
  | 'PATH_OUTSIDE_ROOT'
  | 'GITIGNORE_READ_ERROR';

export interface ScanWarning {
  readonly code: ScanWarningCode;
  readonly path: string;
  readonly message: string;
}

export interface ScannedFileMetadata {
  readonly relativePath: string;
  readonly absolutePath: string;
  readonly extension: string;
  readonly sizeBytes: number;
  readonly modifiedAt: string;
  readonly sha256: string;
  readonly lineCount: number;
  readonly isEmpty: boolean;
}

export interface ScanProgress {
  readonly discoveredFiles: number;
  readonly ignoredCount: number;
  readonly warningsCount: number;
  readonly currentPath: string;
}

export interface ScanOptions {
  readonly supportedExtensions?: readonly string[];
  readonly maxFileSizeBytes?: number;
  readonly concurrency?: number;
  readonly followSymlinks?: boolean;
  readonly respectGitignore?: boolean;
  readonly additionalIgnorePatterns?: readonly string[];
  readonly onProgress?: (progress: ScanProgress) => void;
}

export interface ScanSummary {
  readonly repositoryRoot: string;
  readonly filesDiscovered: number;
  readonly totalSizeBytes: number;
  readonly ignoredCount: number;
  readonly warningsCount: number;
  readonly durationMs: number;
}

export interface ScanResult {
  readonly summary: ScanSummary;
  readonly files: readonly ScannedFileMetadata[];
  readonly warnings: readonly ScanWarning[];
}
