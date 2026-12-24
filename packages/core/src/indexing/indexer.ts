import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { loadTsConfigPaths } from '../parser/module-resolver.js';
import { parseSourceText } from '../parser/parser.js';
import { detectLanguageFromPath } from '../parser/tree-sitter-runtime.js';
import type { ParsedFileResult } from '../parser/types.js';
import { scanRepository } from '../scanner/scanner.js';
import type { ScannedFileMetadata } from '../scanner/types.js';
import { buildSearchDocumentsForFile } from '../search/search-indexer.js';
import { PathloomDatabase } from '../storage/database.js';
import { LanceVectorStore } from '../vector-store/lance-store.js';
import { resolveVectorsDir } from '../vector-store/vector-schema.js';
import type {
  DiagnosticInsertInput,
  ExportInsertInput,
  ImportInsertInput,
  ParseStatus,
  ReferenceInsertInput,
  SymbolInsertInput,
} from '../storage/storage.types.js';
import { detectIncrementalChanges } from './change-detector.js';
import type { IndexOptions, IndexResult } from './index.types.js';
import { resolveReferencesForRepository } from './reference-resolver.js';

interface PreparedFilePersistence {
  readonly scanned: ScannedFileMetadata;
  readonly source: string | null;
  readonly language: string;
  readonly parseStatus: ParseStatus;
  readonly lastError: string | null;
  readonly parsed: ParsedFileResult | null;
  readonly extraDiagnostics: readonly DiagnosticInsertInput[];
}

export async function indexRepository(
  targetPath: string,
  options: IndexOptions = {},
): Promise<IndexResult> {
  const startTime = performance.now();

  const scanResult = await scanRepository(targetPath, options.scanOptions);
  const repositoryRoot = scanResult.summary.repositoryRoot;
  const knownFilePaths = new Set(scanResult.files.map((file) => file.relativePath));
  const tsConfigPaths = loadTsConfigPaths(repositoryRoot);

  const db = PathloomDatabase.open({
    repositoryRoot,
    ...(options.busyTimeoutMs !== undefined ? { busyTimeoutMs: options.busyTimeoutMs } : {}),
  });

  try {
    const existingRepo = db.repositories.findByRootPath(repositoryRoot);
    const isInitialIndex = existingRepo === null || existingRepo.lastIndexedAt === null;
    const storedFiles = existingRepo ? db.files.findByRepositoryId(existingRepo.id) : [];

    const changes = detectIncrementalChanges(scanResult.files, storedFiles, Boolean(options.force));

    const filesToParse: ScannedFileMetadata[] = [
      ...changes.newFiles,
      ...changes.modifiedFiles.map((entry) => entry.file),
    ];

    const scannedByRelPath = new Map<string, ScannedFileMetadata>();
    for (const f of scanResult.files) {
      scannedByRelPath.set(f.relativePath, f);
    }

    const unchangedMissingSearch = changes.unchangedFiles
      .filter((stored) => !db.searchDocuments.hasDocumentsForFile(stored.id))
      .map((stored) => scannedByRelPath.get(stored.relativePath))
      .filter((f): f is ScannedFileMetadata => f !== undefined);

    const preparedBackfill: PreparedFilePersistence[] = [];
    for (const scanned of unchangedMissingSearch) {
      preparedBackfill.push(await parseScannedFile(scanned, knownFilePaths, tsConfigPaths));
    }

    const preparedFiles: PreparedFilePersistence[] = [];
    let filesParsed = 0;
    let filesWithErrors = 0;

    for (let i = 0; i < filesToParse.length; i += 1) {
      const scanned = filesToParse[i];
      if (!scanned) {
        continue;
      }

      const prepared = await parseScannedFile(scanned, knownFilePaths, tsConfigPaths);
      preparedFiles.push(prepared);

      if (prepared.parseStatus === 'parsed') {
        filesParsed += 1;
      } else {
        filesWithErrors += 1;
      }

      if (options.onProgress) {
        options.onProgress({
          indexedFiles: i + 1,
          totalToParse: filesToParse.length,
          currentFile: scanned.relativePath,
        });
      }
    }

    const indexedAt = new Date().toISOString();
    const repoName = path.basename(repositoryRoot) || repositoryRoot;

    const counts = db.runInTransaction(() => {
      const repoRecord = db.repositories.upsertRepository(
        repositoryRoot,
        repoName,
        db.schemaVersion,
      );

      db.files.deleteByIds(changes.deletedFiles.map((file) => file.id));

      db.diagnostics.clearRepositoryLevelDiagnostics();
      const scanDiagnostics: DiagnosticInsertInput[] = scanResult.warnings.map((warning) => ({
        fileId: null,
        severity: 'warning',
        diagnosticCode: warning.code,
        message: `${warning.path}: ${warning.message}`,
        startLine: null,
        startColumn: null,
        endLine: null,
        endColumn: null,
        createdAt: indexedAt,
      }));
      db.diagnostics.insertMany(scanDiagnostics);

      for (const item of preparedFiles) {
        const fileRecord = db.files.upsertFile({
          repositoryId: repoRecord.id,
          relativePath: item.scanned.relativePath,
          absolutePath: item.scanned.absolutePath,
          extension: item.scanned.extension,
          language: item.language,
          sizeBytes: item.scanned.sizeBytes,
          lineCount: item.scanned.lineCount,
          contentHash: item.scanned.sha256,
          indexedAt,
          parseStatus: item.parseStatus,
          lastError: item.lastError,
        });

        if (item.parsed) {
          db.symbols.replaceForFile(fileRecord.id, mapSymbols(fileRecord.id, item.parsed));
          db.imports.replaceForFile(fileRecord.id, mapImports(fileRecord.id, item.parsed));
          db.exports.replaceForFile(fileRecord.id, mapExports(fileRecord.id, item.parsed));
          db.references.replaceForFile(fileRecord.id, mapReferences(fileRecord.id, item.parsed));
          db.diagnostics.replaceForFile(fileRecord.id, [
            ...mapDiagnostics(fileRecord.id, item.parsed, indexedAt),
            ...item.extraDiagnostics,
          ]);
          if (item.source !== null) {
            db.searchDocuments.replaceForFile(
              fileRecord.id,
              buildSearchDocumentsForFile({
                repositoryId: repoRecord.id,
                fileId: fileRecord.id,
                relativePath: item.scanned.relativePath,
                source: item.source,
                parsed: item.parsed,
              }),
            );
          }
        } else {
          db.symbols.replaceForFile(fileRecord.id, []);
          db.imports.replaceForFile(fileRecord.id, []);
          db.exports.replaceForFile(fileRecord.id, []);
          db.references.replaceForFile(fileRecord.id, []);
          db.searchDocuments.replaceForFile(fileRecord.id, []);
          db.diagnostics.replaceForFile(
            fileRecord.id,
            item.extraDiagnostics.map((d) => ({ ...d, fileId: fileRecord.id })),
          );
        }
      }

      for (const backfill of preparedBackfill) {
        const stored = changes.unchangedFiles.find(
          (f) => f.relativePath === backfill.scanned.relativePath,
        );
        if (stored && backfill.source !== null) {
          db.searchDocuments.replaceForFile(
            stored.id,
            buildSearchDocumentsForFile({
              repositoryId: repoRecord.id,
              fileId: stored.id,
              relativePath: backfill.scanned.relativePath,
              source: backfill.source,
              parsed: backfill.parsed,
            }),
          );
        }
      }

      resolveReferencesForRepository(db, repoRecord.id);
      db.repositories.updateLastIndexedAt(repoRecord.id, indexedAt, db.schemaVersion);

      return {
        repositoryId: repoRecord.id,
        symbolsPersisted: db.symbols.countByRepositoryId(repoRecord.id),
        importsPersisted: db.imports.countByRepositoryId(repoRecord.id),
        exportsPersisted: db.exports.countByRepositoryId(repoRecord.id),
        referencesPersisted: db.references.countByRepositoryId(repoRecord.id),
        diagnosticsPersisted: db.diagnostics.countByRepositoryId(repoRecord.id),
        searchDocumentsPersisted: db.searchDocuments.countByRepositoryId(repoRecord.id),
      };
    });

    if (changes.deletedFiles.length > 0 && existsSync(resolveVectorsDir(repositoryRoot))) {
      const vectorStore = await LanceVectorStore.openExisting(repositoryRoot);
      try {
        await vectorStore.deleteByFileIds(
          counts.repositoryId,
          changes.deletedFiles.map((f) => f.id),
        );
      } finally {
        vectorStore.close();
      }
    }

    const durationMs = Math.round((performance.now() - startTime) * 100) / 100;

    return {
      summary: {
        repositoryRoot,
        databasePath: db.paths.dbPath,
        isInitialIndex,
        schemaVersion: db.schemaVersion,
        totalDiscoveredFiles: scanResult.summary.filesDiscovered,
        supportedSourceFiles: scanResult.files.length,
        newFiles: changes.newFiles.length,
        modifiedFiles: changes.modifiedFiles.length,
        unchangedFiles: changes.unchangedFiles.length,
        deletedFiles: changes.deletedFiles.length,
        filesParsed,
        filesWithErrors,
        symbolsPersisted: counts.symbolsPersisted,
        importsPersisted: counts.importsPersisted,
        exportsPersisted: counts.exportsPersisted,
        referencesPersisted: counts.referencesPersisted,
        diagnosticsPersisted: counts.diagnosticsPersisted,
        searchDocumentsPersisted: counts.searchDocumentsPersisted,
        durationMs,
      },
    };
  } finally {
    db.close();
  }
}

async function parseScannedFile(
  scanned: ScannedFileMetadata,
  knownFilePaths: ReadonlySet<string>,
  tsConfigPaths: ReturnType<typeof loadTsConfigPaths>,
): Promise<PreparedFilePersistence> {
  const language = detectLanguageFromPath(scanned.relativePath) ?? 'typescript';
  const now = new Date().toISOString();

  try {
    const source = scanned.isEmpty ? '' : await readFile(scanned.absolutePath, 'utf8');
    const parsed = await parseSourceText({
      filePath: scanned.relativePath,
      absolutePath: scanned.absolutePath,
      source,
      language,
      knownFilePaths,
      tsConfigPaths,
    });

    if (parsed.hasSyntaxErrors) {
      const firstError = parsed.diagnostics[0]?.message ?? 'Syntax error detected during parsing';
      return {
        scanned,
        source,
        language: parsed.language,
        parseStatus: 'syntax_error',
        lastError: firstError,
        parsed,
        extraDiagnostics: [],
      };
    }

    return {
      scanned,
      source,
      language: parsed.language,
      parseStatus: 'parsed',
      lastError: null,
      parsed,
      extraDiagnostics: [],
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      scanned,
      source: null,
      language,
      parseStatus: 'read_error',
      lastError: message,
      parsed: null,
      extraDiagnostics: [
        {
          fileId: null,
          severity: 'error',
          diagnosticCode: 'FILE_PARSE_ERROR',
          message: `Failed to parse ${scanned.relativePath}: ${message}`,
          startLine: null,
          startColumn: null,
          endLine: null,
          endColumn: null,
          createdAt: now,
        },
      ],
    };
  }
}

function mapSymbols(fileId: number, parsed: ParsedFileResult): SymbolInsertInput[] {
  return parsed.symbols.map((sym) => ({
    fileId,
    stableId: sym.id,
    name: sym.name,
    kind: sym.kind,
    startLine: sym.location.start.line,
    startColumn: sym.location.start.column,
    endLine: sym.location.end.line,
    endColumn: sym.location.end.column,
    parentSymbolId: sym.parentId,
    isExported: sym.isExported,
    modifiers: null,
    sourceRange: `${sym.location.start.line}:${sym.location.start.column}-${sym.location.end.line}:${sym.location.end.column}`,
  }));
}

function mapImports(fileId: number, parsed: ParsedFileResult): ImportInsertInput[] {
  const rows: ImportInsertInput[] = [];
  for (const imp of parsed.imports) {
    if (imp.specifiers.length === 0) {
      rows.push({
        fileId,
        sourceSpecifier: imp.source,
        importKind: imp.kind,
        importedName: '',
        localName: '',
        resolvedTargetFile: imp.resolution.resolvedPath,
        resolutionStatus: imp.resolution.status,
        resolutionMethod: imp.resolution.method,
        isTypeOnly: imp.isTypeOnly,
        startLine: imp.location.start.line,
        startColumn: imp.location.start.column,
        endLine: imp.location.end.line,
        endColumn: imp.location.end.column,
      });
      continue;
    }

    for (const spec of imp.specifiers) {
      rows.push({
        fileId,
        sourceSpecifier: imp.source,
        importKind: imp.kind,
        importedName: spec.importedName,
        localName: spec.localName,
        resolvedTargetFile: imp.resolution.resolvedPath,
        resolutionStatus: imp.resolution.status,
        resolutionMethod: imp.resolution.method,
        isTypeOnly: spec.isTypeOnly,
        startLine: imp.location.start.line,
        startColumn: imp.location.start.column,
        endLine: imp.location.end.line,
        endColumn: imp.location.end.column,
      });
    }
  }
  return rows;
}

function mapExports(fileId: number, parsed: ParsedFileResult): ExportInsertInput[] {
  const rows: ExportInsertInput[] = [];
  for (const exp of parsed.exports) {
    if (exp.specifiers.length === 0) {
      rows.push({
        fileId,
        exportedName: exp.kind === 'default' ? 'default' : '',
        localName: null,
        exportKind: exp.kind,
        sourceSpecifier: exp.source,
        resolvedTargetFile: exp.resolution?.resolvedPath ?? null,
        isTypeOnly: exp.isTypeOnly,
        startLine: exp.location.start.line,
        startColumn: exp.location.start.column,
        endLine: exp.location.end.line,
        endColumn: exp.location.end.column,
      });
      continue;
    }

    for (const spec of exp.specifiers) {
      rows.push({
        fileId,
        exportedName: spec.exportedName,
        localName: spec.localName,
        exportKind: exp.kind,
        sourceSpecifier: exp.source,
        resolvedTargetFile: exp.resolution?.resolvedPath ?? null,
        isTypeOnly: spec.isTypeOnly,
        startLine: exp.location.start.line,
        startColumn: exp.location.start.column,
        endLine: exp.location.end.line,
        endColumn: exp.location.end.column,
      });
    }
  }
  return rows;
}

function mapReferences(fileId: number, parsed: ParsedFileResult): ReferenceInsertInput[] {
  const callRows: ReferenceInsertInput[] = parsed.calls.map((call) => ({
    fileId,
    sourceSymbolId: call.callerSymbolId,
    targetSymbolId: call.resolvedTargetSymbolId,
    referencedName: call.calleeName,
    referenceKind: call.kind,
    resolutionStatus: call.resolvedTargetSymbolId ? 'resolved' : 'syntactic',
    startLine: call.location.start.line,
    startColumn: call.location.start.column,
    endLine: call.location.end.line,
    endColumn: call.location.end.column,
  }));

  const relationshipRows: ReferenceInsertInput[] = parsed.relationships.map((rel) => ({
    fileId,
    sourceSymbolId: rel.sourceSymbolId,
    targetSymbolId: rel.resolvedTargetSymbolId,
    referencedName: rel.targetName,
    referenceKind: rel.kind,
    resolutionStatus: rel.resolvedTargetSymbolId ? 'resolved' : 'syntactic',
    startLine: rel.location.start.line,
    startColumn: rel.location.start.column,
    endLine: rel.location.end.line,
    endColumn: rel.location.end.column,
  }));

  return [...callRows, ...relationshipRows];
}

function mapDiagnostics(
  fileId: number,
  parsed: ParsedFileResult,
  createdAt: string,
): DiagnosticInsertInput[] {
  return parsed.diagnostics.map((diag) => ({
    fileId,
    severity: diag.severity,
    diagnosticCode: 'SYNTAX_ERROR',
    message: diag.message,
    startLine: diag.location?.start.line ?? null,
    startColumn: diag.location?.start.column ?? null,
    endLine: diag.location?.end.line ?? null,
    endColumn: diag.location?.end.column ?? null,
    createdAt,
  }));
}
