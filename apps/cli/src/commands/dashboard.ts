import { spawn } from 'node:child_process';
import { PathloomError } from '@pathloom/shared';
import type { Command } from 'commander';
import { createDashboardServer } from '../dashboard/server.js';
import type { CommandRegistrar } from './index.js';
import { resolveCliTargetPath } from './path-utils.js';

interface DashboardCommandOptions {
  readonly port?: string;
  readonly open?: boolean;
}

const DEFAULT_DASHBOARD_PORT = 4317;

export const registerDashboardCommand: CommandRegistrar = (program: Command): void => {
  program
    .command('dashboard')
    .description('Launch the local interactive dependency graph explorer dashboard')
    .argument('[path]', 'Path to the indexed repository', '.')
    .option('--port <number>', 'Port on 127.0.0.1 to bind', String(DEFAULT_DASHBOARD_PORT))
    .option('--no-open', 'Do not automatically open the dashboard in a browser')
    .action(async (targetPath: string, options: DashboardCommandOptions) => {
      const repoRoot = resolveCliTargetPath(targetPath);
      const port = parsePortOption(options.port);
      const { app } = await createDashboardServer({
        repositoryPath: repoRoot,
        port,
      });

      const address = await app.listen({ host: '127.0.0.1', port });
      process.stdout.write(`Pathloom Graph Explorer running at ${address}\n`);
      process.stdout.write(`Repository: ${repoRoot}\n`);
      process.stdout.write(`Press Ctrl+C to stop.\n`);

      if (options.open !== false) {
        openBrowserUrl(address);
      }

      const shutdown = async (): Promise<void> => {
        try {
          await app.close();
        } finally {
          process.exit(0);
        }
      };

      process.once('SIGINT', () => {
        void shutdown();
      });
      process.once('SIGTERM', () => {
        void shutdown();
      });
    });
};

function parsePortOption(raw: string | undefined): number {
  if (raw === undefined) {
    return DEFAULT_DASHBOARD_PORT;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    throw new PathloomError(
      `Invalid --port value "${raw}". Expected an integer between 0 and 65535.`,
      'INVALID_CLI_OPTION',
    );
  }
  return parsed;
}

function openBrowserUrl(url: string): void {
  if (process.platform === 'win32') {
    const child = spawn('cmd', ['/c', 'start', '', url], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    return;
  }
  const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
  const child = spawn(opener, [url], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
}
