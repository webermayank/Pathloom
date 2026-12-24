import type { ScannedFileMetadata } from '../scanner/types.js';
import type { FileRecord } from '../storage/storage.types.js';

export interface ModifiedFileEntry {
  readonly file: ScannedFileMetadata;
  readonly existingRecord: FileRecord;
}

export interface ChangeDetectionResult {
  readonly newFiles: readonly ScannedFileMetadata[];
  readonly modifiedFiles: readonly ModifiedFileEntry[];
  readonly unchangedFiles: readonly FileRecord[];
  readonly deletedFiles: readonly FileRecord[];
}

export function detectIncrementalChanges(
  discoveredFiles: readonly ScannedFileMetadata[],
  storedFiles: readonly FileRecord[],
  force = false,
): ChangeDetectionResult {
  const storedByPath = new Map<string, FileRecord>();
  for (const stored of storedFiles) {
    storedByPath.set(stored.relativePath, stored);
  }

  const discoveredPaths = new Set<string>();
  const newFiles: ScannedFileMetadata[] = [];
  const modifiedFiles: ModifiedFileEntry[] = [];
  const unchangedFiles: FileRecord[] = [];

  for (const file of discoveredFiles) {
    discoveredPaths.add(file.relativePath);
    const existing = storedByPath.get(file.relativePath);

    if (!existing) {
      newFiles.push(file);
      continue;
    }

    if (force || existing.contentHash !== file.sha256) {
      modifiedFiles.push({ file, existingRecord: existing });
      continue;
    }

    unchangedFiles.push(existing);
  }

  const deletedFiles: FileRecord[] = [];
  for (const stored of storedFiles) {
    if (!discoveredPaths.has(stored.relativePath)) {
      deletedFiles.push(stored);
    }
  }

  return {
    newFiles,
    modifiedFiles,
    unchangedFiles,
    deletedFiles,
  };
}
