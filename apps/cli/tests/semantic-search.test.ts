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

function runCliSubprocess(args: readonly string[]) {
  return spawnSync(
    process.execPath,
    [tsxCliEntry, '--conditions=development', cliSourceEntry, ...args],
    {
      encoding: 'utf8',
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

describe('Pathloom semantic-search & embeddings CLI commands', () => {
  it('registers semantic-search and embeddings commands with expected options', () => {
    const program = createCli();
    const semCmd = program.commands.find((c) => c.name() === 'semantic-search');
    const embCmd = program.commands.find((c) => c.name() === 'embeddings');

    expect(semCmd).toBeDefined();
    expect(semCmd?.options.map((o) => o.long)).toEqual(
      expect.arrayContaining([
        '--limit',
        '--type',
        '--path',
        '--file',
        '--repo',
        '--model',
        '--json',
      ]),
    );

    expect(embCmd).toBeDefined();
    expect(embCmd?.commands.map((c) => c.name())).toEqual(['build', 'rebuild', 'stats']);
  });

  it('reports clear errors for unindexed repositories, missing vector index, and invalid options', async () => {
    const unindexed = await mkdtemp(path.join(os.tmpdir(), 'pathloom-sem-unindexed-'));
    tempDirs.push(unindexed);

    const missingDb = runCliSubprocess(['semantic-search', 'auth', '--repo', unindexed]);
    expect(missingDb.status).not.toBe(0);
    expect(missingDb.stdout).toBe('');
    expect(missingDb.stderr).toContain('pathloom index .');

    await mkdir(path.join(unindexed, 'src'), { recursive: true });
    await writeFile(path.join(unindexed, 'src', 'a.ts'), 'export const a = 1;\n');
    const idxRes = runCliSubprocess(['index', unindexed]);
    expect(idxRes.status).toBe(0);

    const missingVec = runCliSubprocess(['semantic-search', 'auth', '--repo', unindexed]);
    expect(missingVec.status).not.toBe(0);
    expect(missingVec.stdout).toBe('');
    expect(missingVec.stderr).toContain('pathloom embeddings build .');

    const statsRes = runCliSubprocess(['embeddings', 'stats', unindexed, '--json']);
    expect(statsRes.status).toBe(0);
    const statsJson = JSON.parse(statsRes.stdout) as { initialized: boolean; totalVectors: number };
    expect(statsJson.initialized).toBe(false);
    expect(statsJson.totalVectors).toBe(0);

    const badBatch = runCliSubprocess(['embeddings', 'build', unindexed, '--batch-size', '0']);
    expect(badBatch.status).not.toBe(0);
    expect(badBatch.stderr).toContain('Error:');
  });
});
