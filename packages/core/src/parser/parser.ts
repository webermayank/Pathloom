import { readFile } from 'node:fs/promises';
import { scanRepository } from '../scanner/scanner.js';
import { collectSyntaxDiagnostics } from './ast-utils.js';
import { extractCalls } from './call-extractor.js';
import { extractImportsAndExports } from './import-export-extractor.js';
import { loadTsConfigPaths, type TsConfigPaths } from './module-resolver.js';
import { extractSymbolsAndRelationships } from './symbol-extractor.js';
import { createParserForLanguage, detectLanguageFromPath } from './tree-sitter-runtime.js';
import type {
  ParseDiagnostic,
  ParsedFileResult,
  ParseOptions,
  ParseRepositoryResult,
  SupportedLanguage,
} from './types.js';

export interface ParseSourceFileInput {
  readonly filePath: string;
  readonly absolutePath: string;
  readonly source: string;
  readonly language?: SupportedLanguage;
  readonly knownFilePaths?: ReadonlySet<string>;
  readonly tsConfigPaths?: TsConfigPaths | null;
}

export async function parseSourceText(input: ParseSourceFileInput): Promise<ParsedFileResult> {
  const language = input.language ?? detectLanguageFromPath(input.filePath) ?? 'typescript';
  const knownFilePaths = input.knownFilePaths ?? new Set<string>();
  const tsConfigPaths = input.tsConfigPaths ?? null;

  if (input.source.length === 0) {
    return {
      filePath: input.filePath,
      absolutePath: input.absolutePath,
      language,
      hasSyntaxErrors: false,
      symbols: [],
      imports: [],
      exports: [],
      calls: [],
      relationships: [],
      diagnostics: [],
    };
  }

  const parser = await createParserForLanguage(language);
  const tree = parser.parse(input.source);

  try {
    const rootNode = tree.rootNode;
    const diagnostics = collectSyntaxDiagnostics(rootNode, input.filePath);
    const hasSyntaxErrors = rootNode.hasError;

    const { imports, exports, exportedLocalNames } = extractImportsAndExports(
      rootNode,
      input.filePath,
      knownFilePaths,
      tsConfigPaths,
    );

    const { symbols, relationships } = extractSymbolsAndRelationships(
      rootNode,
      input.filePath,
      exportedLocalNames,
    );

    const calls = extractCalls(rootNode, input.filePath, symbols);

    return {
      filePath: input.filePath,
      absolutePath: input.absolutePath,
      language,
      hasSyntaxErrors,
      symbols,
      imports,
      exports,
      calls,
      relationships,
      diagnostics,
    };
  } finally {
    tree.delete();
    parser.delete();
  }
}

export async function parseRepository(
  targetPath: string,
  options: ParseOptions = {},
): Promise<ParseRepositoryResult> {
  const startTime = performance.now();

  const scanResult = await scanRepository(targetPath, options.scanOptions);
  const knownFilePaths = new Set(scanResult.files.map((file) => file.relativePath));
  const tsConfigPaths = loadTsConfigPaths(scanResult.summary.repositoryRoot);

  const parsedFiles: ParsedFileResult[] = [];
  const allDiagnostics: ParseDiagnostic[] = scanResult.warnings.map((warning) => ({
    filePath: warning.path,
    severity: 'warning',
    message: warning.message,
    location: null,
  }));

  for (let i = 0; i < scanResult.files.length; i += 1) {
    const file = scanResult.files[i];
    if (!file) {
      continue;
    }

    const language = detectLanguageFromPath(file.relativePath);
    if (!language) {
      allDiagnostics.push({
        filePath: file.relativePath,
        severity: 'warning',
        message: `Unsupported file extension for parsing: ${file.extension}`,
        location: null,
      });
      continue;
    }

    try {
      const source = file.isEmpty ? '' : await readFile(file.absolutePath, 'utf8');
      const parsed = await parseSourceText({
        filePath: file.relativePath,
        absolutePath: file.absolutePath,
        source,
        language,
        knownFilePaths,
        tsConfigPaths,
      });

      parsedFiles.push(parsed);
      allDiagnostics.push(...parsed.diagnostics);
    } catch (error: unknown) {
      allDiagnostics.push({
        filePath: file.relativePath,
        severity: 'error',
        message: `Failed to parse file ${file.relativePath}: ${error instanceof Error ? error.message : String(error)}`,
        location: null,
      });
    }

    if (options.onProgress) {
      options.onProgress({
        parsedFiles: i + 1,
        totalFiles: scanResult.files.length,
        currentFile: file.relativePath,
      });
    }
  }

  let filesWithSyntaxErrors = 0;
  let totalSymbols = 0;
  let functionsAndMethodsCount = 0;
  let classesAndInterfacesCount = 0;
  let importsCount = 0;
  let exportsCount = 0;
  let callsCount = 0;
  let relationshipsCount = 0;
  let resolvedImportsCount = 0;
  let unresolvedImportsCount = 0;

  for (const file of parsedFiles) {
    if (file.hasSyntaxErrors) {
      filesWithSyntaxErrors += 1;
    }
    totalSymbols += file.symbols.length;
    for (const sym of file.symbols) {
      if (
        sym.kind === 'function' ||
        sym.kind === 'arrow_function' ||
        sym.kind === 'method' ||
        sym.kind === 'constructor'
      ) {
        functionsAndMethodsCount += 1;
      } else if (sym.kind === 'class' || sym.kind === 'interface') {
        classesAndInterfacesCount += 1;
      }
    }
    importsCount += file.imports.length;
    for (const imp of file.imports) {
      if (imp.resolution.status === 'resolved') {
        resolvedImportsCount += 1;
      } else if (imp.resolution.status === 'unresolved') {
        unresolvedImportsCount += 1;
      }
    }
    exportsCount += file.exports.length;
    callsCount += file.calls.length;
    relationshipsCount += file.relationships.length;
  }

  const durationMs = Math.round((performance.now() - startTime) * 100) / 100;

  return {
    summary: {
      repositoryRoot: scanResult.summary.repositoryRoot,
      filesDiscovered: scanResult.summary.filesDiscovered,
      filesParsed: parsedFiles.length,
      filesWithSyntaxErrors,
      totalSymbols,
      functionsAndMethodsCount,
      classesAndInterfacesCount,
      importsCount,
      exportsCount,
      callsCount,
      relationshipsCount,
      resolvedImportsCount,
      unresolvedImportsCount,
      diagnosticsCount: allDiagnostics.length,
      durationMs,
    },
    files: parsedFiles,
    diagnostics: allDiagnostics,
  };
}
