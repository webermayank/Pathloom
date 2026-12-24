import { DEFAULT_MAX_FILE_SIZE_BYTES, scanRepository, type ScanResult } from '@pathloom/core';
import { PathloomError } from '@pathloom/shared';
import type { Command } from 'commander';
import type { CommandRegistrar } from './index.js';
import { resolveCliTargetPath } from './path-utils.js';

interface ScanCommandOptions {
  readonly maxFileSize?: string;
  readonly json?: boolean;
}

const BYTES_PER_MEGABYTE = 1024 * 1024;
const PROGRESS_INTERVAL_MS = 250;

export const registerScanCommand: CommandRegistrar = (program: Command): void => {
  program
    .command('scan')
    .description('Scan a repository to discover source files and collect metadata')
    .argument('<path>', 'Path to the target repository')
    .option(
      '--max-file-size <mb>',
      'Maximum file size in MB',
      String(DEFAULT_MAX_FILE_SIZE_BYTES / BYTES_PER_MEGABYTE),
    )
    .option('--json', 'Output scan results as machine-readable JSON', false)
    .action(async (targetPath: string, options: ScanCommandOptions) => {
      const resolvedTargetPath = resolveCliTargetPath(targetPath);
      const maxFileSizeBytes = parseMaxFileSizeBytes(options.maxFileSize);
      const isJson = Boolean(options.json);

      let lastProgressTime = 0;
      const showProgress = !isJson && Boolean(process.stdout.isTTY);

      const scanOptions = showProgress
        ? {
            maxFileSizeBytes,
            onProgress: (progress: {
              readonly discoveredFiles: number;
              readonly warningsCount: number;
            }) => {
              const now = Date.now();
              if (now - lastProgressTime >= PROGRESS_INTERVAL_MS) {
                lastProgressTime = now;
                process.stdout.write(
                  `\rScanning... ${progress.discoveredFiles} files discovered (${progress.warningsCount} warnings)`,
                );
              }
            },
          }
        : { maxFileSizeBytes };

      const result = await scanRepository(resolvedTargetPath, scanOptions);

      if (showProgress && lastProgressTime > 0) {
        process.stdout.write('\r\x1b[K');
      }

      if (isJson) {
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        return;
      }

      process.stdout.write(formatScanSummary(result));
    });
};

function parseMaxFileSizeBytes(rawValue: string | undefined): number {
  if (rawValue === undefined) {
    return DEFAULT_MAX_FILE_SIZE_BYTES;
  }

  const parsedMb = Number(rawValue);
  if (!Number.isFinite(parsedMb) || parsedMb <= 0) {
    throw new PathloomError(
      `Invalid --max-file-size value "${rawValue}". Expected a positive number in MB.`,
      'INVALID_CLI_OPTION',
    );
  }

  return Math.floor(parsedMb * BYTES_PER_MEGABYTE);
}

function formatScanSummary(result: ScanResult): string {
  const { summary, warnings } = result;
  const lines = [
    `Repository root: ${summary.repositoryRoot}`,
    `Files discovered: ${summary.filesDiscovered}`,
    `Total size scanned: ${formatBytes(summary.totalSizeBytes)}`,
    `Ignored entries: ${summary.ignoredCount}`,
    `Warnings: ${summary.warningsCount}`,
    `Scan duration: ${summary.durationMs.toFixed(2)} ms`,
  ];

  if (warnings.length > 0) {
    lines.push('', 'Warning details:');
    const previewLimit = 10;
    for (const warning of warnings.slice(0, previewLimit)) {
      lines.push(`  [${warning.code}] ${warning.path}: ${warning.message}`);
    }
    if (warnings.length > previewLimit) {
      lines.push(`  ... and ${warnings.length - previewLimit} more warnings`);
    }
  }

  return `${lines.join('\n')}\n`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(2)} ${units[unitIndex] ?? 'KB'}`;
}
