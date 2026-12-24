import {
  DEFAULT_MAX_FILE_SIZE_BYTES,
  parseRepository,
  type ParseRepositoryResult,
} from '@pathloom/core';
import { PathloomError } from '@pathloom/shared';
import type { Command } from 'commander';
import type { CommandRegistrar } from './index.js';
import { resolveCliTargetPath } from './path-utils.js';

interface ParseCommandOptions {
  readonly maxFileSize?: string;
  readonly json?: boolean;
}

const BYTES_PER_MEGABYTE = 1024 * 1024;
const PROGRESS_INTERVAL_MS = 250;

export const registerParseCommand: CommandRegistrar = (program: Command): void => {
  program
    .command('parse')
    .description('Parse discovered TypeScript and JavaScript files and extract code structures')
    .argument('<path>', 'Path to the target repository')
    .option(
      '--max-file-size <mb>',
      'Maximum file size in MB',
      String(DEFAULT_MAX_FILE_SIZE_BYTES / BYTES_PER_MEGABYTE),
    )
    .option('--json', 'Output parse results as machine-readable JSON', false)
    .action(async (targetPath: string, options: ParseCommandOptions) => {
      const resolvedTargetPath = resolveCliTargetPath(targetPath);
      const maxFileSizeBytes = parseMaxFileSizeBytes(options.maxFileSize);
      const isJson = Boolean(options.json);

      let lastProgressTime = 0;
      const showProgress = !isJson && Boolean(process.stdout.isTTY);

      const parseOptions = showProgress
        ? {
            scanOptions: { maxFileSizeBytes },
            onProgress: (progress: {
              readonly parsedFiles: number;
              readonly totalFiles: number;
            }) => {
              const now = Date.now();
              if (now - lastProgressTime >= PROGRESS_INTERVAL_MS) {
                lastProgressTime = now;
                process.stdout.write(
                  `\rParsing... ${progress.parsedFiles}/${progress.totalFiles} files`,
                );
              }
            },
          }
        : { scanOptions: { maxFileSizeBytes } };

      const result = await parseRepository(resolvedTargetPath, parseOptions);

      if (showProgress && lastProgressTime > 0) {
        process.stdout.write('\r\x1b[K');
      }

      if (isJson) {
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        return;
      }

      process.stdout.write(formatParseSummary(result));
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

function formatParseSummary(result: ParseRepositoryResult): string {
  const { summary, diagnostics } = result;
  const lines = [
    `Repository root: ${summary.repositoryRoot}`,
    `Discovered files: ${summary.filesDiscovered}`,
    `Parsed files: ${summary.filesParsed}`,
    `Syntax errors (files): ${summary.filesWithSyntaxErrors}`,
    `Symbols: ${summary.totalSymbols}`,
    `Functions/methods: ${summary.functionsAndMethodsCount}`,
    `Classes/interfaces: ${summary.classesAndInterfacesCount}`,
    `Imports/exports: ${summary.importsCount}/${summary.exportsCount}`,
    `Calls: ${summary.callsCount}`,
    `Relationships (extends/implements): ${summary.relationshipsCount}`,
    `Resolved/unresolved imports: ${summary.resolvedImportsCount}/${summary.unresolvedImportsCount}`,
    `Diagnostics: ${summary.diagnosticsCount}`,
    `Duration: ${summary.durationMs.toFixed(2)} ms`,
  ];

  if (diagnostics.length > 0) {
    lines.push('', 'Diagnostic details:');
    const previewLimit = 10;
    for (const diagnostic of diagnostics.slice(0, previewLimit)) {
      const loc = diagnostic.location
        ? `:${diagnostic.location.start.line}:${diagnostic.location.start.column}`
        : '';
      lines.push(
        `  [${diagnostic.severity.toUpperCase()}] ${diagnostic.filePath}${loc}: ${diagnostic.message}`,
      );
    }
    if (diagnostics.length > previewLimit) {
      lines.push(`  ... and ${diagnostics.length - previewLimit} more diagnostics`);
    }
  }

  return `${lines.join('\n')}\n`;
}
