import { existsSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import {
  PathloomDatabase,
  buildRepositoryGraph,
  createFileNodeId,
  findCycles,
  getGraphStats,
  searchRepository,
  type DependencyGraph,
  type EdgeType,
  type GraphEdge,
  type GraphNode,
} from '@pathloom/core';
import { PathloomError } from '@pathloom/shared';
import type {
  ApiEdge,
  ApiNodeSummary,
  DashboardSearchHit,
  EdgeDetailsResponse,
  ExpandDirection,
  GraphSliceResponse,
  NodeDetailsResponse,
  OverviewResponse,
  SourceResponse,
  SymbolListResponse,
} from './types.js';

const MAX_EXPAND_ITEMS = 80;
const SOURCE_CONTEXT_PADDING = 18;
const MAX_SOURCE_WINDOW_LINES = 260;

export class DashboardQueryService {
  readonly repositoryRoot: string;
  private graph: DependencyGraph;
  private filePathByNodeId = new Map<string, string>();
  private exportedBySymbolId = new Map<string, boolean>();
  private absPathByRelPath = new Map<string, string>();

  constructor(targetPath: string) {
    const resolved = path.resolve(targetPath);
    try {
      this.repositoryRoot = realpathSync.native(resolved);
    } catch {
      this.repositoryRoot = resolved;
    }
    this.graph = buildRepositoryGraph(this.repositoryRoot);
    this.hydrateMetadataMaps();
  }

  refresh(): OverviewResponse {
    this.graph = buildRepositoryGraph(this.repositoryRoot);
    this.hydrateMetadataMaps();
    return this.getOverview();
  }

  getOverview(): OverviewResponse {
    const stats = getGraphStats(this.graph);
    const rawCycles = findCycles(this.graph);
    const items = rawCycles.cycles.slice(0, 50).map((cycle) => ({
      nodes: cycle.nodes
        .map((id) => this.graph.getNode(id))
        .filter((n): n is GraphNode => n !== undefined)
        .map((n) => this.toNodeSummary(n)),
      edgeTypes: cycle.edgeTypes,
    }));

    return {
      repositoryName: path.basename(this.repositoryRoot) || this.repositoryRoot,
      repositoryRoot: this.repositoryRoot,
      stats,
      cycles: {
        hasCycles: rawCycles.hasCycles,
        cycleCount: rawCycles.cycleCount,
        items,
      },
      rawCycles,
    };
  }

  getInitialGraph(): GraphSliceResponse {
    const fileNodes = this.graph.getFileNodes().map((n) => this.toNodeSummary(n));
    const edges = this.graph
      .getEdges()
      .filter((e) => e.type === 'IMPORTS' || e.type === 'RE_EXPORTS')
      .map(toApiEdge);

    return {
      nodes: fileNodes,
      edges,
    };
  }

  expandNode(
    nodeId: string,
    direction: ExpandDirection,
    limit = MAX_EXPAND_ITEMS,
  ): GraphSliceResponse {
    const center = this.graph.getNode(nodeId);
    if (!center) {
      throw new PathloomError(`Graph node not found: ${nodeId}`, 'NODE_NOT_FOUND');
    }

    const safeLimit = Math.min(Math.max(1, limit), 200);
    const nodeMap = new Map<string, ApiNodeSummary>([[center.id, this.toNodeSummary(center)]]);
    const edgeMap = new Map<string, ApiEdge>();

    const includeEdge = (edge: GraphEdge): void => {
      if (edgeMap.size >= safeLimit) return;
      const src = this.graph.getNode(edge.source);
      const tgt = this.graph.getNode(edge.target);
      if (!src || !tgt) return;
      edgeMap.set(edge.id, toApiEdge(edge));
      nodeMap.set(src.id, this.toNodeSummary(src));
      nodeMap.set(tgt.id, this.toNodeSummary(tgt));
    };

    const outgoing = (types: readonly EdgeType[]) =>
      this.graph.getOutgoingEdges(center.id, new Set(types));
    const incoming = (types: readonly EdgeType[]) =>
      this.graph.getIncomingEdges(center.id, new Set(types));

    switch (direction) {
      case 'callers':
        for (const e of incoming(['CALLS'])) includeEdge(e);
        break;
      case 'callees':
        for (const e of outgoing(['CALLS'])) includeEdge(e);
        break;
      case 'dependencies':
        for (const e of outgoing(['IMPORTS', 'RE_EXPORTS'])) includeEdge(e);
        break;
      case 'dependents':
        for (const e of incoming(['IMPORTS', 'RE_EXPORTS'])) includeEdge(e);
        break;
      case 'contains':
        for (const e of outgoing(['CONTAINS'])) includeEdge(e);
        break;
      case 'parent':
        for (const e of incoming(['CONTAINS'])) includeEdge(e);
        if (center.type === 'symbol' && center.parentSymbolId) {
          const parentSym = this.graph.getNode(center.parentSymbolId);
          if (parentSym) nodeMap.set(parentSym.id, this.toNodeSummary(parentSym));
        }
        break;
      case 'inheritance':
        for (const e of outgoing(['EXTENDS', 'IMPLEMENTS'])) includeEdge(e);
        for (const e of incoming(['EXTENDS', 'IMPLEMENTS'])) includeEdge(e);
        break;
      case 'neighborhood': {
        for (const e of incoming(['CONTAINS'])) includeEdge(e);
        for (const e of outgoing(['CALLS'])) includeEdge(e);
        for (const e of incoming(['CALLS'])) includeEdge(e);
        for (const e of outgoing(['EXTENDS', 'IMPLEMENTS'])) includeEdge(e);
        for (const e of incoming(['EXTENDS', 'IMPLEMENTS'])) includeEdge(e);
        if (center.type === 'file') {
          for (const e of outgoing(['IMPORTS', 'RE_EXPORTS'])) includeEdge(e);
          for (const e of incoming(['IMPORTS', 'RE_EXPORTS'])) includeEdge(e);
        }
        break;
      }
    }

    return {
      nodes: [...nodeMap.values()],
      edges: [...edgeMap.values()],
    };
  }

  getNodeDetails(nodeId: string): NodeDetailsResponse {
    const node = this.graph.getNode(nodeId);
    if (!node) {
      throw new PathloomError(`Graph node not found: ${nodeId}`, 'NODE_NOT_FOUND');
    }

    const summary = this.toNodeSummary(node);
    const absPath =
      this.absPathByRelPath.get(summary.filePath) ??
      path.join(this.repositoryRoot, ...summary.filePath.split('/'));

    const mapUniqueNodes = (edges: readonly GraphEdge[], pick: 'source' | 'target') => {
      const seen = new Set<string>();
      const out: ApiNodeSummary[] = [];
      for (const edge of edges) {
        const id = edge[pick];
        if (seen.has(id)) continue;
        const target = this.graph.getNode(id);
        if (!target) continue;
        seen.add(id);
        out.push(this.toNodeSummary(target));
      }
      return out.sort((a, b) => a.name.localeCompare(b.name));
    };

    const parentList: ApiNodeSummary[] = mapUniqueNodes(
      this.graph.getIncomingEdges(node.id, new Set<EdgeType>(['CONTAINS'])),
      'source',
    );
    if (node.type === 'symbol' && node.parentSymbolId) {
      const parentSym = this.graph.getNode(node.parentSymbolId);
      if (parentSym && !parentList.some((p) => p.id === parentSym.id)) {
        parentList.unshift(this.toNodeSummary(parentSym));
      }
    }

    const inheritanceEdges = [
      ...this.graph.getOutgoingEdges(node.id, new Set<EdgeType>(['EXTENDS', 'IMPLEMENTS'])),
      ...this.graph.getIncomingEdges(node.id, new Set<EdgeType>(['EXTENDS', 'IMPLEMENTS'])),
    ];
    const inheritance: ApiNodeSummary[] = [];
    const seenInh = new Set<string>();
    for (const edge of inheritanceEdges) {
      const otherId = edge.source === node.id ? edge.target : edge.source;
      if (seenInh.has(otherId)) continue;
      const other = this.graph.getNode(otherId);
      if (!other) continue;
      seenInh.add(otherId);
      inheritance.push(this.toNodeSummary(other));
    }

    const unresolved = this.graph
      .getUnresolvedRelationships()
      .filter((rel) => rel.sourceId === node.id)
      .slice(0, 60);

    return {
      node: summary,
      absolutePath: absPath,
      relationships: {
        calls: mapUniqueNodes(
          this.graph.getOutgoingEdges(node.id, new Set<EdgeType>(['CALLS'])),
          'target',
        ),
        calledBy: mapUniqueNodes(
          this.graph.getIncomingEdges(node.id, new Set<EdgeType>(['CALLS'])),
          'source',
        ),
        imports: mapUniqueNodes(
          this.graph.getOutgoingEdges(node.id, new Set<EdgeType>(['IMPORTS', 'RE_EXPORTS'])),
          'target',
        ),
        importedBy: mapUniqueNodes(
          this.graph.getIncomingEdges(node.id, new Set<EdgeType>(['IMPORTS', 'RE_EXPORTS'])),
          'source',
        ),
        contains: mapUniqueNodes(
          this.graph.getOutgoingEdges(node.id, new Set<EdgeType>(['CONTAINS'])),
          'target',
        ),
        parent: parentList,
        inheritance,
      },
      unresolved,
    };
  }

  getEdgeDetails(edgeId: string): EdgeDetailsResponse {
    const edge = this.graph.getEdge(edgeId);
    if (!edge) {
      throw new PathloomError(`Graph edge not found: ${edgeId}`, 'EDGE_NOT_FOUND');
    }
    const src = this.graph.getNode(edge.source);
    const tgt = this.graph.getNode(edge.target);
    return {
      edge: toApiEdge(edge),
      sourceNode: src ? this.toNodeSummary(src) : null,
      targetNode: tgt ? this.toNodeSummary(tgt) : null,
    };
  }

  search(query: string, symbolType?: string, limit = 25): readonly DashboardSearchHit[] {
    const trimmed = query.trim();
    if (trimmed.length === 0) {
      return [];
    }

    const response = searchRepository(this.repositoryRoot, trimmed, {
      limit: Math.min(Math.max(1, limit), 100),
      ...(symbolType && symbolType !== 'all' ? { symbolType } : {}),
    });

    return response.results.map((item) => ({
      nodeId: item.symbolId ?? createFileNodeId(item.filePath),
      docKind: item.docKind,
      name: item.symbolName,
      kind: item.symbolType,
      filePath: item.filePath,
      startLine: item.startLine,
      endLine: item.endLine,
      score: item.score,
      matchCategory: item.matchCategory,
      snippet: item.snippet,
    }));
  }

  listSymbols(query = '', symbolType = 'all', limit = 50, offset = 0): SymbolListResponse {
    const lowerQ = query.trim().toLowerCase();
    const filtered = this.graph
      .getSymbolNodes()
      .map((s) => this.toNodeSummary(s))
      .filter((sym) => {
        if (symbolType !== 'all' && sym.kind !== symbolType) return false;
        if (
          lowerQ.length > 0 &&
          !sym.name.toLowerCase().includes(lowerQ) &&
          !sym.filePath.toLowerCase().includes(lowerQ)
        ) {
          return false;
        }
        return true;
      });

    const safeLimit = Math.min(Math.max(1, limit), 200);
    const safeOffset = Math.max(0, offset);
    return {
      total: filtered.length,
      limit: safeLimit,
      offset: safeOffset,
      items: filtered.slice(safeOffset, safeOffset + safeLimit),
    };
  }

  readSourceFile(
    relativePath: string,
    highlightStart?: number,
    highlightEnd?: number,
  ): SourceResponse {
    const normalized = relativePath.replace(/\\/g, '/').replace(/^\.\//, '');
    if (normalized.length === 0 || path.isAbsolute(normalized) || normalized.includes('..')) {
      throw new PathloomError(`Invalid file path: ${relativePath}`, 'PATH_OUTSIDE_ROOT');
    }

    const absCandidate = path.resolve(this.repositoryRoot, ...normalized.split('/'));
    const relCheck = path.relative(this.repositoryRoot, absCandidate);
    if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
      throw new PathloomError(
        `Access denied: path outside repository root (${relativePath})`,
        'PATH_OUTSIDE_ROOT',
      );
    }

    if (!this.absPathByRelPath.has(normalized) || !existsSync(absCandidate)) {
      throw new PathloomError(`Source file not found or unavailable: ${normalized}`, 'NOT_FOUND');
    }

    const rawContent = readFileSync(absCandidate, 'utf8');
    const allLines = rawContent.split(/\r?\n/);
    const totalLines = allLines.length;

    const hlStart =
      highlightStart && highlightStart >= 1 ? Math.min(highlightStart, totalLines) : null;
    const hlEnd =
      highlightEnd && highlightEnd >= 1
        ? Math.min(Math.max(hlStart ?? 1, highlightEnd), totalLines)
        : hlStart;

    let startLine = 1;
    let endLine = Math.min(totalLines, MAX_SOURCE_WINDOW_LINES);

    if (hlStart !== null && hlEnd !== null) {
      startLine = Math.max(1, hlStart - SOURCE_CONTEXT_PADDING);
      endLine = Math.min(totalLines, hlEnd + SOURCE_CONTEXT_PADDING);
      if (endLine - startLine + 1 > MAX_SOURCE_WINDOW_LINES) {
        endLine = startLine + MAX_SOURCE_WINDOW_LINES - 1;
      }
    }

    const lines = allLines.slice(startLine - 1, endLine).map((text, idx) => {
      const lineNumber = startLine + idx;
      const highlighted =
        hlStart !== null && hlEnd !== null && lineNumber >= hlStart && lineNumber <= hlEnd;
      return { lineNumber, text, highlighted };
    });

    return {
      filePath: normalized,
      absolutePath: absCandidate,
      totalLines,
      startLine,
      endLine,
      highlightStart: hlStart,
      highlightEnd: hlEnd,
      lines,
    };
  }

  private hydrateMetadataMaps(): void {
    this.filePathByNodeId.clear();
    this.exportedBySymbolId.clear();
    this.absPathByRelPath.clear();

    const db = PathloomDatabase.openExisting({ repositoryRoot: this.repositoryRoot });
    try {
      const repo = db.repositories.findByRootPath(this.repositoryRoot);
      if (!repo) return;

      for (const file of db.files.findByRepositoryId(repo.id)) {
        this.filePathByNodeId.set(createFileNodeId(file.relativePath), file.relativePath);
        this.absPathByRelPath.set(file.relativePath, file.absolutePath);
      }

      for (const sym of db.symbols.findByRepositoryId(repo.id)) {
        this.exportedBySymbolId.set(sym.stableId, sym.isExported);
      }
    } finally {
      db.close();
    }
  }

  private toNodeSummary(node: GraphNode): ApiNodeSummary {
    if (node.type === 'file') {
      return {
        id: node.id,
        type: 'file',
        name: path.posix.basename(node.relativePath),
        kind: 'file',
        filePath: node.relativePath,
        startLine: null,
        endLine: null,
        parentSymbolId: null,
        isExported: false,
        language: node.language,
      };
    }

    const filePath = this.filePathByNodeId.get(node.fileId) ?? node.fileId.replace(/^file:/, '');
    return {
      id: node.id,
      type: 'symbol',
      name: node.name,
      kind: node.kind,
      filePath,
      startLine: node.startLine,
      endLine: node.endLine,
      parentSymbolId: node.parentSymbolId,
      isExported: this.exportedBySymbolId.get(node.id) ?? false,
    };
  }
}

function toApiEdge(edge: GraphEdge): ApiEdge {
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    type: edge.type,
    resolutionStatus: edge.resolutionStatus,
    location: edge.location,
    metadata: edge.metadata,
  };
}
