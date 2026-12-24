import { createHash } from 'node:crypto';
import type {
  DependencyGraph,
  EdgeType,
  FileNode,
  GraphEdge,
  GraphNode,
  SymbolNode,
  UnresolvedRelationship,
} from './types.js';

export function createFileNodeId(relativePath: string): string {
  return `file:${normalizeGraphPath(relativePath)}`;
}

export function normalizeGraphPath(filePath: string): string {
  const posix = filePath.replace(/\\/g, '/').replace(/^\.\//, '');
  return posix.replace(/\/+/g, '/');
}

export function createStableEdgeId(type: EdgeType, source: string, target: string): string {
  const digest = createHash('sha256')
    .update(`${type}|${source}|${target}`)
    .digest('hex')
    .slice(0, 16);
  return `edge_${digest}`;
}

export class InMemoryDependencyGraph implements DependencyGraph {
  readonly repositoryRoot: string;
  readonly repositoryId: number;

  private readonly nodesMap = new Map<string, GraphNode>();
  private readonly edgesMap = new Map<string, GraphEdge>();
  private readonly outgoingEdgeIds = new Map<string, string[]>();
  private readonly incomingEdgeIds = new Map<string, string[]>();
  private readonly edgeDedupKeys = new Set<string>();
  private readonly unresolvedList: UnresolvedRelationship[] = [];
  private buildDurationMs = 0;

  constructor(repositoryRoot: string, repositoryId: number) {
    this.repositoryRoot = repositoryRoot;
    this.repositoryId = repositoryId;
  }

  addNode(node: GraphNode): void {
    if (this.nodesMap.has(node.id)) {
      return;
    }
    this.nodesMap.set(node.id, node);
    this.outgoingEdgeIds.set(node.id, []);
    this.incomingEdgeIds.set(node.id, []);
  }

  addEdge(edge: Omit<GraphEdge, 'id'>): GraphEdge | null {
    if (!this.nodesMap.has(edge.source) || !this.nodesMap.has(edge.target)) {
      return null;
    }

    const dedupKey = `${edge.type}|${edge.source}|${edge.target}`;
    if (this.edgeDedupKeys.has(dedupKey)) {
      return null;
    }

    const fullEdge: GraphEdge = {
      ...edge,
      id: createStableEdgeId(edge.type, edge.source, edge.target),
    };

    this.edgeDedupKeys.add(dedupKey);
    this.edgesMap.set(fullEdge.id, fullEdge);
    this.outgoingEdgeIds.get(edge.source)?.push(fullEdge.id);
    this.incomingEdgeIds.get(edge.target)?.push(fullEdge.id);
    return fullEdge;
  }

  addUnresolvedRelationship(relationship: UnresolvedRelationship): void {
    this.unresolvedList.push(relationship);
  }

  setBuildDurationMs(durationMs: number): void {
    this.buildDurationMs = durationMs;
  }

  hasNode(nodeId: string): boolean {
    return this.nodesMap.has(nodeId);
  }

  getNode(nodeId: string): GraphNode | undefined {
    return this.nodesMap.get(nodeId);
  }

  getEdge(edgeId: string): GraphEdge | undefined {
    return this.edgesMap.get(edgeId);
  }

  getNodes(): readonly GraphNode[] {
    return [...this.nodesMap.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  getFileNodes(): readonly FileNode[] {
    return [...this.nodesMap.values()]
      .filter((node): node is FileNode => node.type === 'file')
      .sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  }

  getSymbolNodes(): readonly SymbolNode[] {
    return [...this.nodesMap.values()]
      .filter((node): node is SymbolNode => node.type === 'symbol')
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  getEdges(): readonly GraphEdge[] {
    return [...this.edgesMap.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  getOutgoingEdges(nodeId: string, edgeTypes?: ReadonlySet<EdgeType>): readonly GraphEdge[] {
    const ids = this.outgoingEdgeIds.get(nodeId);
    if (!ids) {
      return [];
    }
    const result: GraphEdge[] = [];
    for (const id of ids) {
      const edge = this.edgesMap.get(id);
      if (edge && (!edgeTypes || edgeTypes.has(edge.type))) {
        result.push(edge);
      }
    }
    return result;
  }

  getIncomingEdges(nodeId: string, edgeTypes?: ReadonlySet<EdgeType>): readonly GraphEdge[] {
    const ids = this.incomingEdgeIds.get(nodeId);
    if (!ids) {
      return [];
    }
    const result: GraphEdge[] = [];
    for (const id of ids) {
      const edge = this.edgesMap.get(id);
      if (edge && (!edgeTypes || edgeTypes.has(edge.type))) {
        result.push(edge);
      }
    }
    return result;
  }

  getUnresolvedRelationships(): readonly UnresolvedRelationship[] {
    return [...this.unresolvedList];
  }

  getBuildDurationMs(): number {
    return this.buildDurationMs;
  }
}
