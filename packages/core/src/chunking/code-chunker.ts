import path from 'node:path';
import { PathloomError } from '@pathloom/shared';
import type { ExtractedSymbol } from '../parser/types.js';
import { INDEXABLE_SYMBOL_KINDS } from '../search/search-indexer.js';
import {
  extractLeadingCommentLines,
  sliceLineRange,
  splitSourceLines,
} from '../search/search-utils.js';
import {
  DEFAULT_CHUNK_OVERLAP_CHARS,
  DEFAULT_MAX_CHUNK_CHARS,
  type ChunkingOptions,
  type CodeChunk,
} from './chunk.types.js';
import {
  computeChunkContentHash,
  createStableChunkId,
  splitLinesWithOverlap,
} from './chunk-utils.js';

export interface ChunkSourceFileInput {
  readonly repositoryId: number;
  readonly fileId: number;
  readonly relativePath: string;
  readonly source: string;
  readonly symbols: readonly ExtractedSymbol[];
  readonly options?: ChunkingOptions;
}

export function chunkSourceFile(input: ChunkSourceFileInput): CodeChunk[] {
  if (input.source.trim().length === 0) {
    return [];
  }

  const maxChunkChars = input.options?.maxChunkChars ?? DEFAULT_MAX_CHUNK_CHARS;
  const overlapChars = input.options?.overlapChars ?? DEFAULT_CHUNK_OVERLAP_CHARS;

  if (!Number.isInteger(maxChunkChars) || maxChunkChars <= 0) {
    throw new PathloomError(
      `Invalid maxChunkChars: ${maxChunkChars}. Expected a positive integer.`,
      'INVALID_CHUNKING_OPTIONS',
    );
  }
  if (!Number.isInteger(overlapChars) || overlapChars < 0 || overlapChars >= maxChunkChars) {
    throw new PathloomError(
      `Invalid overlapChars: ${overlapChars}. Expected an integer in [0, ${maxChunkChars - 1}].`,
      'INVALID_CHUNKING_OPTIONS',
    );
  }

  const lines = splitSourceLines(input.source);
  const symbolNameById = new Map<string, string>();
  for (const sym of input.symbols) {
    symbolNameById.set(sym.id, sym.name);
  }

  const indexableSymbols = input.symbols.filter(shouldChunkSymbol);
  const chunks: CodeChunk[] = [];

  if (indexableSymbols.length === 0) {
    const fileName = path.posix.basename(input.relativePath);
    const slices = splitLinesWithOverlap(lines, 1, maxChunkChars, overlapChars);
    for (let i = 0; i < slices.length; i += 1) {
      const slice = slices[i];
      if (!slice) continue;
      const contentHash = computeChunkContentHash(slice.content);
      chunks.push({
        chunkId: createStableChunkId(input.relativePath, null, i, contentHash),
        repositoryId: input.repositoryId,
        fileId: input.fileId,
        symbolId: null,
        relativePath: input.relativePath,
        symbolName: fileName,
        symbolType: 'file',
        parentSymbolName: null,
        startLine: slice.startLine,
        endLine: slice.endLine,
        chunkIndex: i,
        totalChunks: slices.length,
        content: slice.content,
        contentHash,
      });
    }
    return chunks;
  }

  for (const sym of indexableSymbols) {
    const parentSymbolName = sym.parentId ? (symbolNameById.get(sym.parentId) ?? null) : null;
    const symbolText = sliceLineRange(lines, sym.location.start.line, sym.location.end.line);
    const leadingComments = extractLeadingCommentLines(lines, sym.location.start.line);
    const combinedText = leadingComments ? `${leadingComments}\n${symbolText}` : symbolText;
    const commentLineCount = leadingComments ? splitSourceLines(leadingComments).length : 0;
    const effectiveStartLine = Math.max(1, sym.location.start.line - commentLineCount);

    const blockLines = splitSourceLines(combinedText);
    const slices = splitLinesWithOverlap(
      blockLines,
      effectiveStartLine,
      maxChunkChars,
      overlapChars,
    );

    for (let i = 0; i < slices.length; i += 1) {
      const slice = slices[i];
      if (!slice) continue;
      const contentHash = computeChunkContentHash(slice.content);
      chunks.push({
        chunkId: createStableChunkId(input.relativePath, sym.id, i, contentHash),
        repositoryId: input.repositoryId,
        fileId: input.fileId,
        symbolId: sym.id,
        relativePath: input.relativePath,
        symbolName: sym.name,
        symbolType: sym.kind,
        parentSymbolName,
        startLine: slice.startLine,
        endLine: slice.endLine,
        chunkIndex: i,
        totalChunks: slices.length,
        content: slice.content,
        contentHash,
      });
    }
  }

  return chunks;
}

function shouldChunkSymbol(symbol: ExtractedSymbol): boolean {
  if (INDEXABLE_SYMBOL_KINDS.has(symbol.kind)) {
    return true;
  }
  return symbol.kind === 'variable' && symbol.parentId === null && symbol.isExported;
}
