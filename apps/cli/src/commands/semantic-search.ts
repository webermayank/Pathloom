import {
  DEFAULT_SEARCH_LIMIT,
  MAX_SEARCH_LIMIT,
  semanticSearch,
  type SemanticSearchResponse,
} from '@pathloom/core';
import { PathloomError } from '@pathloom/shared';
import type { Command } from 'commander';
import type { CommandRegistrar } from './index.js';
import { resolveCliTargetPath } from './path-utils.js';

interface SemanticSearchCommandOptions {
  readonly limit?: string;
  readonly type?: string;
  readonly path?: string;
  readonly file?: string;
  readonly repo?: string;
  readonly model?: string;
  readonly json?: boolean;
}

export const registerSemanticSearchCommand: CommandRegistrar = (program: Command): void => {
  program
    .command('semantic-search')
    .description(
      'Search indexed code by semantic meaning using local Ollama embeddings and LanceDB',
    )
    .argument('<query>', 'Natural language search query')
    .option(
      '--limit <number>',
      `Maximum number of results (1-${MAX_SEARCH_LIMIT})`,
      String(DEFAULT_SEARCH_LIMIT),
    )
    .option('--type <symbol-type>', 'Filter by symbol type (e.g. function, class, method, file)')
    .option('--path <path-or-pattern>', 'Filter by repository-relative path prefix or glob pattern')
    .option('--file <filename-or-pattern>', 'Filter by file name or glob pattern (e.g. *.ts)')
    .option('--repo <path>', 'Path to the indexed repository', '.')
    .option('--model <name>', 'Override configured embedding model')
    .option('--json', 'Output semantic search results as machine-readable JSON', false)
    .action(async (query: string, options: SemanticSearchCommandOptions) => {
      const repoRoot = resolveCliTargetPath(options.repo ?? '.');
      const limit = parseLimitOption(options.limit);

      const response = await semanticSearch(repoRoot, query, {
        limit,
        ...(options.type !== undefined ? { symbolType: options.type } : {}),
        ...(options.path !== undefined ? { pathPattern: options.path } : {}),
        ...(options.file !== undefined ? { filePattern: options.file } : {}),
        ...(options.model !== undefined ? { embeddingConfig: { model: options.model } } : {}),
      });

      if (options.json) {
        process.stdout.write(`${JSON.stringify(response, null, 2)}\n`);
        return;
      }

      process.stdout.write(formatSemanticSearchResponse(response, Boolean(process.stdout.isTTY)));
    });
};

function parseLimitOption(rawValue: string | undefined): number {
  if (rawValue === undefined) {
    return DEFAULT_SEARCH_LIMIT;
  }

  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > MAX_SEARCH_LIMIT) {
    throw new PathloomError(
      `Invalid --limit value "${rawValue}". Expected an integer between 1 and ${MAX_SEARCH_LIMIT}.`,
      'INVALID_CLI_OPTION',
    );
  }
  return parsed;
}

function formatSemanticSearchResponse(response: SemanticSearchResponse, useColor: boolean): string {
  const lines: string[] = [
    `Semantic search results for: ${JSON.stringify(response.query)} (model: ${response.model}, ${response.dimensions}d)`,
    '',
  ];

  if (response.results.length === 0) {
    lines.push(`No matching results found (${response.durationMs.toFixed(2)} ms).`);
    return `${lines.join('\n')}\n`;
  }

  const noun = response.totalReturned === 1 ? 'result' : 'results';
  lines.push(`Found ${response.totalReturned} ${noun} (${response.durationMs.toFixed(2)} ms):`, '');

  for (let i = 0; i < response.results.length; i += 1) {
    const item = response.results[i];
    if (!item) continue;

    const headerName = item.parentSymbolName
      ? `${item.parentSymbolName}.${item.symbolName}`
      : item.symbolName;
    const title = useColor
      ? `\x1b[1m${headerName}\x1b[0m — ${item.symbolType}`
      : `${headerName} — ${item.symbolType}`;

    lines.push(`${i + 1}. ${title}`);
    lines.push(`   ${item.filePath}:${item.startLine}-${item.endLine}`);
    lines.push(
      `   Similarity: ${item.similarityScore.toFixed(4)} (L2 distance: ${item.distance.toFixed(4)})`,
    );
    if (item.snippet.length > 0) {
      lines.push(`   Snippet: ${item.snippet}`);
    }
    lines.push('');
  }

  return `${lines.join('\n')}`;
}
