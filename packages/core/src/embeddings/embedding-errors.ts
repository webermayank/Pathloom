import { PathloomError } from '@pathloom/shared';

export type EmbeddingErrorCode =
  | 'EMBEDDING_SERVICE_UNAVAILABLE'
  | 'EMBEDDING_MODEL_NOT_FOUND'
  | 'EMBEDDING_TIMEOUT'
  | 'EMBEDDING_INVALID_RESPONSE'
  | 'EMBEDDING_DIMENSION_MISMATCH'
  | 'EMBEDDING_INVALID_INPUT'
  | 'EMBEDDING_MODEL_MISMATCH';

export class EmbeddingError extends PathloomError {
  constructor(message: string, code: EmbeddingErrorCode, options?: ErrorOptions) {
    super(message, code, options);
    this.name = 'EmbeddingError';
  }
}
