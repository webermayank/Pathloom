import type { RuntimeContext } from '@pathloom/core';
import type { Command } from 'commander';
import { registerAiCommand } from './ai.js';
import { registerDashboardCommand } from './dashboard.js';
import { registerEmbeddingsCommand } from './embeddings.js';
import { registerGraphCommand } from './graph.js';
import { registerIndexCommand } from './index-cmd.js';
import { registerParseCommand } from './parse.js';
import { registerScanCommand } from './scan.js';
import { registerSearchCommand } from './search.js';
import { registerSemanticSearchCommand } from './semantic-search.js';

export type CommandRegistrar = (program: Command, context: RuntimeContext) => void;

export const commandRegistrars: readonly CommandRegistrar[] = [
  registerScanCommand,
  registerParseCommand,
  registerIndexCommand,
  registerGraphCommand,
  registerSearchCommand,
  registerSemanticSearchCommand,
  registerEmbeddingsCommand,
  registerDashboardCommand,
  registerAiCommand,
];

export function registerCommands(
  program: Command,
  context: RuntimeContext,
  registrars: readonly CommandRegistrar[] = commandRegistrars,
): void {
  for (const register of registrars) {
    register(program, context);
  }
}
