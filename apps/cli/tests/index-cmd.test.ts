import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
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
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pathloom-cli-index-test-'));
  tempDirs.push(dir);
  await mkdir(path.join(dir, 'src'), { recursive: true });
  await writeFile(
    path.join(dir, 'src', 'math.ts'),
    'export function add(a: number, b: number) { return a + b; }\n',
  );
  await writeFile(
    path.join(dir, 'src', 'index.ts'),
    "import { add } from './math.js';\nexport const sum = add(1, 2);\n",
  );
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

describe('Pathloom index CLI command', () => {
  it('registers the index command with expected options', () => {
    const program = createCli();
    const indexCommand = program.commands.find((cmd) => cmd.name() === 'index');

    expect(indexCommand).toBeDefined();
    expect(indexCommand?.options.map((opt) => opt.long)).toContain('--max-file-size');
    expect(indexCommand?.options.map((opt) => opt.long)).toContain('--force');
    expect(indexCommand?.options.map((opt) => opt.long)).toContain('--json');
  });

  it('indexes a repository, prints summary, and supports incremental + --force runs', async () => {
    const repo = await createTempRepo();
    const first = runCliSubprocess(['index', repo]);

    expect(first.status).toBe(0);
    expect(first.stdout).toContain('Index mode: Initial');
    expect(first.stdout).toContain('New files: 2');
    expect(first.stdout).toContain('Files successfully parsed: 2');
    expect(existsSync(path.join(repo, '.pathloom', 'index.sqlite'))).toBe(true);

    const second = runCliSubprocess(['index', repo, '--json']);
    expect(second.status).toBe(0);
    const secondJson = JSON.parse(second.stdout) as {
      summary: { isInitialIndex: boolean; unchangedFiles: number; filesParsed: number };
    };
    expect(secondJson.summary.isInitialIndex).toBe(false);
    expect(secondJson.summary.unchangedFiles).toBe(2);
    expect(secondJson.summary.filesParsed).toBe(0);

    const forced = runCliSubprocess(['index', repo, '--force', '--json']);
    expect(forced.status).toBe(0);
    const forcedJson = JSON.parse(forced.stdout) as {
      summary: { modifiedFiles: number; filesParsed: number };
    };
    expect(forcedJson.summary.modifiedFiles).toBe(2);
    expect(forcedJson.summary.filesParsed).toBe(2);
  }, 15000);

  it('resolves "." against INIT_CWD and creates .pathloom inside the target repository, not apps/cli', async () => {
    const repo = await createTempRepo();
    const expectedRoot = await realpath(repo);
    const cliPackageDir = path.resolve(import.meta.dirname, '..');

    const result = runCliSubprocess(['index', '.', '--json'], {
      cwd: cliPackageDir,
      initCwd: repo,
    });

    expect(result.status).toBe(0);
    const parsed = JSON.parse(result.stdout) as {
      summary: { repositoryRoot: string; databasePath: string };
    };
    expect(parsed.summary.repositoryRoot).toBe(expectedRoot);
    expect(parsed.summary.databasePath).toBe(path.join(expectedRoot, '.pathloom', 'index.sqlite'));
    expect(existsSync(path.join(cliPackageDir, '.pathloom'))).toBe(false);
  });

  it('exits with non-zero code when target path does not exist', () => {
    const missing = path.join(os.tmpdir(), 'pathloom-missing-index-repo-xyz-123');
    const result = runCliSubprocess(['index', missing]);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Error:');
  });
});
