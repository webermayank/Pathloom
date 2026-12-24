import { mkdir, mkdtemp, rename, rm, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { EmbeddingModelInfo, EmbeddingProvider } from '../src/embeddings/index.js';
import { indexRepository } from '../src/indexing/index.js';
import { buildRepositoryEmbeddings, semanticSearch } from '../src/semantic/index.js';

const tempDirs: string[] = [];

async function createTempRepo(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pathloom-semantic-test-'));
  tempDirs.push(dir);
  return dir;
}

async function writeRepoFile(repoRoot: string, relPath: string, content: string): Promise<string> {
  const fullPath = path.join(repoRoot, ...relPath.split('/'));
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, content, 'utf8');
  return fullPath;
}

/**
 * Deterministic 4D concept-space embedding provider for CI tests (no Ollama server required).
 * Dimensions: [auth/jwt/session, database/pool/sql, payment/invoice, generic]
 */
function createDeterministicMockProvider(
  model = 'mock-embed',
  dimensions = 4,
  failOnText?: string,
): EmbeddingProvider {
  const embedText = (text: string): number[] => {
    if (failOnText && text.includes(failOnText)) {
      throw new Error('Simulated embedding failure');
    }
    const lower = text.toLowerCase();
    const auth =
      (lower.includes('auth') || lower.includes('jwt') || lower.includes('session') ? 1 : 0) +
      (lower.includes('token') || lower.includes('credential') ? 0.5 : 0);
    const db =
      lower.includes('database') || lower.includes('pool') || lower.includes('sql') ? 1 : 0;
    const pay =
      lower.includes('payment') || lower.includes('invoice') || lower.includes('charge') ? 1 : 0;
    const vec = Array.from({ length: dimensions }, (_, i) => {
      if (i === 0) return auth || 0.05;
      if (i === 1) return db;
      if (i === 2) return pay;
      return 0.1;
    });
    return vec;
  };

  return {
    embedDocuments(texts: readonly string[]): Promise<number[][]> {
      return Promise.resolve(texts.map(embedText));
    },
    embedQuery(text: string): Promise<number[]> {
      return Promise.resolve(embedText(text));
    },
    getModelInfo(): Promise<EmbeddingModelInfo> {
      return Promise.resolve({
        provider: 'ollama',
        model,
        dimensions,
        baseUrl: 'http://127.0.0.1:11434',
      });
    },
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

describe('Semantic search & incremental embedding indexing', () => {
  it('builds embeddings incrementally, supports semantic search + filters, and detects model mismatches', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(
      repo,
      'packages/auth/session.ts',
      'export function verifySessionToken(jwt: string) { return jwt.length > 0; }\n',
    );
    await writeRepoFile(
      repo,
      'packages/db/pool.ts',
      'export class ConnectionPool { connectSql() { return true; } }\n',
    );
    await writeRepoFile(
      repo,
      'packages/billing/charge.ts',
      'export function processPaymentInvoice(amount: number) { return amount; }\n',
    );

    await indexRepository(repo);
    const provider = createDeterministicMockProvider();

    const build1 = await buildRepositoryEmbeddings(repo, { provider });
    expect(build1.embeddedFiles).toBe(3);
    expect(build1.skippedUnchangedFiles).toBe(0);
    expect(build1.totalChunksStored).toBeGreaterThanOrEqual(3);

    // Second build with no changes skips all files
    const build2 = await buildRepositoryEmbeddings(repo, { provider });
    expect(build2.embeddedFiles).toBe(0);
    expect(build2.skippedUnchangedFiles).toBe(3);

    // Semantic search finds auth function for conceptual query
    const authRes = await semanticSearch(repo, 'user authentication and jwt session', {
      provider,
      limit: 3,
    });
    expect(authRes.results[0]?.filePath).toBe('packages/auth/session.ts');
    expect(authRes.scoreType).toBe('similarity_from_l2_distance');

    // Filters work
    const filtered = await semanticSearch(repo, 'database pool', {
      provider,
      pathPattern: 'packages/db',
      symbolType: 'class',
    });
    expect(filtered.results.every((r) => r.symbolType === 'class')).toBe(true);
    expect(filtered.results[0]?.symbolName).toBe('ConnectionPool');

    // Empty query rejected
    await expect(semanticSearch(repo, '   ', { provider })).rejects.toMatchObject({
      code: 'EMBEDDING_INVALID_INPUT',
    });

    // Model mismatch detected and rebuild resolves it
    const otherModelProvider = createDeterministicMockProvider('other-embed-model', 8);
    await expect(
      semanticSearch(repo, 'database', { provider: otherModelProvider }),
    ).rejects.toMatchObject({
      code: 'EMBEDDING_MODEL_MISMATCH',
    });

    const rebuilt = await buildRepositoryEmbeddings(repo, {
      provider: otherModelProvider,
      rebuild: true,
    });
    expect(rebuilt.isRebuild).toBe(true);
    expect(rebuilt.dimensions).toBe(8);
    expect(rebuilt.embeddedFiles).toBe(3);
  });

  it('handles modified, added, deleted, renamed files and recovers after interrupted embedding generation', async () => {
    const repo = await createTempRepo();
    const authPath = await writeRepoFile(
      repo,
      'src/auth.ts',
      'export function verifyAuthToken() { return true; }\n',
    );
    const oldPath = await writeRepoFile(
      repo,
      'src/legacy.ts',
      'export function legacyPayment() { return 1; }\n',
    );
    const renameSrc = await writeRepoFile(
      repo,
      'src/db.ts',
      'export function openDatabase() { return true; }\n',
    );

    await indexRepository(repo);
    const provider = createDeterministicMockProvider();
    await buildRepositoryEmbeddings(repo, { provider });

    // Modify auth.ts, delete legacy.ts, rename db.ts -> storage.ts, add cache.ts
    await writeFile(
      authPath,
      'export function verifyAuthSessionCredential() { return true; }\n',
      'utf8',
    );
    await unlink(oldPath);
    await rename(renameSrc, path.join(repo, 'src', 'storage.ts'));
    await writeRepoFile(repo, 'src/cache.ts', 'export function warmCache() { return 1; }\n');

    await indexRepository(repo);

    // Simulate failure on cache.ts during embedding build
    const failingProvider = createDeterministicMockProvider('mock-embed', 4, 'warmCache');
    const partial = await buildRepositoryEmbeddings(repo, { provider: failingProvider });
    expect(partial.failedFiles).toBe(1);

    // Recovery run with healthy provider embeds only the failed file and skips already-completed ones
    const recovered = await buildRepositoryEmbeddings(repo, { provider });
    expect(recovered.failedFiles).toBe(0);
    expect(recovered.embeddedFiles).toBe(1);

    const searchDeleted = await semanticSearch(repo, 'legacyPayment', { provider });
    expect(searchDeleted.results.some((r) => r.filePath === 'src/legacy.ts')).toBe(false);
    expect(searchDeleted.results.some((r) => r.filePath === 'src/db.ts')).toBe(false);
  });
});
