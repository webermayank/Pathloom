import { createRuntimeContext } from '@pathloom/core';
import { formatAppVersion, type LogLevel } from '@pathloom/shared';
import { Command, type OutputConfiguration } from 'commander';
import { registerCommands, type CommandRegistrar } from './commands/index.js';

export interface CreateCliOptions {
  readonly logLevel?: LogLevel;
  readonly output?: OutputConfiguration;
  readonly exitOverride?: boolean;
  readonly registrars?: readonly CommandRegistrar[];
}

export function createCli(options: CreateCliOptions = {}): Command {
  const context = createRuntimeContext({
    logLevel: options.logLevel ?? 'silent',
  });

  const program = new Command();

  program
    .name(context.metadata.name)
    .description(context.metadata.description)
    .version(
      formatAppVersion(context.metadata.version),
      '-V, --version',
      'Output the current version',
    )
    .helpOption('-h, --help', 'Display help for command');

  if (options.output) {
    program.configureOutput(options.output);
  }

  if (options.exitOverride) {
    program.exitOverride();
  }

  registerCommands(program, context, options.registrars);

  return program;
}

export async function runCli(
  argv: readonly string[] = process.argv,
  options: CreateCliOptions = {},
): Promise<void> {
  const program = createCli(options);
  await program.parseAsync([...argv]);
}
