import { PathloomError } from '@pathloom/shared';
import {
  DEFAULT_MAX_FILE_SIZE_BYTES,
  DEFAULT_SCAN_CONCURRENCY,
  DEFAULT_SUPPORTED_EXTENSIONS,
} from './constants.js';
import { discoverRepositoryFiles } from './file-discovery.js';
import { extractFileMetadata } from './file-metadata.js';
import type { ScannedFileMetadata, ScanOptions, ScanResult, ScanWarning } from './types.js';

export async function scanRepository(
  targetPath: string,
  options: ScanOptions = {},
): Promise<ScanResult> {
  const startTime = performance.now();

  const maxFileSizeBytes = options.maxFileSizeBytes ?? DEFAULT_MAX_FILE_SIZE_BYTES;
  if (!Number.isFinite(maxFileSizeBytes) || maxFileSizeBytes <= 0) {
    throw new PathloomError(
      `Invalid maxFileSizeBytes: ${maxFileSizeBytes}. Expected a positive number.`,
      'INVALID_SCAN_OPTIONS',
    );
  }

  const concurrency = options.concurrency ?? DEFAULT_SCAN_CONCURRENCY;
  if (!Number.isInteger(concurrency) || concurrency <= 0) {
    throw new PathloomError(
      `Invalid concurrency: ${concurrency}. Expected a positive integer.`,
      'INVALID_SCAN_OPTIONS',
    );
  }

  const supportedExtensions = new Set(
    (options.supportedExtensions ?? DEFAULT_SUPPORTED_EXTENSIONS).map((ext) =>
      ext.startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`,
    ),
  );

  const discovery = await discoverRepositoryFiles(targetPath, {
    supportedExtensions,
    followSymlinks: options.followSymlinks ?? false,
    respectGitignore: options.respectGitignore ?? true,
    additionalIgnorePatterns: options.additionalIgnorePatterns ?? [],
  });

  const warnings: ScanWarning[] = [...discovery.warnings];
  const files: ScannedFileMetadata[] = [];
  let totalSizeBytes = 0;

  let nextIndex = 0;
  const workerCount = Math.min(concurrency, Math.max(1, discovery.files.length));

  const runWorker = async (): Promise<void> => {
    while (nextIndex < discovery.files.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;

      const candidate = discovery.files[currentIndex];
      if (!candidate) {
        continue;
      }

      const result = await extractFileMetadata(
        candidate.absolutePath,
        candidate.relativePath,
        candidate.extension,
        { maxFileSizeBytes },
      );

      if (result.ok) {
        files.push(result.metadata);
        totalSizeBytes += result.metadata.sizeBytes;
      } else {
        warnings.push(result.warning);
      }

      if (options.onProgress) {
        options.onProgress({
          discoveredFiles: files.length,
          ignoredCount: discovery.ignoredCount,
          warningsCount: warnings.length,
          currentPath: candidate.relativePath,
        });
      }
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

  files.sort((a, b) =>
    a.relativePath < b.relativePath ? -1 : a.relativePath > b.relativePath ? 1 : 0,
  );

  const durationMs = Math.round((performance.now() - startTime) * 100) / 100;

  return {
    summary: {
      repositoryRoot: discovery.repositoryRoot,
      filesDiscovered: files.length,
      totalSizeBytes,
      ignoredCount: discovery.ignoredCount,
      warningsCount: warnings.length,
      durationMs,
    },
    files,
    warnings,
  };
}
