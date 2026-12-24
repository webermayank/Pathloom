export {
  BINARY_DETECTION_SAMPLE_BYTES,
  DEFAULT_IGNORED_PATTERNS,
  DEFAULT_MAX_FILE_SIZE_BYTES,
  DEFAULT_SCAN_CONCURRENCY,
  DEFAULT_SUPPORTED_EXTENSIONS,
} from './constants.js';
export { IgnoreManager, toPosixPath } from './ignore.js';
export { scanRepository } from './scanner.js';
export type {
  ScannedFileMetadata,
  ScanOptions,
  ScanProgress,
  ScanResult,
  ScanSummary,
  ScanWarning,
  ScanWarningCode,
} from './types.js';
