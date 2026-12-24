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
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pathloom-cli-parse-test-'));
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

describe('Pathloom parse CLI command', () => {
  it('registers the parse command with expected options', () => {
    const program = createCli();
    const parseCommand = program.commands.find((cmd) => cmd.name() === 'parse');

    expect(parseCommand).toBeDefined();
    expect(parseCommand?.options.map((opt) => opt.long)).toContain('--max-file-size');
    expect(parseCommand?.options.map((opt) => opt.long)).toContain('--json');
  });

  it('prints parse summary and exits with code 0 for a valid repository', async () => {
    const repo = await createTempRepo();
    const result = runCliSubprocess(['parse', repo]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Discovered files: 2');
    expect(result.stdout).toContain('Parsed files: 2');
    expect(result.stdout).toContain('Symbols: 2');
    expect(result.stdout).toContain('Resolved/unresolved imports: 1/0');
    expect(stripNodeSqliteWarning(result.stderr)).toBe('');
  });

  it('outputs valid machine-readable JSON when --json is passed', async () => {
    const repo = await createTempRepo();
    const result = runCliSubprocess(['parse', repo, '--json']);

    expect(result.status).toBe(0);
    expect(stripNodeSqliteWarning(result.stderr)).toBe('');

    const parsed = JSON.parse(result.stdout) as {
      summary: { filesParsed: number; totalSymbols: number; resolvedImportsCount: number };
      files: Array<{ filePath: string }>;
    };

    expect(parsed.summary.filesParsed).toBe(2);
    expect(parsed.summary.totalSymbols).toBe(2);
    expect(parsed.summary.resolvedImportsCount).toBe(1);
    expect(parsed.files.map((f) => f.filePath)).toEqual(['src/index.ts', 'src/math.ts']);
  });

  it('exits with non-zero code when target path does not exist', () => {
    const missing = path.join(os.tmpdir(), 'pathloom-missing-parse-repo-xyz-123');
    const result = runCliSubprocess(['parse', missing]);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Error:');
  });

  it('resolves "." against process.cwd() and INIT_CWD rather than the CLI package directory', async () => {
    const repo = await createTempRepo();
    const expectedRoot = await realpath(repo);
    const cliPackageDir = path.resolve(import.meta.dirname, '..');

    const directCwdResult = runCliSubprocess(['parse', '.', '--json'], { cwd: repo });
    expect(directCwdResult.status).toBe(0);
    const directParsed = JSON.parse(directCwdResult.stdout) as {
      summary: { repositoryRoot: string; filesParsed: number };
    };
    expect(directParsed.summary.repositoryRoot).toBe(expectedRoot);
    expect(directParsed.summary.filesParsed).toBe(2);

    const pnpmFilterResult = runCliSubprocess(['parse', '.', '--json'], {
      cwd: cliPackageDir,
      initCwd: repo,
    });
    expect(pnpmFilterResult.status).toBe(0);
    const pnpmParsed = JSON.parse(pnpmFilterResult.stdout) as {
      summary: { repositoryRoot: string; filesParsed: number };
    };
    expect(pnpmParsed.summary.repositoryRoot).toBe(expectedRoot);
    expect(pnpmParsed.summary.filesParsed).toBe(2);
  });
});
