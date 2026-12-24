import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PathloomError } from '@pathloom/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { LanceVectorStore, type VectorRecord } from '../src/vector-store/index.js';

const tempDirs: string[] = [];

async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pathloom-vector-store-test-'));
  tempDirs.push(dir);
  return dir;
}

function makeRecord(overrides: Partial<VectorRecord>): VectorRecord {
  return {
    chunk_id: 'chunk_1',
    repository_id: 1,
    file_id: 1,
    symbol_id: 'sym_1',
    relative_path: 'src/auth.ts',
    file_name: 'auth.ts',
    symbol_name: 'authenticate',
    symbol_type: 'function',
    parent_symbol_name: '',
    start_line: 1,
    end_line: 5,
    content: 'export function authenticate() {}',
    content_hash: 'hash1',
    model: 'test-model',
    vector: [1, 0, 0],
    ...overrides,
  };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe('LanceVectorStore', () => {
  it('supports insert, upsert, search, repository isolation, delete, and drop/rebuild', async () => {
    const repo = await createTempDir();

    await expect(LanceVectorStore.openExisting(repo)).rejects.toMatchObject({
      code: 'VECTOR_INDEX_NOT_FOUND',
    });

    const store = await LanceVectorStore.open(repo);
    try {
      await store.upsertRecords([
        makeRecord({ chunk_id: 'c1', repository_id: 1, file_id: 1, vector: [1, 0, 0] }),
        makeRecord({
          chunk_id: 'c2',
          repository_id: 1,
          file_id: 2,
          relative_path: 'src/db.ts',
          file_name: 'db.ts',
          symbol_name: 'connectDb',
          vector: [0, 1, 0],
        }),
        makeRecord({
          chunk_id: 'c3',
          repository_id: 2,
          file_id: 3,
          symbol_name: 'otherRepo',
          vector: [1, 0, 0],
        }),
      ]);

      expect(await store.countByRepositoryId(1)).toBe(2);
      expect(await store.countByRepositoryId(2)).toBe(1);

      // Upsert existing c1
      await store.upsertRecords([
        makeRecord({
          chunk_id: 'c1',
          repository_id: 1,
          file_id: 1,
          symbol_name: 'authenticateUpdated',
          vector: [0.99, 0.01, 0],
        }),
      ]);
      expect(await store.countByRepositoryId(1)).toBe(2);

      // Nearest search isolated to repository 1
      const hits = await store.searchNearest([1, 0, 0], 5, { repositoryId: 1 }, 3);
      expect(hits.every((h) => h.record.repository_id === 1)).toBe(true);
      expect(hits[0]?.record.symbol_name).toBe('authenticateUpdated');

      // Delete file_id 2
      await store.deleteByFileIds(1, [2]);
      expect(await store.countByRepositoryId(1)).toBe(1);

      // Dimension mismatch rejected
      await expect(store.searchNearest([1, 0], 5, { repositoryId: 1 }, 3)).rejects.toBeInstanceOf(
        PathloomError,
      );

      // Drop table for rebuild
      await store.dropTable();
      expect(await store.hasTable()).toBe(false);
    } finally {
      store.close();
    }
  });
});
