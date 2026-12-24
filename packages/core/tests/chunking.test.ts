import { describe, expect, it } from 'vitest';
import { chunkSourceFile } from '../src/chunking/index.js';
import { parseSourceText } from '../src/parser/index.js';

describe('Code chunking engine', () => {
  it('chunks functions, classes, and methods with accurate line ranges and leading comments', async () => {
    const source = [
      '/**',
      ' * Authenticates a user.',
      ' */',
      'export class AuthService {',
      '  verify(token: string): boolean {',
      '    return token.length > 0;',
      '  }',
      '}',
      '',
      'export function helper() {',
      '  return 42;',
      '}',
    ].join('\n');

    const parsed = await parseSourceText({
      filePath: 'src/auth.ts',
      absolutePath: '/repo/src/auth.ts',
      source,
    });

    const chunks = chunkSourceFile({
      repositoryId: 1,
      fileId: 10,
      relativePath: 'src/auth.ts',
      source,
      symbols: parsed.symbols,
    });

    expect(chunks.some((c) => c.symbolName === 'AuthService' && c.symbolType === 'class')).toBe(
      true,
    );
    const verifyChunk = chunks.find((c) => c.symbolName === 'verify');
    expect(verifyChunk).toMatchObject({
      symbolType: 'method',
      parentSymbolName: 'AuthService',
      startLine: 5,
      endLine: 7,
    });

    const authChunk = chunks.find((c) => c.symbolName === 'AuthService');
    expect(authChunk?.startLine).toBe(1);
    expect(authChunk?.content).toContain('Authenticates a user.');

    // Repeated chunking produces identical stable chunk IDs
    const chunksAgain = chunkSourceFile({
      repositoryId: 1,
      fileId: 10,
      relativePath: 'src/auth.ts',
      source,
      symbols: parsed.symbols,
    });
    expect(chunks.map((c) => c.chunkId)).toEqual(chunksAgain.map((c) => c.chunkId));
  });

  it('splits large symbols deterministically with overlap and preserves provenance for duplicate content', async () => {
    const bodyLines = Array.from({ length: 20 }, (_, i) => `  const line${i} = ${i};`);
    const source = ['export function bigFunction() {', ...bodyLines, '}'].join('\n');

    const parsed = await parseSourceText({
      filePath: 'src/big.ts',
      absolutePath: '/repo/src/big.ts',
      source,
    });

    const chunks = chunkSourceFile({
      repositoryId: 1,
      fileId: 1,
      relativePath: 'src/big.ts',
      source,
      symbols: parsed.symbols,
      options: { maxChunkChars: 120, overlapChars: 30 },
    });

    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every((c) => c.totalChunks === chunks.length)).toBe(true);
    expect(chunks[1]?.startLine).toBeLessThanOrEqual(chunks[0]?.endLine ?? 0);

    // Empty file produces zero chunks
    expect(
      chunkSourceFile({
        repositoryId: 1,
        fileId: 2,
        relativePath: 'src/empty.ts',
        source: '   \n  ',
        symbols: [],
      }),
    ).toEqual([]);

    // Identical content in two files preserves distinct chunk IDs while sharing contentHash
    const dupSource = 'export const x = 1;\n';
    const parsedA = await parseSourceText({
      filePath: 'src/a.ts',
      absolutePath: '/repo/src/a.ts',
      source: dupSource,
    });
    const parsedB = await parseSourceText({
      filePath: 'src/b.ts',
      absolutePath: '/repo/src/b.ts',
      source: dupSource,
    });
    const chunksA = chunkSourceFile({
      repositoryId: 1,
      fileId: 3,
      relativePath: 'src/a.ts',
      source: dupSource,
      symbols: parsedA.symbols,
    });
    const chunksB = chunkSourceFile({
      repositoryId: 1,
      fileId: 4,
      relativePath: 'src/b.ts',
      source: dupSource,
      symbols: parsedB.symbols,
    });
    expect(chunksA[0]?.contentHash).toBe(chunksB[0]?.contentHash);
    expect(chunksA[0]?.chunkId).not.toBe(chunksB[0]?.chunkId);
  });
});
