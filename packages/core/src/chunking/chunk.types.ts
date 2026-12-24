export const DEFAULT_MAX_CHUNK_CHARS = 2000;
export const DEFAULT_CHUNK_OVERLAP_CHARS = 200;

export interface ChunkingOptions {
  /** Character-based maximum chunk size (not token-based). */
  readonly maxChunkChars?: number;
  /** Character-based overlap between consecutive chunks of a large block. */
  readonly overlapChars?: number;
}

export interface CodeChunk {
  readonly chunkId: string;
  readonly repositoryId: number;
  readonly fileId: number;
  readonly symbolId: string | null;
  readonly relativePath: string;
  readonly symbolName: string;
  readonly symbolType: string;
  readonly parentSymbolName: string | null;
  readonly startLine: number;
  readonly endLine: number;
  readonly chunkIndex: number;
  readonly totalChunks: number;
  readonly content: string;
  readonly contentHash: string;
}
