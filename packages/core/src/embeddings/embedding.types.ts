export type EmbeddingProviderName = 'ollama';

export interface EmbeddingModelInfo {
  readonly provider: EmbeddingProviderName;
  readonly model: string;
  readonly dimensions: number;
  readonly baseUrl: string;
}

export interface EmbeddingConfig {
  readonly provider: EmbeddingProviderName;
  readonly model: string;
  readonly baseUrl: string;
  readonly timeoutMs: number;
  readonly batchSize: number;
}

export interface EmbeddingProvider {
  embedDocuments(texts: readonly string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
  getModelInfo(): Promise<EmbeddingModelInfo>;
}
