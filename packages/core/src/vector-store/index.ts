export { LanceVectorStore } from './lance-store.js';
export {
  VECTORS_DIR_NAME,
  VECTOR_TABLE_NAME,
  buildLanceWhereClause,
  resolveVectorsDir,
  validateVectorRecords,
} from './vector-schema.js';
export type { VectorRecord, VectorSearchFilter, VectorSearchHit } from './vector.types.js';
