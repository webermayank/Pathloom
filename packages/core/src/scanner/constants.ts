export const DEFAULT_SUPPORTED_EXTENSIONS: readonly string[] = [
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
];

export const DEFAULT_MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

export const DEFAULT_SCAN_CONCURRENCY = 16;

export const BINARY_DETECTION_SAMPLE_BYTES = 8192;

export const ALWAYS_IGNORED_DIRECTORIES: ReadonlySet<string> = new Set(['.git', '.pathloom']);

export const DEFAULT_IGNORED_PATTERNS: readonly string[] = [
  'node_modules/',
  '.git/',
  '.pathloom/',
  '.next/',
  'dist/',
  'build/',
  'coverage/',
  'vendor/',
  '.turbo/',
  '*.log',
  '*.tmp',
  '*.temp',
  '*.swp',
  '*.swo',
  '*.tsbuildinfo',
  '*.min.js',
  '*.min.mjs',
  '*.min.cjs',
  '*.map',
  '.env',
  '.env.*',
  '*.pem',
  '*.key',
  '*.p12',
  '*.pfx',
];
