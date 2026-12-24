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

async function createIndexedSearchRepo(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pathloom-cli-search-test-'));
  tempDirs.push(dir);
  await mkdir(path.join(dir, 'src'), { recursive: true });
  await writeFile(
    path.join(dir, 'src', 'auth.ts'),
    'export class UserService {}\nexport function createUser(name: string) { return name; }\n',
  );

  const indexResult = runCliSubprocess(['index', dir]);
  if (indexResult.status !== 0) {
    throw new Error(`Fixture indexing failed: ${indexResult.stderr}`);
  }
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

describe('Pathloom search CLI command', () => {
  it('registers the search command and expected options', () => {
    const program = createCli();
    const searchCmd = program.commands.find((c) => c.name() === 'search');

    expect(searchCmd).toBeDefined();
    expect(searchCmd?.options.map((o) => o.long)).toEqual(
      expect.arrayContaining(['--limit', '--type', '--path', '--file', '--repo', '--json']),
    );
  });

  it('executes search in human-readable and JSON modes and respects INIT_CWD', async () => {
    const repo = await createIndexedSearchRepo();
    const expectedRoot = await realpath(repo);
    const cliDir = path.resolve(import.meta.dirname, '..');

    const textRes = runCliSubprocess(['search', 'createUser', '--repo', repo]);
    expect(textRes.status).toBe(0);
    expect(textRes.stdout).toContain('createUser — function');
    expect(textRes.stdout).toContain('src/auth.ts:');
    expect(stripNodeSqliteWarning(textRes.stderr)).toBe('');

    const jsonRes = runCliSubprocess(['search', 'UserService', '--type', 'class', '--json'], {
      cwd: cliDir,
      initCwd: repo,
    });
    expect(jsonRes.status).toBe(0);
    expect(stripNodeSqliteWarning(jsonRes.stderr)).toBe('');

    const parsed = JSON.parse(jsonRes.stdout) as {
      repositoryRoot: string;
      totalReturned: number;
      results: Array<{ symbolName: string; symbolType: string }>;
    };
    expect(parsed.repositoryRoot).toBe(expectedRoot);
    expect(parsed.totalReturned).toBe(1);
    expect(parsed.results[0]).toMatchObject({ symbolName: 'UserService', symbolType: 'class' });
  });

  it('returns actionable errors for missing database, empty query, and invalid limit', async () => {
    const unindexed = await mkdtemp(path.join(os.tmpdir(), 'pathloom-unindexed-search-'));
    tempDirs.push(unindexed);

    const missingRes = runCliSubprocess(['search', 'anything', '--repo', unindexed]);
    expect(missingRes.status).not.toBe(0);
    expect(missingRes.stderr).toContain('pathloom index .');

    const indexed = await createIndexedSearchRepo();
    const emptyRes = runCliSubprocess(['search', '   ', '--repo', indexed]);
    expect(emptyRes.status).not.toBe(0);
    expect(emptyRes.stderr).toContain('Error:');

    const badLimitRes = runCliSubprocess(['search', 'User', '--limit', '0', '--repo', indexed]);
    expect(badLimitRes.status).not.toBe(0);
    expect(badLimitRes.stderr).toContain('Error:');
    expect(badLimitRes.stdout).toBe('');

    // Verify JSON mode on error writes diagnostics to stderr and keeps stdout empty
    const emptyJsonRes = runCliSubprocess(['search', '   ', '--repo', indexed, '--json']);
    expect(emptyJsonRes.status).not.toBe(0);
    expect(emptyJsonRes.stdout).toBe('');
    expect(emptyJsonRes.stderr).toContain('Error:');
  });
});
