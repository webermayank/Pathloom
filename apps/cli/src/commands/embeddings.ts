import {
  DEFAULT_EMBEDDING_BATCH_SIZE,
  buildRepositoryEmbeddings,
  getRepositoryEmbeddingStats,
  type EmbeddingsBuildResult,
  type EmbeddingsStats,
} from '@pathloom/core';
import { PathloomError } from '@pathloom/shared';
import type { Command } from 'commander';
import type { CommandRegistrar } from './index.js';
import { resolveCliTargetPath } from './path-utils.js';

interface EmbeddingsBuildCmdOptions {
  readonly batchSize?: string;
  readonly model?: string;
  readonly json?: boolean;
}

interface JsonOnlyOptions {
  readonly json?: boolean;
}

const PROGRESS_INTERVAL_MS = 250;

export const registerEmbeddingsCommand: CommandRegistrar = (program: Command): void => {
  const embeddingsCmd = program
    .command('embeddings')
    .description('Generate, rebuild, and inspect local vector embeddings in LanceDB');

  embeddingsCmd
    .command('build')
    .description('Incrementally generate embeddings for indexed source files')
    .argument('<path>', 'Path to the indexed repository')
    .option(
      '--batch-size <n>',
      'Number of chunks per Ollama embedding request (1-128)',
      String(DEFAULT_EMBEDDING_BATCH_SIZE),
    )
    .option('--model <name>', 'Override configured embedding model')
    .option('--json', 'Output build summary as machine-readable JSON', false)
    .action(async (targetPath: string, options: EmbeddingsBuildCmdOptions) => {
      await runBuildOrRebuild(targetPath, false, options);
    });

  embeddingsCmd
    .command('rebuild')
    .description('Drop existing vector index and rebuild all embeddings from scratch')
    .argument('<path>', 'Path to the indexed repository')
    .option(
      '--batch-size <n>',
      'Number of chunks per Ollama embedding request (1-128)',
      String(DEFAULT_EMBEDDING_BATCH_SIZE),
    )
    .option('--model <name>', 'Override configured embedding model')
    .option('--json', 'Output rebuild summary as machine-readable JSON', false)
    .action(async (targetPath: string, options: EmbeddingsBuildCmdOptions) => {
      await runBuildOrRebuild(targetPath, true, options);
    });

  embeddingsCmd
    .command('stats')
    .description('Display vector index status and model metadata')
    .argument('<path>', 'Path to the indexed repository')
    .option('--json', 'Output vector stats as machine-readable JSON', false)
    .action(async (targetPath: string, options: JsonOnlyOptions) => {
      const repoRoot = resolveCliTargetPath(targetPath);
      const stats = await getRepositoryEmbeddingStats(repoRoot);

      if (options.json) {
        process.stdout.write(`${JSON.stringify(stats, null, 2)}\n`);
        return;
      }

      process.stdout.write(formatStatsOutput(stats));
    });
};

async function runBuildOrRebuild(
  targetPath: string,
  rebuild: boolean,
  options: EmbeddingsBuildCmdOptions,
): Promise<void> {
  const repoRoot = resolveCliTargetPath(targetPath);
  const batchSize = parseBatchSize(options.batchSize);
  const isJson = Boolean(options.json);

  let lastProgressTime = 0;
  const showProgress = !isJson && Boolean(process.stdout.isTTY);

  const result = await buildRepositoryEmbeddings(repoRoot, {
    rebuild,
    embeddingConfig: {
      batchSize,
      ...(options.model !== undefined ? { model: options.model } : {}),
    },
    ...(showProgress
      ? {
          onProgress: (progress) => {
            const now = Date.now();
            if (now - lastProgressTime >= PROGRESS_INTERVAL_MS) {
              lastProgressTime = now;
              process.stdout.write(
                `\rEmbedding... ${progress.processedFiles}/${progress.totalFiles} files`,
              );
            }
          },
        }
      : {}),
  });

  if (showProgress && lastProgressTime > 0) {
    process.stdout.write('\r\x1b[K');
  }

  if (isJson) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }

  process.stdout.write(formatBuildOutput(result));
}

function parseBatchSize(rawValue: string | undefined): number {
  if (rawValue === undefined) {
    return DEFAULT_EMBEDDING_BATCH_SIZE;
  }
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 128) {
    throw new PathloomError(
      `Invalid --batch-size value "${rawValue}". Expected an integer between 1 and 128.`,
      'INVALID_CLI_OPTION',
    );
  }
  return parsed;
}

function formatBuildOutput(result: EmbeddingsBuildResult): string {
  const lines = [
    `${result.isRebuild ? 'Vector index rebuilt' : 'Vector index built'}:`,
    `Repository root: ${result.repositoryRoot}`,
    `Vectors directory: ${result.vectorsDir}`,
    `Provider / Model: ${result.provider} / ${result.model} (${result.dimensions}d)`,
    `Total indexed files: ${result.totalFiles}`,
    `Embedded files: ${result.embeddedFiles}`,
    `Skipped unchanged files: ${result.skippedUnchangedFiles}`,
    `Failed files: ${result.failedFiles}`,
    `Total chunks stored: ${result.totalChunksStored}`,
    `Embedding generation: ${result.embeddingGenerationMs.toFixed(2)} ms`,
    `Vector indexing: ${result.vectorIndexingMs.toFixed(2)} ms`,
    `Total duration: ${result.durationMs.toFixed(2)} ms`,
  ];
  return `${lines.join('\n')}\n`;
}

function formatStatsOutput(stats: EmbeddingsStats): string {
  const lines = [
    `Vector index statistics:`,
    `Repository root: ${stats.repositoryRoot}`,
    `Vectors directory: ${stats.vectorsDir}`,
    `Initialized: ${stats.initialized ? 'Yes' : 'No'}`,
    `Provider / Model: ${stats.provider ?? 'none'} / ${stats.model ?? 'none'}${stats.dimensions ? ` (${stats.dimensions}d)` : ''}`,
    `Total vectors: ${stats.totalVectors}`,
    `Completed files: ${stats.completedFiles}`,
    `Pending files: ${stats.pendingFiles}`,
    `Failed files: ${stats.failedFiles}`,
    `Updated at: ${stats.updatedAt ?? 'never'}`,
  ];
  return `${lines.join('\n')}\n`;
}
