import { DEFAULT_MAX_FILE_SIZE_BYTES, indexRepository, type IndexResult } from '@pathloom/core';
import { PathloomError } from '@pathloom/shared';
import type { Command } from 'commander';
import type { CommandRegistrar } from './index.js';
import { resolveCliTargetPath } from './path-utils.js';

interface IndexCommandOptions {
  readonly maxFileSize?: string;
  readonly force?: boolean;
  readonly json?: boolean;
}

const BYTES_PER_MEGABYTE = 1024 * 1024;
const PROGRESS_INTERVAL_MS = 250;

export const registerIndexCommand: CommandRegistrar = (program: Command): void => {
  program
    .command('index')
    .description('Scan, parse, and incrementally index a repository into local SQLite storage')
    .argument('<path>', 'Path to the target repository')
    .option(
      '--max-file-size <mb>',
      'Maximum file size in MB',
      String(DEFAULT_MAX_FILE_SIZE_BYTES / BYTES_PER_MEGABYTE),
    )
    .option('--force', 'Force re-parsing of all supported files even if unchanged', false)
    .option('--json', 'Output indexing results as machine-readable JSON', false)
    .action(async (targetPath: string, options: IndexCommandOptions) => {
      const resolvedTargetPath = resolveCliTargetPath(targetPath);
      const maxFileSizeBytes = parseMaxFileSizeBytes(options.maxFileSize);
      const isJson = Boolean(options.json);
      const force = Boolean(options.force);

      let lastProgressTime = 0;
      const showProgress = !isJson && Boolean(process.stdout.isTTY);

      const indexOptions = showProgress
        ? {
            force,
            scanOptions: { maxFileSizeBytes },
            onProgress: (progress: {
              readonly indexedFiles: number;
              readonly totalToParse: number;
            }) => {
              const now = Date.now();
              if (now - lastProgressTime >= PROGRESS_INTERVAL_MS) {
                lastProgressTime = now;
                process.stdout.write(
                  `\rIndexing... ${progress.indexedFiles}/${progress.totalToParse} files`,
                );
              }
            },
          }
        : {
            force,
            scanOptions: { maxFileSizeBytes },
          };

      const result = await indexRepository(resolvedTargetPath, indexOptions);

      if (showProgress && lastProgressTime > 0) {
        process.stdout.write('\r\x1b[K');
      }

      if (isJson) {
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        return;
      }

      process.stdout.write(formatIndexSummary(result));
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

function formatIndexSummary(result: IndexResult): string {
  const { summary } = result;
  const lines = [
    `Repository root: ${summary.repositoryRoot}`,
    `Database location: ${summary.databasePath}`,
    `Index mode: ${summary.isInitialIndex ? 'Initial' : 'Incremental'} (schema v${summary.schemaVersion})`,
    `Total discovered files: ${summary.totalDiscoveredFiles}`,
    `Supported source files: ${summary.supportedSourceFiles}`,
    `New files: ${summary.newFiles}`,
    `Modified files: ${summary.modifiedFiles}`,
    `Unchanged files: ${summary.unchangedFiles}`,
    `Deleted files: ${summary.deletedFiles}`,
    `Files successfully parsed: ${summary.filesParsed}`,
    `Files with parsing errors: ${summary.filesWithErrors}`,
    `Symbols persisted: ${summary.symbolsPersisted}`,
    `Imports persisted: ${summary.importsPersisted}`,
    `Exports persisted: ${summary.exportsPersisted}`,
    `References persisted: ${summary.referencesPersisted}`,
    `Diagnostics persisted: ${summary.diagnosticsPersisted}`,
    `Search documents persisted: ${summary.searchDocumentsPersisted}`,
    `Duration: ${summary.durationMs.toFixed(2)} ms`,
  ];

  return `${lines.join('\n')}\n`;
}
