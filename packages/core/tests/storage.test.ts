import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PathloomError } from '@pathloom/shared';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_MIGRATIONS,
  PathloomDatabase,
  getCurrentSchemaVersion,
  type DatabaseMigration,
} from '../src/storage/index.js';

const tempDirs: string[] = [];

async function createTempRepo(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pathloom-storage-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe('PathloomDatabase & migrations', () => {
  it('creates .pathloom/index.sqlite, tracks schema version, and persists repository records across reopen', async () => {
    const repo = await createTempRepo();
    const db1 = PathloomDatabase.open({ repositoryRoot: repo });

    expect(existsSync(path.join(repo, '.pathloom', 'index.sqlite'))).toBe(true);
    expect(existsSync(path.join(repo, '.pathloom', 'migrations'))).toBe(true);
    expect(db1.schemaVersion).toBe(3);
    expect(getCurrentSchemaVersion(db1.db)).toBe(3);

    const created = db1.repositories.upsertRepository(repo, 'sample-repo', db1.schemaVersion);
    expect(created.id).toBeGreaterThan(0);
    expect(created.rootPath).toBe(repo);
    db1.close();

    const db2 = PathloomDatabase.open({ repositoryRoot: repo });
    const loaded = db2.repositories.findByRootPath(repo);
    expect(loaded).not.toBeNull();
    expect(loaded?.id).toBe(created.id);
    expect(loaded?.name).toBe('sample-repo');
    db2.close();
  });

  it('enforces foreign-key constraints and cascade deletion', async () => {
    const repo = await createTempRepo();
    const db = PathloomDatabase.open({ repositoryRoot: repo });

    try {
      expect(() => {
        db.db
          .prepare(
            `INSERT INTO files (
              repository_id, relative_path, absolute_path, extension, language,
              size_bytes, line_count, content_hash, indexed_at, parse_status, last_error
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            9999,
            'a.ts',
            '/a.ts',
            '.ts',
            'typescript',
            10,
            1,
            'abc',
            '2026-01-01',
            'parsed',
            null,
          );
      }).toThrow();

      const repoRecord = db.repositories.upsertRepository(repo, 'fk-test', 1);
      const fileRecord = db.files.upsertFile({
        repositoryId: repoRecord.id,
        relativePath: 'src/a.ts',
        absolutePath: path.join(repo, 'src', 'a.ts'),
        extension: '.ts',
        language: 'typescript',
        sizeBytes: 20,
        lineCount: 1,
        contentHash: 'hash1',
        indexedAt: '2026-01-01T00:00:00.000Z',
        parseStatus: 'parsed',
        lastError: null,
      });

      db.symbols.replaceForFile(fileRecord.id, [
        {
          fileId: fileRecord.id,
          stableId: 'sym_1',
          name: 'foo',
          kind: 'function',
          startLine: 1,
          startColumn: 1,
          endLine: 1,
          endColumn: 10,
          parentSymbolId: null,
          isExported: true,
          modifiers: null,
          sourceRange: '1:1-1:10',
        },
      ]);
      expect(db.symbols.countByRepositoryId(repoRecord.id)).toBe(1);

      db.files.deleteByIds([fileRecord.id]);
      expect(db.symbols.countByRepositoryId(repoRecord.id)).toBe(0);
    } finally {
      db.close();
    }
  });

  it('applies incremental schema migrations without discarding existing data and rolls back failed migrations', async () => {
    const repo = await createTempRepo();
    const db1 = PathloomDatabase.open({ repositoryRoot: repo });
    const repoRecord = db1.repositories.upsertRepository(repo, 'mig-test', 1);
    db1.close();

    const v4Migration: DatabaseMigration = {
      version: 4,
      name: '004_add_repo_notes',
      up: (db) => {
        db.exec('ALTER TABLE repositories ADD COLUMN notes TEXT;');
      },
    };

    const db2 = PathloomDatabase.open({ repositoryRoot: repo }, [
      ...DEFAULT_MIGRATIONS,
      v4Migration,
    ]);
    expect(db2.schemaVersion).toBe(4);
    expect(db2.repositories.findByRootPath(repo)?.id).toBe(repoRecord.id);
    db2.close();

    const failingV5Migration: DatabaseMigration = {
      version: 5,
      name: '005_broken',
      up: () => {
        throw new Error('intentional migration error');
      },
    };

    expect(() =>
      PathloomDatabase.open({ repositoryRoot: repo }, [
        ...DEFAULT_MIGRATIONS,
        v4Migration,
        failingV5Migration,
      ]),
    ).toThrow(PathloomError);

    const dbCheck = PathloomDatabase.open({ repositoryRoot: repo }, [
      ...DEFAULT_MIGRATIONS,
      v4Migration,
    ]);
    expect(getCurrentSchemaVersion(dbCheck.db)).toBe(4);
    dbCheck.close();
  });

  it('throws a clear PathloomError when opening a corrupt database file', async () => {
    const repo = await createTempRepo();
    const dbDir = path.join(repo, '.pathloom');
    const dbFile = path.join(dbDir, 'index.sqlite');
    const db = PathloomDatabase.open({ repositoryRoot: repo });
    db.close();

    await writeFile(dbFile, 'not a valid sqlite database file', 'utf8');

    expect(() => PathloomDatabase.open({ repositoryRoot: repo })).toThrow(PathloomError);
  });
});
