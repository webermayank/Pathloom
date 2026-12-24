import { mkdir, mkdtemp, rename, rm, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { indexRepository } from '../src/indexing/index.js';
import { searchRepository } from '../src/search/index.js';
import {
  PathloomDatabase,
  getCurrentSchemaVersion,
  initialSchemaMigration,
} from '../src/storage/index.js';

const tempDirs: string[] = [];

async function createTempRepo(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pathloom-search-idx-test-'));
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

describe('FTS5 search indexing & incremental sync', () => {
  it('migrates v1 databases to v2 with FTS5 and backfills search documents', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(repo, 'src/legacy.ts', 'export function legacyToken() { return 1; }\n');

    // Create a v1-only database first
    const v1Db = PathloomDatabase.open({ repositoryRoot: repo }, [initialSchemaMigration]);
    expect(getCurrentSchemaVersion(v1Db.db)).toBe(1);
    v1Db.close();

    // Index with default migrations (v1 -> v3)
    const indexed = await indexRepository(repo);
    expect(indexed.summary.schemaVersion).toBe(3);
    expect(indexed.summary.searchDocumentsPersisted).toBe(2); // 1 file + 1 symbol

    const search = searchRepository(repo, 'legacyToken');
    expect(search.totalReturned).toBeGreaterThanOrEqual(1);
    expect(search.results[0]?.symbolName).toBe('legacyToken');
  });

  it('indexes file-level docs, symbol-level docs, leading JSDoc comments, and empty files without duplicates', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(
      repo,
      'src/auth.ts',
      [
        '/**',
        ' * Validates JWT authentication tokens.',
        ' */',
        'export function validateJwtToken(token: string): boolean {',
        '  return token.length > 0;',
        '}',
      ].join('\n'),
    );
    await writeRepoFile(repo, 'src/empty.ts', '');

    const first = await indexRepository(repo);
    // auth.ts (1 file + 1 function) + empty.ts (1 file) = 3 docs
    expect(first.summary.searchDocumentsPersisted).toBe(3);

    const byComment = searchRepository(repo, 'Validates JWT authentication');
    expect(byComment.results.some((r) => r.symbolName === 'validateJwtToken')).toBe(true);

    const symResult = byComment.results.find((r) => r.docKind === 'symbol');
    expect(symResult?.startLine).toBe(4);
    expect(symResult?.endLine).toBe(6);

    // Second unchanged run must not duplicate documents
    const second = await indexRepository(repo);
    expect(second.summary.unchangedFiles).toBe(2);
    expect(second.summary.searchDocumentsPersisted).toBe(3);
  });

  it('synchronizes FTS5 search documents on modify, add, delete, rename, and --force', async () => {
    const repo = await createTempRepo();
    const alphaPath = await writeRepoFile(
      repo,
      'src/alpha.ts',
      'export function oldAlphaSymbol() { return "oldMarker"; }\n',
    );
    const betaPath = await writeRepoFile(
      repo,
      'src/beta.ts',
      'export function betaUniqueSymbol() { return "betaMarker"; }\n',
    );
    const gammaPath = await writeRepoFile(
      repo,
      'src/gamma.ts',
      'export function gammaSymbol() { return "gammaMarker"; }\n',
    );

    await indexRepository(repo);
    expect(searchRepository(repo, 'oldAlphaSymbol').totalReturned).toBeGreaterThan(0);
    expect(searchRepository(repo, 'betaUniqueSymbol').totalReturned).toBeGreaterThan(0);

    // Modify alpha.ts, delete beta.ts, rename gamma.ts -> delta.ts, add epsilon.ts
    await writeFile(
      alphaPath,
      'export function newAlphaSymbol() { return "newMarker"; }\n',
      'utf8',
    );
    await unlink(betaPath);
    await rename(gammaPath, path.join(repo, 'src', 'delta.ts'));
    await writeRepoFile(repo, 'src/epsilon.ts', 'export class EpsilonService {}\n');

    await indexRepository(repo);

    // Stale records must be gone
    expect(searchRepository(repo, 'oldAlphaSymbol').totalReturned).toBe(0);
    expect(searchRepository(repo, 'oldMarker').totalReturned).toBe(0);
    expect(searchRepository(repo, 'betaUniqueSymbol').totalReturned).toBe(0);
    expect(searchRepository(repo, 'gamma.ts').totalReturned).toBe(0);

    // New/updated records must be searchable
    expect(searchRepository(repo, 'newAlphaSymbol').totalReturned).toBeGreaterThan(0);
    expect(searchRepository(repo, 'delta.ts').totalReturned).toBeGreaterThan(0);
    expect(searchRepository(repo, 'EpsilonService').totalReturned).toBeGreaterThan(0);

    // Force rebuild preserves exact document count
    const forced = await indexRepository(repo, { force: true });
    expect(forced.summary.modifiedFiles).toBe(3);
    expect(forced.summary.searchDocumentsPersisted).toBe(6); // 3 files + 3 symbols
  });
});
