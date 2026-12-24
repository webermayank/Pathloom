export class PathloomError extends Error {
  readonly code: string;

  constructor(message: string, code: string = 'PATHLOOM_ERROR', options?: ErrorOptions) {
    super(message, options);
    this.name = 'PathloomError';
    this.code = code;
  }
}
