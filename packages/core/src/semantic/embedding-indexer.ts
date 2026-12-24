import { existsSync, realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PathloomError } from '@pathloom/shared';
import { chunkSourceFile } from '../chunking/code-chunker.js';
import type { CodeChunk } from '../chunking/chunk.types.js';
import { EmbeddingError } from '../embeddings/embedding-errors.js';
import { createEmbeddingProvider } from '../embeddings/embedding-provider.js';
import { DEFAULT_EMBEDDING_BATCH_SIZE } from '../embeddings/model-info.js';
import type { ExtractedSymbol, SymbolKind } from '../parser/types.js';
import { PathloomDatabase } from '../storage/database.js';
import type { FileRecord, SymbolRecord } from '../storage/storage.types.js';
import { LanceVectorStore } from '../vector-store/lance-store.js';
import { resolveVectorsDir } from '../vector-store/vector-schema.js';
import type { VectorRecord } from '../vector-store/vector.types.js';
import type {
  EmbeddingsBuildOptions,
  EmbeddingsBuildResult,
  EmbeddingsStats,
} from './semantic.types.js';

export async function buildRepositoryEmbeddings(
  targetPath: string,
  options: EmbeddingsBuildOptions = {},
): Promise<EmbeddingsBuildResult> {
  const startTime = performance.now();
  const repositoryRoot = resolveRepoRoot(targetPath);
  const db = PathloomDatabase.openExisting({ repositoryRoot });

  const provider = options.provider ?? createEmbeddingProvider(options.embeddingConfig);
  const batchSize = options.embeddingConfig?.batchSize ?? DEFAULT_EMBEDDING_BATCH_SIZE;
  const isRebuild = Boolean(options.rebuild);

  let vectorStore: LanceVectorStore | null = null;

  try {
    const repository = db.repositories.findByRootPath(repositoryRoot);
    if (!repository) {
      throw new PathloomError(
        'No Pathloom index found.\nRun `pathloom index .` before building embeddings.',
        'REPOSITORY_NOT_INDEXED',
      );
    }

    const modelInfo = await provider.getModelInfo();
    const existingMeta = db.vectors.getMetadata(repository.id);

    if (
      !isRebuild &&
      existingMeta &&
      (existingMeta.model !== modelInfo.model || existingMeta.dimensions !== modelInfo.dimensions)
    ) {
      throw new EmbeddingError(
        `Vector index model mismatch: index uses "${existingMeta.model}" (${existingMeta.dimensions}d), but configured model is "${modelInfo.model}" (${modelInfo.dimensions}d). Run "pathloom embeddings rebuild ." to rebuild incompatible vectors.`,
        'EMBEDDING_MODEL_MISMATCH',
      );
    }

    vectorStore = await LanceVectorStore.open(repositoryRoot);

    if (isRebuild) {
      await vectorStore.dropTable();
      db.vectors.deleteStatesByRepositoryId(repository.id);
      db.vectors.deleteMetadata(repository.id);
    }

    const files = db.files.findByRepositoryId(repository.id);
    const allSymbols = db.symbols.findByRepositoryId(repository.id);
    const symbolsByFileId = groupSymbolsByFileId(allSymbols);

    const existingStates = new Map(
      db.vectors.findStatesByRepositoryId(repository.id).map((s) => [s.fileId, s]),
    );

    const filesToProcess: FileRecord[] = [];
    let skippedUnchangedFiles = 0;

    for (const file of files) {
      const state = existingStates.get(file.id);
      if (
        !isRebuild &&
        state &&
        state.status === 'completed' &&
        state.contentHash === file.contentHash &&
        state.model === modelInfo.model
      ) {
        skippedUnchangedFiles += 1;
        continue;
      }
      filesToProcess.push(file);
    }

    let embeddedFiles = 0;
    let failedFiles = 0;
    let embeddingGenerationMs = 0;
    let vectorIndexingMs = 0;

    for (let i = 0; i < filesToProcess.length; i += 1) {
      const file = filesToProcess[i];
      if (!file) continue;

      const now = new Date().toISOString();
      db.vectors.upsertFileState({
        fileId: file.id,
        repositoryId: repository.id,
        contentHash: file.contentHash,
        model: modelInfo.model,
        status: 'pending',
        chunkCount: 0,
        lastError: null,
        updatedAt: now,
      });

      try {
        const source = file.sizeBytes === 0 ? '' : await readFile(file.absolutePath, 'utf8');
        const fileSymbols = (symbolsByFileId.get(file.id) ?? []).map((s) =>
          toExtractedSymbol(s, file.relativePath),
        );

        const chunks = chunkSourceFile({
          repositoryId: repository.id,
          fileId: file.id,
          relativePath: file.relativePath,
          source,
          symbols: fileSymbols,
          ...(options.chunkingOptions ? { options: options.chunkingOptions } : {}),
        });

        await vectorStore.deleteByFileIds(repository.id, [file.id]);

        if (chunks.length > 0) {
          const genStart = performance.now();
          const vectorRecords = await generateVectorRecordsForChunks(
            chunks,
            modelInfo.model,
            batchSize,
            (texts) => provider.embedDocuments(texts),
          );
          embeddingGenerationMs += performance.now() - genStart;

          const idxStart = performance.now();
          await vectorStore.upsertRecords(vectorRecords, modelInfo.dimensions);
          vectorIndexingMs += performance.now() - idxStart;
        }

        db.vectors.upsertFileState({
          fileId: file.id,
          repositoryId: repository.id,
          contentHash: file.contentHash,
          model: modelInfo.model,
          status: 'completed',
          chunkCount: chunks.length,
          lastError: null,
          updatedAt: new Date().toISOString(),
        });
        embeddedFiles += 1;
      } catch (error: unknown) {
        failedFiles += 1;
        const message = error instanceof Error ? error.message : String(error);
        db.vectors.upsertFileState({
          fileId: file.id,
          repositoryId: repository.id,
          contentHash: file.contentHash,
          model: modelInfo.model,
          status: 'failed',
          chunkCount: 0,
          lastError: message,
          updatedAt: new Date().toISOString(),
        });

        if (
          error instanceof EmbeddingError &&
          (error.code === 'EMBEDDING_SERVICE_UNAVAILABLE' ||
            error.code === 'EMBEDDING_MODEL_NOT_FOUND' ||
            error.code === 'EMBEDDING_TIMEOUT')
        ) {
          throw error;
        }
      }

      if (options.onProgress) {
        options.onProgress({
          processedFiles: i + 1,
          totalFiles: filesToProcess.length,
          currentFile: file.relativePath,
        });
      }
    }

    db.vectors.upsertMetadata({
      repositoryId: repository.id,
      provider: modelInfo.provider,
      model: modelInfo.model,
      dimensions: modelInfo.dimensions,
      updatedAt: new Date().toISOString(),
    });

    const totalChunksStored = await vectorStore.countByRepositoryId(repository.id);
    const durationMs = Math.round((performance.now() - startTime) * 100) / 100;

    return {
      repositoryRoot,
      vectorsDir: vectorStore.vectorsDir,
      provider: modelInfo.provider,
      model: modelInfo.model,
      dimensions: modelInfo.dimensions,
      totalFiles: files.length,
      embeddedFiles,
      skippedUnchangedFiles,
      failedFiles,
      totalChunksStored,
      embeddingGenerationMs: Math.round(embeddingGenerationMs * 100) / 100,
      vectorIndexingMs: Math.round(vectorIndexingMs * 100) / 100,
      durationMs,
      isRebuild,
    };
  } finally {
    vectorStore?.close();
    db.close();
  }
}

export async function getRepositoryEmbeddingStats(targetPath: string): Promise<EmbeddingsStats> {
  const repositoryRoot = resolveRepoRoot(targetPath);
  const db = PathloomDatabase.openExisting({ repositoryRoot });
  const vectorsDir = resolveVectorsDir(repositoryRoot);

  try {
    const repository = db.repositories.findByRootPath(repositoryRoot);
    if (!repository) {
      throw new PathloomError(
        'No Pathloom index found.\nRun `pathloom index .` first.',
        'REPOSITORY_NOT_INDEXED',
      );
    }

    const meta = db.vectors.getMetadata(repository.id);
    const states = db.vectors.findStatesByRepositoryId(repository.id);

    let completedFiles = 0;
    let pendingFiles = 0;
    let failedFiles = 0;
    for (const state of states) {
      if (state.status === 'completed') completedFiles += 1;
      else if (state.status === 'pending') pendingFiles += 1;
      else if (state.status === 'failed') failedFiles += 1;
    }

    let totalVectors = 0;
    if (existsSync(vectorsDir)) {
      const store = await LanceVectorStore.openExisting(repositoryRoot);
      try {
        totalVectors = await store.countByRepositoryId(repository.id);
      } finally {
        store.close();
      }
    }

    return {
      repositoryRoot,
      vectorsDir,
      initialized: meta !== null,
      provider: meta?.provider ?? null,
      model: meta?.model ?? null,
      dimensions: meta?.dimensions ?? null,
      totalVectors,
      completedFiles,
      pendingFiles,
      failedFiles,
      updatedAt: meta?.updatedAt ?? null,
    };
  } finally {
    db.close();
  }
}

async function generateVectorRecordsForChunks(
  chunks: readonly CodeChunk[],
  model: string,
  batchSize: number,
  embedFn: (texts: readonly string[]) => Promise<number[][]>,
): Promise<VectorRecord[]> {
  // Deduplicate embedding computation by contentHash while preserving all chunk provenance
  const uniqueTextByHash = new Map<string, string>();
  for (const chunk of chunks) {
    if (!uniqueTextByHash.has(chunk.contentHash)) {
      uniqueTextByHash.set(chunk.contentHash, chunk.content);
    }
  }

  const uniqueEntries = [...uniqueTextByHash.entries()];
  const vectorByHash = new Map<string, number[]>();

  for (let i = 0; i < uniqueEntries.length; i += batchSize) {
    const batch = uniqueEntries.slice(i, i + batchSize);
    const texts = batch.map(([, text]) => text);
    const vectors = await embedFn(texts);
    for (let j = 0; j < batch.length; j += 1) {
      const hash = batch[j]?.[0];
      const vec = vectors[j];
      if (hash && vec) {
        vectorByHash.set(hash, vec);
      }
    }
  }

  return chunks.map((chunk) => {
    const vec = vectorByHash.get(chunk.contentHash);
    if (!vec) {
      throw new EmbeddingError(
        `Missing embedding vector for chunk "${chunk.chunkId}".`,
        'EMBEDDING_INVALID_RESPONSE',
      );
    }

    return {
      chunk_id: chunk.chunkId,
      repository_id: chunk.repositoryId,
      file_id: chunk.fileId,
      symbol_id: chunk.symbolId ?? '',
      relative_path: chunk.relativePath,
      file_name: path.posix.basename(chunk.relativePath),
      symbol_name: chunk.symbolName,
      symbol_type: chunk.symbolType,
      parent_symbol_name: chunk.parentSymbolName ?? '',
      start_line: chunk.startLine,
      end_line: chunk.endLine,
      content: chunk.content,
      content_hash: chunk.contentHash,
      model,
      vector: vec,
    };
  });
}

function groupSymbolsByFileId(symbols: readonly SymbolRecord[]): Map<number, SymbolRecord[]> {
  const map = new Map<number, SymbolRecord[]>();
  for (const sym of symbols) {
    let list = map.get(sym.fileId);
    if (!list) {
      list = [];
      map.set(sym.fileId, list);
    }
    list.push(sym);
  }
  return map;
}

function toExtractedSymbol(record: SymbolRecord, filePath: string): ExtractedSymbol {
  return {
    id: record.stableId,
    kind: record.kind as SymbolKind,
    name: record.name,
    filePath,
    location: {
      start: { line: record.startLine, column: record.startColumn },
      end: { line: record.endLine, column: record.endColumn },
    },
    parentId: record.parentSymbolId,
    isExported: record.isExported,
  };
}

function resolveRepoRoot(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  try {
    return realpathSync.native(resolved);
  } catch {
    return resolved;
  }
}
