import type { ScanOptions } from '../scanner/types.js';

export type SupportedLanguage = 'typescript' | 'tsx' | 'javascript';

export interface SourcePosition {
  readonly line: number;
  readonly column: number;
}

export interface SourceLocation {
  readonly start: SourcePosition;
  readonly end: SourcePosition;
}

export type SymbolKind =
  | 'function'
  | 'arrow_function'
  | 'class'
  | 'method'
  | 'constructor'
  | 'interface'
  | 'type_alias'
  | 'enum'
  | 'variable'
  | 'property';

export interface ExtractedSymbol {
  readonly id: string;
  readonly kind: SymbolKind;
  readonly name: string;
  readonly filePath: string;
  readonly location: SourceLocation;
  readonly parentId: string | null;
  readonly isExported: boolean;
}

export type ImportKind =
  'named' | 'default' | 'namespace' | 'side_effect' | 'type_only' | 'dynamic';

export interface ImportSpecifier {
  readonly importedName: string;
  readonly localName: string;
  readonly isTypeOnly: boolean;
}

export type ModuleResolutionStatus = 'resolved' | 'external' | 'unresolved';

export type ModuleResolutionMethod =
  'relative' | 'extension' | 'index' | 'tsconfig_alias' | 'external' | 'unresolved';

export interface ModuleResolution {
  readonly status: ModuleResolutionStatus;
  readonly method: ModuleResolutionMethod;
  readonly resolvedPath: string | null;
}

export interface ExtractedImport {
  readonly id: string;
  readonly filePath: string;
  readonly kind: ImportKind;
  readonly source: string;
  readonly specifiers: readonly ImportSpecifier[];
  readonly isTypeOnly: boolean;
  readonly location: SourceLocation;
  readonly resolution: ModuleResolution;
}

export type ExportKind = 'named' | 'default' | 're_export' | 're_export_namespace' | 'type_export';

export interface ExportSpecifier {
  readonly localName: string;
  readonly exportedName: string;
  readonly isTypeOnly: boolean;
}

export interface ExtractedExport {
  readonly id: string;
  readonly filePath: string;
  readonly kind: ExportKind;
  readonly source: string | null;
  readonly specifiers: readonly ExportSpecifier[];
  readonly isTypeOnly: boolean;
  readonly location: SourceLocation;
  readonly resolution: ModuleResolution | null;
}

export type CallKind = 'function_call' | 'method_call' | 'constructor_call';

export type DetectionMode = 'syntactic' | 'semantic';

export interface ExtractedCall {
  readonly id: string;
  readonly filePath: string;
  readonly kind: CallKind;
  readonly calleeName: string;
  readonly receiverName: string | null;
  readonly callerSymbolId: string | null;
  readonly detectionMode: DetectionMode;
  readonly resolvedTargetSymbolId: string | null;
  readonly location: SourceLocation;
}

export type RelationshipKind = 'extends' | 'implements';

export interface ExtractedRelationship {
  readonly id: string;
  readonly filePath: string;
  readonly kind: RelationshipKind;
  readonly sourceSymbolId: string;
  readonly sourceName: string;
  readonly targetName: string;
  readonly detectionMode: DetectionMode;
  readonly resolvedTargetSymbolId: string | null;
  readonly location: SourceLocation;
}

export type DiagnosticSeverity = 'error' | 'warning';

export interface ParseDiagnostic {
  readonly filePath: string;
  readonly severity: DiagnosticSeverity;
  readonly message: string;
  readonly location: SourceLocation | null;
}

export interface ParsedFileResult {
  readonly filePath: string;
  readonly absolutePath: string;
  readonly language: SupportedLanguage;
  readonly hasSyntaxErrors: boolean;
  readonly symbols: readonly ExtractedSymbol[];
  readonly imports: readonly ExtractedImport[];
  readonly exports: readonly ExtractedExport[];
  readonly calls: readonly ExtractedCall[];
  readonly relationships: readonly ExtractedRelationship[];
  readonly diagnostics: readonly ParseDiagnostic[];
}

export interface ParseSummary {
  readonly repositoryRoot: string;
  readonly filesDiscovered: number;
  readonly filesParsed: number;
  readonly filesWithSyntaxErrors: number;
  readonly totalSymbols: number;
  readonly functionsAndMethodsCount: number;
  readonly classesAndInterfacesCount: number;
  readonly importsCount: number;
  readonly exportsCount: number;
  readonly callsCount: number;
  readonly relationshipsCount: number;
  readonly resolvedImportsCount: number;
  readonly unresolvedImportsCount: number;
  readonly diagnosticsCount: number;
  readonly durationMs: number;
}

export interface ParseRepositoryResult {
  readonly summary: ParseSummary;
  readonly files: readonly ParsedFileResult[];
  readonly diagnostics: readonly ParseDiagnostic[];
}

export interface ParseProgress {
  readonly parsedFiles: number;
  readonly totalFiles: number;
  readonly currentFile: string;
}

export interface ParseOptions {
  readonly scanOptions?: ScanOptions;
  readonly onProgress?: (progress: ParseProgress) => void;
}
