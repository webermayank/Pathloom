import { CommanderError } from 'commander';
import { describe, expect, it } from 'vitest';
import { createCli, runCli } from '../src/cli.js';
import type { CommandRegistrar } from '../src/commands/index.js';

function createOutputBuffer() {
  let stdout = '';
  let stderr = '';

  return {
    output: {
      writeOut: (str: string) => {
        stdout += str;
      },
      writeErr: (str: string) => {
        stderr += str;
      },
    },
    getStdout: () => stdout,
    getStderr: () => stderr,
  };
}

describe('@pathloom/cli', () => {
  it('initializes the CLI with expected name and description', () => {
    const program = createCli();

    expect(program.name()).toBe('Pathloom');
    expect(program.description()).toBe('Local-first code intelligence platform');
  });

  it('prints exact version output for --version', async () => {
    const buffer = createOutputBuffer();

    await expect(
      runCli(['node', 'Pathloom', '--version'], {
        output: buffer.output,
        exitOverride: true,
      }),
    ).rejects.toBeInstanceOf(CommanderError);

    expect(buffer.getStdout().trim()).toBe('Pathloom v0.1.0');
    expect(buffer.getStderr()).toBe('');
  });

  it('prints help output for --help', async () => {
    const buffer = createOutputBuffer();

    await expect(
      runCli(['node', 'Pathloom', '--help'], {
        output: buffer.output,
        exitOverride: true,
      }),
    ).rejects.toBeInstanceOf(CommanderError);

    const helpText = buffer.getStdout();
    expect(helpText).toContain('Usage: Pathloom [options]');
    expect(helpText).toContain('Local-first code intelligence platform');
    expect(helpText).toContain('-V, --version');
    expect(helpText).toContain('-h, --help');
    expect(buffer.getStderr()).toBe('');
  });

  it('supports modular command registration', async () => {
    let executed = false;
    let receivedAppName = '';

    const statusRegistrar: CommandRegistrar = (program, context) => {
      program
        .command('status')
        .description('Show status')
        .action(() => {
          executed = true;
          receivedAppName = context.metadata.name;
        });
    };

    const program = createCli({
      registrars: [statusRegistrar],
      exitOverride: true,
    });

    expect(program.commands.map((command) => command.name())).toContain('status');

    await program.parseAsync(['node', 'Pathloom', 'status']);

    expect(executed).toBe(true);
    expect(receivedAppName).toBe('Pathloom');
  });
});
