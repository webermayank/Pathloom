import { mkdir, mkdtemp, rename, rm, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PathloomError } from '@pathloom/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { indexRepository } from '../src/indexing/index.js';
import { scanRepository } from '../src/scanner/index.js';
import { PathloomDatabase } from '../src/storage/index.js';

const tempDirs: string[] = [];

async function createTempRepo(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pathloom-indexing-test-'));
  tempDirs.push(dir);
  return dir;
}

async function writeRepoFile(repoRoot: string, relPath: string, content: string): Promise<string> {
  const fullPath = path.join(repoRoot, ...relPath.split('/'));
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, content, 'utf8');
  return fullPath;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe('indexRepository & incremental indexing', () => {
  it('performs initial indexing, persists all entity types, and excludes .pathloom from future scans', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(
      repo,
      'src/math.ts',
      'export function add(a: number, b: number) { return a + b; }\n',
    );
    await writeRepoFile(
      repo,
      'src/index.ts',
      "import { add } from './math.js';\nexport const result = add(1, 2);\n",
    );

    const first = await indexRepository(repo);
    expect(first.summary.isInitialIndex).toBe(true);
    expect(first.summary.newFiles).toBe(2);
    expect(first.summary.modifiedFiles).toBe(0);
    expect(first.summary.unchangedFiles).toBe(0);
    expect(first.summary.deletedFiles).toBe(0);
    expect(first.summary.filesParsed).toBe(2);
    expect(first.summary.symbolsPersisted).toBeGreaterThanOrEqual(2);
    expect(first.summary.importsPersisted).toBe(1);
    expect(first.summary.exportsPersisted).toBe(2);
    expect(first.summary.referencesPersisted).toBe(1);

    const scanAfterIndex = await scanRepository(repo);
    expect(scanAfterIndex.files.every((f) => !f.relativePath.startsWith('.pathloom/'))).toBe(true);
    expect(scanAfterIndex.summary.filesDiscovered).toBe(2);
  });

  it('skips unchanged files on second run and supports --force re-parsing', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(repo, 'src/a.ts', 'export const a = 1;\n');

    await indexRepository(repo);

    let progressCalls = 0;
    const second = await indexRepository(repo, {
      onProgress: () => {
        progressCalls += 1;
      },
    });

    expect(second.summary.isInitialIndex).toBe(false);
    expect(second.summary.unchangedFiles).toBe(1);
    expect(second.summary.newFiles).toBe(0);
    expect(second.summary.modifiedFiles).toBe(0);
    expect(second.summary.filesParsed).toBe(0);
    expect(progressCalls).toBe(0);

    const forced = await indexRepository(repo, { force: true });
    expect(forced.summary.isInitialIndex).toBe(false);
    expect(forced.summary.modifiedFiles).toBe(1);
    expect(forced.summary.unchangedFiles).toBe(0);
    expect(forced.summary.filesParsed).toBe(1);
  });

  it('detects added, modified (including same-byte-size content change), deleted, and renamed files', async () => {
    const repo = await createTempRepo();
    const fileA = await writeRepoFile(repo, 'src/a.ts', 'export const a = 1;\n');
    const fileB = await writeRepoFile(repo, 'src/b.ts', 'export const b = 1;\n');
    const fileC = await writeRepoFile(repo, 'src/c.ts', 'export const c = 1;\n');

    const initial = await indexRepository(repo);
    expect(initial.summary.symbolsPersisted).toBe(3);

    // Modify fileA with exact same byte length (1 -> 2)
    await writeFile(fileA, 'export const a = 2;\n', 'utf8');
    // Delete fileB
    await unlink(fileB);
    // Rename fileC -> fileD
    await rename(fileC, path.join(repo, 'src', 'd.ts'));
    // Add fileE
    await writeRepoFile(repo, 'src/e.ts', 'export function e() { return 5; }\n');

    const incremental = await indexRepository(repo);
    expect(incremental.summary.isInitialIndex).toBe(false);
    expect(incremental.summary.newFiles).toBe(2); // d.ts and e.ts
    expect(incremental.summary.modifiedFiles).toBe(1); // a.ts
    expect(incremental.summary.deletedFiles).toBe(2); // b.ts and c.ts
    expect(incremental.summary.unchangedFiles).toBe(0);
    expect(incremental.summary.filesParsed).toBe(3);
    expect(incremental.summary.symbolsPersisted).toBe(3); // a, d, e

    const db = PathloomDatabase.open({ repositoryRoot: repo });
    try {
      const repoRecord = db.repositories.findByRootPath(incremental.summary.repositoryRoot);
      expect(repoRecord).not.toBeNull();
      const storedPaths = db.files
        .findByRepositoryId(repoRecord?.id ?? 0)
        .map((f) => f.relativePath);
      expect(storedPaths).toEqual(['src/a.ts', 'src/d.ts', 'src/e.ts']);
    } finally {
      db.close();
    }
  });

  it('records malformed files with syntax_error status and diagnostics without crashing', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(repo, 'src/broken.ts', 'export function broken( { return 1;\n');
    await writeRepoFile(repo, 'src/ok.ts', 'export const ok = true;\n');

    const result = await indexRepository(repo);
    expect(result.summary.filesParsed).toBe(1);
    expect(result.summary.filesWithErrors).toBe(1);
    expect(result.summary.diagnosticsPersisted).toBeGreaterThanOrEqual(1);

    const db = PathloomDatabase.open({ repositoryRoot: repo });
    try {
      const repoRecord = db.repositories.findByRootPath(result.summary.repositoryRoot);
      const files = db.files.findByRepositoryId(repoRecord?.id ?? 0);
      const broken = files.find((f) => f.relativePath === 'src/broken.ts');
      const ok = files.find((f) => f.relativePath === 'src/ok.ts');

      expect(broken?.parseStatus).toBe('syntax_error');
      expect(broken?.lastError).not.toBeNull();
      expect(ok?.parseStatus).toBe('parsed');
      expect(ok?.lastError).toBeNull();
    } finally {
      db.close();
    }
  });

  it('handles locked database gracefully and rolls back failed transactions cleanly', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(repo, 'src/a.ts', 'export const a = 1;\n');

    const initial = await indexRepository(repo);
    const dbPath = initial.summary.databasePath;

    // Simulate another process holding an exclusive write lock
    const lockHolder = new DatabaseSync(dbPath);
    lockHolder.exec('BEGIN EXCLUSIVE;');
    try {
      await expect(indexRepository(repo, { busyTimeoutMs: 50 })).rejects.toThrow(PathloomError);
    } finally {
      lockHolder.exec('ROLLBACK;');
      lockHolder.close();
    }

    // Verify transaction rollback leaves zero partial state
    const db = PathloomDatabase.open({ repositoryRoot: repo });
    try {
      const repoRecord = db.repositories.findByRootPath(initial.summary.repositoryRoot);
      expect(repoRecord).not.toBeNull();
      expect(() =>
        db.runInTransaction(() => {
          db.files.upsertFile({
            repositoryId: repoRecord?.id ?? 0,
            relativePath: 'src/never-committed.ts',
            absolutePath: path.join(repo, 'src', 'never-committed.ts'),
            extension: '.ts',
            language: 'typescript',
            sizeBytes: 10,
            lineCount: 1,
            contentHash: 'deadbeef',
            indexedAt: new Date().toISOString(),
            parseStatus: 'parsed',
            lastError: null,
          });
          throw new Error('simulated mid-transaction failure');
        }),
      ).toThrow(PathloomError);

      const stored = db.files.findByRepositoryId(repoRecord?.id ?? 0);
      expect(stored.map((f) => f.relativePath)).toEqual(['src/a.ts']);
    } finally {
      db.close();
    }

    // Subsequent re-index succeeds cleanly
    const recovered = await indexRepository(repo);
    expect(recovered.summary.unchangedFiles).toBe(1);
  });
});
