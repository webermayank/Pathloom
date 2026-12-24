import {
  DEFAULT_SEARCH_LIMIT,
  MAX_SEARCH_LIMIT,
  searchRepository,
  type SearchMatchCategory,
  type SearchResponse,
} from '@pathloom/core';
import { PathloomError } from '@pathloom/shared';
import type { Command } from 'commander';
import type { CommandRegistrar } from './index.js';
import { resolveCliTargetPath } from './path-utils.js';

interface SearchCommandOptions {
  readonly limit?: string;
  readonly type?: string;
  readonly path?: string;
  readonly file?: string;
  readonly repo?: string;
  readonly advanced?: boolean;
  readonly json?: boolean;
}

export const registerSearchCommand: CommandRegistrar = (program: Command): void => {
  program
    .command('search')
    .description('Search indexed repository symbols, file paths, and code using SQLite FTS5')
    .argument('<query>', 'Search query (words, "exact phrase", or prefix*)')
    .option(
      '--limit <number>',
      `Maximum number of results (1-${MAX_SEARCH_LIMIT})`,
      String(DEFAULT_SEARCH_LIMIT),
    )
    .option('--type <symbol-type>', 'Filter by symbol type (e.g. function, class, method, file)')
    .option('--path <path-or-pattern>', 'Filter by repository-relative path prefix or glob pattern')
    .option('--file <filename-or-pattern>', 'Filter by file name or glob pattern (e.g. *.ts)')
    .option('--repo <path>', 'Path to the indexed repository', '.')
    .option('--advanced', 'Enable raw FTS5 boolean/column query syntax (AND, OR, NOT, NEAR)', false)
    .option('--json', 'Output search results as machine-readable JSON', false)
    .action((query: string, options: SearchCommandOptions) => {
      const repoRoot = resolveCliTargetPath(options.repo ?? '.');
      const limit = parseLimitOption(options.limit);

      const response = searchRepository(repoRoot, query, {
        limit,
        ...(options.type !== undefined ? { symbolType: options.type } : {}),
        ...(options.path !== undefined ? { pathPattern: options.path } : {}),
        ...(options.file !== undefined ? { filePattern: options.file } : {}),
        advanced: Boolean(options.advanced),
      });

      if (options.json) {
        process.stdout.write(`${JSON.stringify(response, null, 2)}\n`);
        return;
      }

      process.stdout.write(formatSearchResponse(response, Boolean(process.stdout.isTTY)));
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

function formatSearchResponse(response: SearchResponse, useColor: boolean): string {
  const lines: string[] = [`Search results for: ${JSON.stringify(response.query)}`, ''];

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
    lines.push(`   Match: ${formatMatchCategory(item.matchCategory)}`);
    lines.push(`   Score: ${item.score.toFixed(4)}`);
    if (item.snippet.length > 0) {
      lines.push(`   Snippet: ${item.snippet}`);
    }
    lines.push('');
  }

  return `${lines.join('\n')}`;
}

function formatMatchCategory(category: SearchMatchCategory): string {
  switch (category) {
    case 'symbol_name':
      return 'Symbol name';
    case 'file_path':
      return 'File path';
    case 'content':
      return 'Content';
  }
}
