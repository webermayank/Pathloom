import type { ChunkingOptions } from '../chunking/chunk.types.js';
import type { EmbeddingProvider } from '../embeddings/embedding.types.js';
import type { EmbeddingConfigOverrides } from '../embeddings/model-info.js';

export interface EmbeddingsProgress {
  readonly processedFiles: number;
  readonly totalFiles: number;
  readonly currentFile: string;
}

export interface EmbeddingsBuildOptions {
  readonly rebuild?: boolean;
  readonly provider?: EmbeddingProvider;
  readonly embeddingConfig?: EmbeddingConfigOverrides;
  readonly chunkingOptions?: ChunkingOptions;
  readonly onProgress?: (progress: EmbeddingsProgress) => void;
}

export interface EmbeddingsBuildResult {
  readonly repositoryRoot: string;
  readonly vectorsDir: string;
  readonly provider: string;
  readonly model: string;
  readonly dimensions: number;
  readonly totalFiles: number;
  readonly embeddedFiles: number;
  readonly skippedUnchangedFiles: number;
  readonly failedFiles: number;
  readonly totalChunksStored: number;
  readonly embeddingGenerationMs: number;
  readonly vectorIndexingMs: number;
  readonly durationMs: number;
  readonly isRebuild: boolean;
}

export interface EmbeddingsStats {
  readonly repositoryRoot: string;
  readonly vectorsDir: string;
  readonly initialized: boolean;
  readonly provider: string | null;
  readonly model: string | null;
  readonly dimensions: number | null;
  readonly totalVectors: number;
  readonly completedFiles: number;
  readonly pendingFiles: number;
  readonly failedFiles: number;
  readonly updatedAt: string | null;
}

export interface SemanticSearchOptions {
  readonly limit?: number;
  readonly symbolType?: string;
  readonly pathPattern?: string;
  readonly filePattern?: string;
  readonly provider?: EmbeddingProvider;
  readonly embeddingConfig?: EmbeddingConfigOverrides;
}

export interface SemanticSearchResultItem {
  readonly chunkId: string;
  readonly symbolId: string | null;
  readonly symbolName: string;
  readonly symbolType: string;
  readonly parentSymbolName: string | null;
  readonly filePath: string;
  readonly fileName: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly distance: number;
  readonly similarityScore: number;
  readonly model: string;
  readonly snippet: string;
}

export interface SemanticSearchResponse {
  readonly repositoryRoot: string;
  readonly query: string;
  readonly model: string;
  readonly dimensions: number;
  readonly scoreType: 'similarity_from_l2_distance';
  readonly totalReturned: number;
  readonly durationMs: number;
  readonly results: readonly SemanticSearchResultItem[];
}
