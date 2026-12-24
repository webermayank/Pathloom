import path from 'node:path';
import type { ExtractedSymbol, ParsedFileResult } from '../parser/types.js';
import type { SearchDocumentInsertInput } from '../storage/storage.types.js';
import { extractLeadingCommentLines, sliceLineRange, splitSourceLines } from './search-utils.js';

export const INDEXABLE_SYMBOL_KINDS: ReadonlySet<string> = new Set([
  'function',
  'arrow_function',
  'class',
  'method',
  'constructor',
  'interface',
  'type_alias',
  'enum',
]);

export interface BuildSearchDocumentsInput {
  readonly repositoryId: number;
  readonly fileId: number;
  readonly relativePath: string;
  readonly source: string;
  readonly parsed: ParsedFileResult | null;
}

export function buildSearchDocumentsForFile(
  input: BuildSearchDocumentsInput,
): SearchDocumentInsertInput[] {
  const lines = splitSourceLines(input.source);
  const fileName = path.posix.basename(input.relativePath);
  const endLine = Math.max(1, lines.length);

  const documents: SearchDocumentInsertInput[] = [
    {
      stableDocId: `doc_file:${input.relativePath}`,
      repositoryId: input.repositoryId,
      fileId: input.fileId,
      symbolId: null,
      docKind: 'file',
      filePath: input.relativePath,
      fileName,
      symbolName: fileName,
      symbolType: 'file',
      parentSymbolName: null,
      content: input.source,
      startLine: 1,
      endLine,
    },
  ];

  if (!input.parsed || input.parsed.symbols.length === 0) {
    return documents;
  }

  const symbolNameById = new Map<string, string>();
  for (const sym of input.parsed.symbols) {
    symbolNameById.set(sym.id, sym.name);
  }

  for (const sym of input.parsed.symbols) {
    if (!shouldIndexSymbol(sym)) {
      continue;
    }

    const parentSymbolName = sym.parentId ? (symbolNameById.get(sym.parentId) ?? null) : null;
    const symbolSource = sliceLineRange(lines, sym.location.start.line, sym.location.end.line);
    const leadingComments = extractLeadingCommentLines(lines, sym.location.start.line);
    const content = leadingComments ? `${leadingComments}\n${symbolSource}` : symbolSource;

    documents.push({
      stableDocId: `doc_sym:${sym.id}`,
      repositoryId: input.repositoryId,
      fileId: input.fileId,
      symbolId: sym.id,
      docKind: 'symbol',
      filePath: input.relativePath,
      fileName,
      symbolName: sym.name,
      symbolType: sym.kind,
      parentSymbolName,
      content,
      startLine: sym.location.start.line,
      endLine: sym.location.end.line,
    });
  }

  return documents;
}

function shouldIndexSymbol(symbol: ExtractedSymbol): boolean {
  if (INDEXABLE_SYMBOL_KINDS.has(symbol.kind)) {
    return true;
  }
  return symbol.kind === 'variable' && symbol.parentId === null && symbol.isExported;
}
