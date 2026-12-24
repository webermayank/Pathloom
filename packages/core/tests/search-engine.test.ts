import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PathloomError } from '@pathloom/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { indexRepository } from '../src/indexing/index.js';
import { parseSearchQuery, searchRepository } from '../src/search/index.js';

const tempDirs: string[] = [];

async function createIndexedSearchFixture(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pathloom-search-engine-test-'));
  tempDirs.push(dir);

  const files: Record<string, string> = {
    'packages/core/src/auth/auth.service.ts': [
      'export class AuthService {',
      '  static validate(token: string): boolean {',
      '    return token.startsWith("jwt_");',
      '  }',
      '}',
      'export function createUser(name: string) {',
      '  // Handles user authentication and JWT validation',
      '  return { name, valid: AuthService.validate("jwt_1") };',
      '}',
    ].join('\n'),
    'packages/core/src/db/connection.ts': [
      'export function openDatabaseConnection(url: string) {',
      '  // database connection helper',
      '  return { url };',
      '}',
    ].join('\n'),
    'apps/cli/src/config.ts': [
      'export interface AppConfig { port: number; }',
      'export const DEFAULT_CONFIG: AppConfig = { port: 3000 };',
    ].join('\n'),
    'apps/cli/src/runner.ts': [
      "import { createUser } from '../../../packages/core/src/auth/auth.service.js';",
      'export function runAuthenticationFlow() {',
      '  return createUser("alice");',
      '}',
    ].join('\n'),
  };

  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = path.join(dir, ...relPath.split('/'));
    await mkdir(path.dirname(fullPath), { recursive: true });
    await writeFile(fullPath, content, 'utf8');
  }

  await indexRepository(dir);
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

describe('Search query parsing, ranking, and filters', () => {
  it('supports single words, multiple words, exact phrases, prefix matching, case-insensitivity, and code identifiers', async () => {
    const repo = await createIndexedSearchFixture();

    const single = searchRepository(repo, 'authentication');
    expect(single.totalReturned).toBeGreaterThanOrEqual(2);

    const exactPhrase = searchRepository(repo, '"database connection"');
    expect(
      exactPhrase.results.some((r) => r.filePath === 'packages/core/src/db/connection.ts'),
    ).toBe(true);

    const prefix = searchRepository(repo, 'auth*');
    expect(prefix.totalReturned).toBeGreaterThanOrEqual(2);

    const caseInsensitive = searchRepository(repo, 'CREATEUSER');
    expect(caseInsensitive.results[0]?.symbolName).toBe('createUser');

    const dottedCall = searchRepository(repo, 'AuthService.validate');
    expect(dottedCall.totalReturned).toBeGreaterThanOrEqual(1);
    expect(
      dottedCall.results.some((r) => r.filePath === 'packages/core/src/auth/auth.service.ts'),
    ).toBe(true);
  });

  it('rejects empty queries and malformed queries cleanly', () => {
    expect(() => parseSearchQuery('')).toThrow(PathloomError);
    expect(() => parseSearchQuery('   ')).toThrow(PathloomError);
    expect(() => parseSearchQuery('"unclosed phrase')).toThrow(PathloomError);
    expect(() => parseSearchQuery('AND auth', true)).toThrow(PathloomError);
    expect(() => parseSearchQuery('(auth', true)).toThrow(PathloomError);
  });

  it('ranks exact symbol-name matches above body matches deterministically', async () => {
    const repo = await createIndexedSearchFixture();

    const res1 = searchRepository(repo, 'createUser');
    const res2 = searchRepository(repo, 'createUser');

    expect(res1.results[0]?.symbolName).toBe('createUser');
    expect(res1.results[0]?.matchCategory).toBe('symbol_name');
    expect(res1.results.map((r) => r.stableDocId)).toEqual(res2.results.map((r) => r.stableDocId));
  });

  it('supports --limit, --type, --path (with Windows separators), --file, and combined filters', async () => {
    const repo = await createIndexedSearchFixture();

    const limited = searchRepository(repo, 'authentication', { limit: 1 });
    expect(limited.results).toHaveLength(1);

    const byType = searchRepository(repo, 'AuthService', { symbolType: 'class' });
    expect(byType.results.every((r) => r.symbolType === 'class')).toBe(true);
    expect(byType.results[0]?.symbolName).toBe('AuthService');

    const byWindowsPath = searchRepository(repo, 'authentication', {
      pathPattern: 'packages\\core\\src\\auth',
    });
    expect(
      byWindowsPath.results.every((r) => r.filePath.startsWith('packages/core/src/auth')),
    ).toBe(true);

    const byFile = searchRepository(repo, 'port', { filePattern: 'config.ts' });
    expect(byFile.results.every((r) => r.fileName === 'config.ts')).toBe(true);

    expect(() => searchRepository(repo, 'auth', { limit: 0 })).toThrow(PathloomError);
    expect(() => searchRepository(repo, 'auth', { limit: 999 })).toThrow(PathloomError);
    expect(() => searchRepository(repo, 'auth', { pathPattern: '../outside' })).toThrow(
      PathloomError,
    );
  });
});
