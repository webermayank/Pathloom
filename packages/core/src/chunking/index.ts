export {
  DEFAULT_CHUNK_OVERLAP_CHARS,
  DEFAULT_MAX_CHUNK_CHARS,
  type ChunkingOptions,
  type CodeChunk,
} from './chunk.types.js';
export {
  computeChunkContentHash,
  createStableChunkId,
  splitLinesWithOverlap,
  type LineChunkSlice,
} from './chunk-utils.js';
export { chunkSourceFile, type ChunkSourceFileInput } from './code-chunker.js';
