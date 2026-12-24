import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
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

async function createIndexedFixtureRepo(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pathloom-cli-graph-test-'));
  tempDirs.push(dir);
  await mkdir(path.join(dir, 'src'), { recursive: true });
  await writeFile(path.join(dir, 'src', 'c.ts'), 'export const c = 3;\n');
  await writeFile(
    path.join(dir, 'src', 'b.ts'),
    "import { c } from './c.js';\nexport const b = c + 1;\n",
  );
  await writeFile(
    path.join(dir, 'src', 'a.ts'),
    "import { b } from './b.js';\nexport const a = b + 1;\n",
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

describe('Pathloom graph CLI command group', () => {
  it('registers graph subcommands', () => {
    const program = createCli();
    const graphCmd = program.commands.find((c) => c.name() === 'graph');
    expect(graphCmd).toBeDefined();
    expect(graphCmd?.commands.map((c) => c.name())).toEqual([
      'build',
      'stats',
      'deps',
      'dependents',
      'cycles',
      'path',
    ]);
  });

  it('executes graph build, stats, deps, dependents, cycles, and path in JSON and text modes', async () => {
    const repo = await createIndexedFixtureRepo();
    const cliDir = path.resolve(import.meta.dirname, '..');

    const buildRes = runCliSubprocess(['graph', 'build', '.', '--json'], {
      cwd: cliDir,
      initCwd: repo,
    });
    expect(buildRes.status).toBe(0);
    const buildJson = JSON.parse(buildRes.stdout) as {
      status: string;
      stats: { fileNodes: number };
    };
    expect(buildJson.status).toBe('built');
    expect(buildJson.stats.fileNodes).toBe(3);

    const statsRes = runCliSubprocess(['graph', 'stats', repo]);
    expect(statsRes.status).toBe(0);
    expect(statsRes.stdout).toContain('File nodes: 3');

    // Test Windows backslash path normalization on deps
    const depsRes = runCliSubprocess(['graph', 'deps', 'src\\a.ts', '--repo', repo, '--json']);
    expect(depsRes.status).toBe(0);
    const depsJson = JSON.parse(depsRes.stdout) as {
      dependencies: Array<{ path: string }>;
    };
    expect(depsJson.dependencies.map((d) => d.path)).toEqual(['src/b.ts']);

    const dependentsRes = runCliSubprocess([
      'graph',
      'dependents',
      'src/c.ts',
      '--repo',
      repo,
      '--transitive',
      '--json',
    ]);
    expect(dependentsRes.status).toBe(0);
    const dependentsJson = JSON.parse(dependentsRes.stdout) as {
      dependents: Array<{ path: string }>;
    };
    expect(dependentsJson.dependents.map((d) => d.path)).toEqual(['src/a.ts', 'src/b.ts']);

    const cyclesRes = runCliSubprocess(['graph', 'cycles', repo, '--json']);
    expect(cyclesRes.status).toBe(0);
    const cyclesJson = JSON.parse(cyclesRes.stdout) as { hasCycles: boolean };
    expect(cyclesJson.hasCycles).toBe(false);

    const pathRes = runCliSubprocess([
      'graph',
      'path',
      'src/a.ts',
      'src/c.ts',
      '--repo',
      repo,
      '--json',
    ]);
    expect(pathRes.status).toBe(0);
    const pathJson = JSON.parse(pathRes.stdout) as { found: boolean; length: number };
    expect(pathJson.found).toBe(true);
    expect(pathJson.length).toBe(2);
  }, 60000);

  it('returns clear errors and non-zero exit code for missing database or invalid file path', async () => {
    const unindexedDir = await mkdtemp(path.join(os.tmpdir(), 'pathloom-unindexed-'));
    tempDirs.push(unindexedDir);

    const missingDbRes = runCliSubprocess(['graph', 'stats', unindexedDir]);
    expect(missingDbRes.status).not.toBe(0);
    expect(missingDbRes.stderr).toContain('pathloom index .');

    const indexedRepo = await createIndexedFixtureRepo();
    const invalidFileRes = runCliSubprocess([
      'graph',
      'deps',
      'src/does-not-exist.ts',
      '--repo',
      indexedRepo,
    ]);
    expect(invalidFileRes.status).not.toBe(0);
    expect(invalidFileRes.stderr).toContain('Error:');
  });
});
