import { realpathSync } from 'node:fs';
import path from 'node:path';
import { PathloomError } from '@pathloom/shared';
import { PathloomDatabase } from '../storage/database.js';
import { createFileNodeId, InMemoryDependencyGraph } from './graph-store.js';
import type { DependencyGraph, EdgeType } from './types.js';

export interface BuildGraphOptions {
  readonly busyTimeoutMs?: number;
}

export function buildRepositoryGraph(
  targetPath: string,
  options: BuildGraphOptions = {},
): DependencyGraph {
  const resolved = path.resolve(targetPath);
  let repositoryRoot = resolved;
  try {
    repositoryRoot = realpathSync.native(resolved);
  } catch {
    // Let openExisting report missing/invalid repository clearly
  }

  const db = PathloomDatabase.openExisting({
    repositoryRoot,
    ...(options.busyTimeoutMs !== undefined ? { busyTimeoutMs: options.busyTimeoutMs } : {}),
  });

  try {
    return buildGraphFromDatabase(db, repositoryRoot);
  } finally {
    db.close();
  }
}

export function buildGraphFromDatabase(
  db: PathloomDatabase,
  repositoryRootOverride?: string,
): DependencyGraph {
  const startTime = performance.now();
  const rootPath = repositoryRootOverride ?? path.dirname(db.paths.pathloomDir);
  const repository = db.repositories.findByRootPath(rootPath);

  if (!repository) {
    throw new PathloomError(
      `Repository "${rootPath}" has not been indexed yet. Run "pathloom index ." first.`,
      'REPOSITORY_NOT_INDEXED',
    );
  }

  const graph = new InMemoryDependencyGraph(repository.rootPath, repository.id);

  const files = db.files.findByRepositoryId(repository.id);
  const fileNodeIdByDbId = new Map<number, string>();
  const fileNodeIdByRelPath = new Map<string, string>();

  for (const file of files) {
    const nodeId = createFileNodeId(file.relativePath);
    fileNodeIdByDbId.set(file.id, nodeId);
    fileNodeIdByRelPath.set(file.relativePath, nodeId);

    graph.addNode({
      id: nodeId,
      type: 'file',
      repositoryId: repository.id,
      fileId: file.id,
      relativePath: file.relativePath,
      language: file.language,
    });
  }

  const symbols = db.symbols.findByRepositoryId(repository.id);
  for (const sym of symbols) {
    const fileNodeId = fileNodeIdByDbId.get(sym.fileId);
    if (!fileNodeId) {
      continue;
    }

    graph.addNode({
      id: sym.stableId,
      type: 'symbol',
      fileId: fileNodeId,
      name: sym.name,
      kind: sym.kind,
      startLine: sym.startLine,
      endLine: sym.endLine,
      parentSymbolId: sym.parentSymbolId,
    });

    graph.addEdge({
      source: fileNodeId,
      target: sym.stableId,
      type: 'CONTAINS',
      resolutionStatus: 'resolved',
      location: {
        startLine: sym.startLine,
        startColumn: sym.startColumn,
        endLine: sym.endLine,
        endColumn: sym.endColumn,
      },
      metadata: {
        symbolKind: sym.kind,
        isExported: sym.isExported,
      },
    });
  }

  const imports = db.imports.findByRepositoryId(repository.id);
  for (const imp of imports) {
    const sourceFileNodeId = fileNodeIdByDbId.get(imp.fileId);
    if (!sourceFileNodeId) {
      continue;
    }

    const location = {
      startLine: imp.startLine,
      startColumn: imp.startColumn,
      endLine: imp.endLine,
      endColumn: imp.endColumn,
    };

    const targetFileNodeId =
      imp.resolutionStatus === 'resolved' && imp.resolvedTargetFile
        ? fileNodeIdByRelPath.get(imp.resolvedTargetFile)
        : undefined;

    if (targetFileNodeId) {
      graph.addEdge({
        source: sourceFileNodeId,
        target: targetFileNodeId,
        type: 'IMPORTS',
        resolutionStatus: 'resolved',
        location,
        metadata: {
          sourceSpecifier: imp.sourceSpecifier,
          importKind: imp.importKind,
          resolutionMethod: imp.resolutionMethod,
          isTypeOnly: imp.isTypeOnly,
        },
      });
    } else {
      graph.addUnresolvedRelationship({
        type: 'IMPORTS',
        sourceId: sourceFileNodeId,
        targetSpecifier: imp.sourceSpecifier,
        resolutionStatus: imp.resolutionStatus === 'external' ? 'external' : 'unresolved',
        location,
        metadata: {
          importKind: imp.importKind,
          importedName: imp.importedName,
          localName: imp.localName,
          resolutionMethod: imp.resolutionMethod,
        },
      });
    }
  }

  const exportsList = db.exports.findByRepositoryId(repository.id);
  for (const exp of exportsList) {
    if (exp.exportKind !== 're_export' && exp.exportKind !== 're_export_namespace') {
      continue;
    }

    const sourceFileNodeId = fileNodeIdByDbId.get(exp.fileId);
    if (!sourceFileNodeId) {
      continue;
    }

    const location = {
      startLine: exp.startLine,
      startColumn: exp.startColumn,
      endLine: exp.endLine,
      endColumn: exp.endColumn,
    };

    const targetFileNodeId = exp.resolvedTargetFile
      ? fileNodeIdByRelPath.get(exp.resolvedTargetFile)
      : undefined;

    if (targetFileNodeId) {
      graph.addEdge({
        source: sourceFileNodeId,
        target: targetFileNodeId,
        type: 'RE_EXPORTS',
        resolutionStatus: 'resolved',
        location,
        metadata: {
          sourceSpecifier: exp.sourceSpecifier,
          exportKind: exp.exportKind,
          isTypeOnly: exp.isTypeOnly,
        },
      });
    } else if (exp.sourceSpecifier) {
      graph.addUnresolvedRelationship({
        type: 'RE_EXPORTS',
        sourceId: sourceFileNodeId,
        targetSpecifier: exp.sourceSpecifier,
        resolutionStatus: 'unresolved',
        location,
        metadata: {
          exportKind: exp.exportKind,
          exportedName: exp.exportedName,
        },
      });
    }
  }

  const references = db.references.findByRepositoryId(repository.id);
  for (const ref of references) {
    const edgeType = mapReferenceKindToEdgeType(ref.referenceKind);
    if (!edgeType) {
      continue;
    }

    const fileNodeId = fileNodeIdByDbId.get(ref.fileId);
    const sourceId = ref.sourceSymbolId ?? fileNodeId;
    if (!sourceId) {
      continue;
    }

    const location = {
      startLine: ref.startLine,
      startColumn: ref.startColumn,
      endLine: ref.endLine,
      endColumn: ref.endColumn,
    };

    if (ref.targetSymbolId && graph.hasNode(sourceId) && graph.hasNode(ref.targetSymbolId)) {
      graph.addEdge({
        source: sourceId,
        target: ref.targetSymbolId,
        type: edgeType,
        resolutionStatus: 'resolved',
        location,
        metadata: {
          referencedName: ref.referencedName,
          referenceKind: ref.referenceKind,
        },
      });
    } else {
      graph.addUnresolvedRelationship({
        type: edgeType,
        sourceId,
        targetSpecifier: ref.referencedName,
        resolutionStatus: 'syntactic',
        location,
        metadata: {
          referenceKind: ref.referenceKind,
        },
      });
    }
  }

  graph.setBuildDurationMs(Math.round((performance.now() - startTime) * 100) / 100);
  return graph;
}

function mapReferenceKindToEdgeType(referenceKind: string): EdgeType | null {
  switch (referenceKind) {
    case 'function_call':
    case 'method_call':
    case 'constructor_call':
      return 'CALLS';
    case 'extends':
      return 'EXTENDS';
    case 'implements':
      return 'IMPLEMENTS';
    default:
      return null;
  }
}
