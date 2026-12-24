import type { PathloomDatabase } from '../storage/database.js';
import type {
  ExportRecord,
  ImportRecord,
  ReferenceRecord,
  SymbolRecord,
} from '../storage/storage.types.js';

interface ResolutionUpdate {
  readonly id: number;
  readonly targetSymbolId: string | null;
  readonly resolutionStatus: 'resolved' | 'syntactic';
}

export function resolveReferencesForRepository(db: PathloomDatabase, repositoryId: number): void {
  const files = db.files.findByRepositoryId(repositoryId);
  const symbols = db.symbols.findByRepositoryId(repositoryId);
  const imports = db.imports.findByRepositoryId(repositoryId);
  const exportsList = db.exports.findByRepositoryId(repositoryId);
  const references = db.references.findByRepositoryId(repositoryId);

  if (references.length === 0) {
    return;
  }

  const fileIdByRelPath = new Map<string, number>();
  for (const file of files) {
    fileIdByRelPath.set(file.relativePath, file.id);
  }

  const symbolsByFileId = new Map<number, SymbolRecord[]>();
  const symbolByStableId = new Map<string, SymbolRecord>();
  for (const sym of symbols) {
    symbolByStableId.set(sym.stableId, sym);
    let list = symbolsByFileId.get(sym.fileId);
    if (!list) {
      list = [];
      symbolsByFileId.set(sym.fileId, list);
    }
    list.push(sym);
  }

  const importsByFileId = new Map<number, ImportRecord[]>();
  for (const imp of imports) {
    if (imp.resolutionStatus !== 'resolved' || !imp.resolvedTargetFile) {
      continue;
    }
    let list = importsByFileId.get(imp.fileId);
    if (!list) {
      list = [];
      importsByFileId.set(imp.fileId, list);
    }
    list.push(imp);
  }

  const exportsByFileId = new Map<number, ExportRecord[]>();
  for (const exp of exportsList) {
    let list = exportsByFileId.get(exp.fileId);
    if (!list) {
      list = [];
      exportsByFileId.set(exp.fileId, list);
    }
    list.push(exp);
  }

  const resolveExportedSymbol = (
    targetFileId: number,
    exportedName: string,
    visitedFiles: Set<number>,
  ): SymbolRecord | null => {
    if (visitedFiles.has(targetFileId)) {
      return null;
    }
    visitedFiles.add(targetFileId);

    const fileSymbols = symbolsByFileId.get(targetFileId) ?? [];
    const fileExports = exportsByFileId.get(targetFileId) ?? [];

    if (exportedName === 'default') {
      const defaultExport = fileExports.find((e) => e.exportKind === 'default');
      if (defaultExport?.localName && defaultExport.localName !== 'default') {
        const match = findUniqueTopLevelSymbol(fileSymbols, defaultExport.localName);
        if (match) {
          return match;
        }
      }
      const exportedMatches = fileSymbols.filter((s) => s.parentSymbolId === null && s.isExported);
      return exportedMatches.length === 1 ? (exportedMatches[0] ?? null) : null;
    }

    const directSymbol = findUniqueTopLevelSymbol(
      fileSymbols.filter((s) => s.isExported),
      exportedName,
    );
    if (directSymbol) {
      return directSymbol;
    }

    for (const exp of fileExports) {
      if (
        (exp.exportKind === 'named' || exp.exportKind === 'type_export') &&
        exp.exportedName === exportedName &&
        exp.localName
      ) {
        const localMatch = findUniqueTopLevelSymbol(fileSymbols, exp.localName);
        if (localMatch) {
          return localMatch;
        }
      }

      if (
        exp.exportKind === 're_export' &&
        exp.exportedName === exportedName &&
        exp.resolvedTargetFile
      ) {
        const nextFileId = fileIdByRelPath.get(exp.resolvedTargetFile);
        if (nextFileId !== undefined) {
          const reExported = resolveExportedSymbol(
            nextFileId,
            exp.localName ?? exportedName,
            visitedFiles,
          );
          if (reExported) {
            return reExported;
          }
        }
      }

      if (
        exp.exportKind === 're_export_namespace' &&
        exp.exportedName === '*' &&
        exp.resolvedTargetFile
      ) {
        const nextFileId = fileIdByRelPath.get(exp.resolvedTargetFile);
        if (nextFileId !== undefined) {
          const wildcardMatch = resolveExportedSymbol(nextFileId, exportedName, visitedFiles);
          if (wildcardMatch) {
            return wildcardMatch;
          }
        }
      }
    }

    return null;
  };

  const updates: ResolutionUpdate[] = [];

  for (const ref of references) {
    const resolvedId = resolveSingleReference(
      ref,
      symbolsByFileId,
      symbolByStableId,
      importsByFileId,
      fileIdByRelPath,
      resolveExportedSymbol,
    );

    const nextStatus = resolvedId ? 'resolved' : 'syntactic';
    if (ref.targetSymbolId !== resolvedId || ref.resolutionStatus !== nextStatus) {
      updates.push({
        id: ref.id,
        targetSymbolId: resolvedId,
        resolutionStatus: nextStatus,
      });
    }
  }

  db.references.updateResolutions(updates);
}

function resolveSingleReference(
  ref: ReferenceRecord,
  symbolsByFileId: ReadonlyMap<number, readonly SymbolRecord[]>,
  symbolByStableId: ReadonlyMap<string, SymbolRecord>,
  importsByFileId: ReadonlyMap<number, readonly ImportRecord[]>,
  fileIdByRelPath: ReadonlyMap<string, number>,
  resolveExportedSymbol: (
    targetFileId: number,
    exportedName: string,
    visitedFiles: Set<number>,
  ) => SymbolRecord | null,
): string | null {
  const fileSymbols = symbolsByFileId.get(ref.fileId) ?? [];
  const fileImports = importsByFileId.get(ref.fileId) ?? [];

  if (ref.referenceKind === 'method_call') {
    const dotIndex = ref.referencedName.indexOf('.');
    if (dotIndex === -1) {
      return null;
    }
    const receiver = ref.referencedName.slice(0, dotIndex);
    const memberName = ref.referencedName.slice(dotIndex + 1);
    if (!receiver || !memberName || memberName.includes('.')) {
      return null;
    }

    if (receiver === 'this' && ref.sourceSymbolId) {
      const caller = symbolByStableId.get(ref.sourceSymbolId);
      const classId = caller?.parentSymbolId;
      if (classId) {
        const classMethods = fileSymbols.filter(
          (s) => s.parentSymbolId === classId && s.name === memberName,
        );
        if (classMethods.length === 1) {
          return classMethods[0]?.stableId ?? null;
        }
      }
      return null;
    }

    const nsImport = fileImports.find(
      (imp) => imp.importKind === 'namespace' && imp.localName === receiver,
    );
    if (nsImport?.resolvedTargetFile) {
      const targetFileId = fileIdByRelPath.get(nsImport.resolvedTargetFile);
      if (targetFileId !== undefined) {
        return resolveExportedSymbol(targetFileId, memberName, new Set())?.stableId ?? null;
      }
    }

    return null;
  }

  if (ref.referencedName.includes('.')) {
    return null;
  }

  // 1. Same-file deterministic resolution
  const sameFileCandidates = fileSymbols.filter(
    (s) => s.name === ref.referencedName && isCompatibleKind(ref.referenceKind, s.kind),
  );
  if (sameFileCandidates.length === 1) {
    return sameFileCandidates[0]?.stableId ?? null;
  }
  const topLevelCandidates = sameFileCandidates.filter((s) => s.parentSymbolId === null);
  if (topLevelCandidates.length === 1) {
    return topLevelCandidates[0]?.stableId ?? null;
  }

  // 2. Direct-import deterministic resolution
  const matchingImport = fileImports.find((imp) => imp.localName === ref.referencedName);
  if (matchingImport?.resolvedTargetFile) {
    const targetFileId = fileIdByRelPath.get(matchingImport.resolvedTargetFile);
    if (targetFileId !== undefined) {
      const targetSymbol = resolveExportedSymbol(
        targetFileId,
        matchingImport.importedName,
        new Set(),
      );
      if (targetSymbol && isCompatibleKind(ref.referenceKind, targetSymbol.kind)) {
        return targetSymbol.stableId;
      }
    }
  }

  return null;
}

function findUniqueTopLevelSymbol(
  symbols: readonly SymbolRecord[],
  name: string,
): SymbolRecord | null {
  const matches = symbols.filter((s) => s.parentSymbolId === null && s.name === name);
  return matches.length === 1 ? (matches[0] ?? null) : null;
}

function isCompatibleKind(referenceKind: string, symbolKind: string): boolean {
  switch (referenceKind) {
    case 'constructor_call':
      return symbolKind === 'class';
    case 'extends':
      return symbolKind === 'class' || symbolKind === 'interface';
    case 'implements':
      return symbolKind === 'interface' || symbolKind === 'type_alias';
    case 'function_call':
    case 'method_call':
      return (
        symbolKind === 'function' ||
        symbolKind === 'arrow_function' ||
        symbolKind === 'method' ||
        symbolKind === 'variable'
      );
    default:
      return false;
  }
}
