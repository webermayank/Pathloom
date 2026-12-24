export interface VectorRecord {
  readonly chunk_id: string;
  readonly repository_id: number;
  readonly file_id: number;
  readonly symbol_id: string;
  readonly relative_path: string;
  readonly file_name: string;
  readonly symbol_name: string;
  readonly symbol_type: string;
  readonly parent_symbol_name: string;
  readonly start_line: number;
  readonly end_line: number;
  readonly content: string;
  readonly content_hash: string;
  readonly model: string;
  readonly vector: readonly number[];
}

export interface VectorSearchFilter {
  readonly repositoryId: number;
  readonly symbolType?: string;
  readonly pathPattern?: string;
  readonly filePattern?: string;
}

export interface VectorSearchHit {
  readonly record: VectorRecord;
  /** Raw L2 squared distance returned by LanceDB. Lower means closer. */
  readonly distance: number;
  /** Deterministic similarity derived as 1 / (1 + max(0, distance)). */
  readonly similarityScore: number;
}
