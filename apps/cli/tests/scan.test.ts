import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createCli } from '../src/cli.js';

const tempDirs: string[] = [];
const cliSourceEntry = path.resolve(import.meta.dirname, '..', 'src', 'index.ts');
const tsxCliEntry = path.resolve(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'node_modules',
  'tsx',
  'dist',
  'cli.mjs',
);

async function createTempRepo(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pathloom-cli-scan-test-'));
  tempDirs.push(dir);
  await mkdir(path.join(dir, 'src'), { recursive: true });
  await writeFile(path.join(dir, 'src', 'index.ts'), 'export const hello = "world";\n');
  await writeFile(path.join(dir, '.gitignore'), 'ignored.ts\n');
  await writeFile(path.join(dir, 'ignored.ts'), 'export const ignored = true;\n');
  return dir;
}

function runCliSubprocess(
  args: readonly string[],
  options: { cwd?: string; initCwd?: string } = {},
) {
  const env = { ...process.env };
  if (options.initCwd !== undefined) {
    env['INIT_CWD'] = options.initCwd;
  } else {
    delete env['INIT_CWD'];
  }

  return spawnSync(
    process.execPath,
    [tsxCliEntry, '--conditions=development', cliSourceEntry, ...args],
    {
      encoding: 'utf8',
      cwd: options.cwd,
      env,
    },
  );
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

function stripNodeSqliteWarning(stderr: string): string {
  return stderr
    .replace(
      /^\(node:\d+\) ExperimentalWarning: SQLite is an experimental feature and might change at any time\r?\n/gm,
      '',
    )
    .replace(
      /^\(Use `node --trace-warnings \.\.\.` to show where the warning was created\)\r?\n/gm,
      '',
    );
}

describe('Pathloom scan CLI command', () => {
  it('registers the scan command in the CLI', () => {
    const program = createCli();
    const scanCommand = program.commands.find((cmd) => cmd.name() === 'scan');

    expect(scanCommand).toBeDefined();
    expect(scanCommand?.options.map((opt) => opt.long)).toContain('--max-file-size');
    expect(scanCommand?.options.map((opt) => opt.long)).toContain('--json');
  });

  it('prints summary and exits with code 0 for a valid repository', async () => {
    const repo = await createTempRepo();
    const result = runCliSubprocess(['scan', repo]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Repository root:');
    expect(result.stdout).toContain('Files discovered: 1');
    expect(result.stdout).toContain('Warnings: 0');
    expect(stripNodeSqliteWarning(result.stderr)).toBe('');
  });

  it('outputs valid machine-readable JSON when --json is passed', async () => {
    const repo = await createTempRepo();
    const result = runCliSubprocess(['scan', repo, '--json']);

    expect(result.status).toBe(0);
    expect(stripNodeSqliteWarning(result.stderr)).toBe('');

    const parsed = JSON.parse(result.stdout) as {
      summary: { filesDiscovered: number; ignoredCount: number };
      files: Array<{ relativePath: string }>;
      warnings: unknown[];
    };

    expect(parsed.summary.filesDiscovered).toBe(1);
    expect(parsed.summary.ignoredCount).toBe(1);
    expect(parsed.files[0]?.relativePath).toBe('src/index.ts');
    expect(parsed.warnings).toEqual([]);
  });

  it('exits with non-zero code when repository path does not exist', () => {
    const missing = path.join(os.tmpdir(), 'pathloom-missing-repo-xyz-123');
    const result = runCliSubprocess(['scan', missing]);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Error:');
  });

  it('resolves "." against process.cwd() and INIT_CWD rather than the CLI package directory', async () => {
    const repo = await createTempRepo();
    const expectedRoot = await realpath(repo);
    const cliPackageDir = path.resolve(import.meta.dirname, '..');

    const directCwdResult = runCliSubprocess(['scan', '.', '--json'], { cwd: repo });
    expect(directCwdResult.status).toBe(0);
    const directParsed = JSON.parse(directCwdResult.stdout) as {
      summary: { repositoryRoot: string; filesDiscovered: number };
    };
    expect(directParsed.summary.repositoryRoot).toBe(expectedRoot);
    expect(directParsed.summary.filesDiscovered).toBe(1);

    const pnpmFilterResult = runCliSubprocess(['scan', '.', '--json'], {
      cwd: cliPackageDir,
      initCwd: repo,
    });
    expect(pnpmFilterResult.status).toBe(0);
    const pnpmParsed = JSON.parse(pnpmFilterResult.stdout) as {
      summary: { repositoryRoot: string; filesDiscovered: number };
    };
    expect(pnpmParsed.summary.repositoryRoot).toBe(expectedRoot);
    expect(pnpmParsed.summary.filesDiscovered).toBe(1);
  });
});
