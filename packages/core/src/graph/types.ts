export type EdgeType = 'IMPORTS' | 'CALLS' | 'CONTAINS' | 'EXTENDS' | 'IMPLEMENTS' | 'RE_EXPORTS';

export type NodeType = 'file' | 'symbol';

export interface FileNode {
  readonly id: string;
  readonly type: 'file';
  readonly repositoryId: number;
  readonly fileId: number;
  readonly relativePath: string;
  readonly language: string;
}

export interface SymbolNode {
  readonly id: string;
  readonly type: 'symbol';
  readonly fileId: string;
  readonly name: string;
  readonly kind: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly parentSymbolId: string | null;
}

export type GraphNode = FileNode | SymbolNode;

export interface EdgeLocation {
  readonly startLine: number;
  readonly startColumn: number;
  readonly endLine: number;
  readonly endColumn: number;
}

export type EdgeResolutionStatus = 'resolved' | 'syntactic' | 'unresolved' | 'external';

export interface GraphEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly type: EdgeType;
  readonly resolutionStatus: EdgeResolutionStatus;
  readonly location: EdgeLocation | null;
  readonly metadata: Readonly<Record<string, string | number | boolean | null>>;
}

export interface UnresolvedRelationship {
  readonly type: EdgeType;
  readonly sourceId: string;
  readonly targetSpecifier: string;
  readonly resolutionStatus: 'unresolved' | 'external' | 'syntactic';
  readonly location: EdgeLocation | null;
  readonly metadata: Readonly<Record<string, string | number | boolean | null>>;
}

export interface DependencyGraph {
  readonly repositoryRoot: string;
  readonly repositoryId: number;
  hasNode(nodeId: string): boolean;
  getNode(nodeId: string): GraphNode | undefined;
  getEdge(edgeId: string): GraphEdge | undefined;
  getNodes(): readonly GraphNode[];
  getFileNodes(): readonly FileNode[];
  getSymbolNodes(): readonly SymbolNode[];
  getEdges(): readonly GraphEdge[];
  getOutgoingEdges(nodeId: string, edgeTypes?: ReadonlySet<EdgeType>): readonly GraphEdge[];
  getIncomingEdges(nodeId: string, edgeTypes?: ReadonlySet<EdgeType>): readonly GraphEdge[];
  getUnresolvedRelationships(): readonly UnresolvedRelationship[];
  getBuildDurationMs(): number;
}

export interface TraversalOptions {
  readonly maxDepth?: number;
  readonly edgeTypes?: readonly EdgeType[];
}

export interface TraversalResult {
  readonly startNodeId: string;
  readonly visitedNodeIds: readonly string[];
  readonly traversedEdges: readonly GraphEdge[];
}

export interface CycleDetectionOptions {
  readonly edgeTypes?: readonly EdgeType[];
}

export interface CycleInfo {
  readonly nodes: readonly string[];
  readonly edges: readonly GraphEdge[];
  readonly edgeTypes: readonly EdgeType[];
}

export interface CycleDetectionResult {
  readonly hasCycles: boolean;
  readonly cycleCount: number;
  readonly cycles: readonly CycleInfo[];
}

export interface TopologicalSortOptions {
  readonly edgeTypes?: readonly EdgeType[];
  readonly nodeFilter?: (node: GraphNode) => boolean;
}

export interface TopologicalSortResult {
  readonly ordered: readonly string[];
  readonly hasCycle: boolean;
  readonly cycleNodes: readonly string[];
}

export interface ShortestPathOptions {
  readonly edgeTypes?: readonly EdgeType[];
}

export interface ShortestPathResult {
  readonly found: boolean;
  readonly nodes: readonly string[];
  readonly edges: readonly GraphEdge[];
  readonly length: number;
}

export interface GraphStats {
  readonly repositoryRoot: string;
  readonly totalNodes: number;
  readonly fileNodes: number;
  readonly symbolNodes: number;
  readonly totalEdges: number;
  readonly edgeCountsByType: Readonly<Record<EdgeType, number>>;
  readonly resolvedRelationshipsCount: number;
  readonly unresolvedRelationshipsCount: number;
  readonly connectedComponents: number;
  readonly buildDurationMs: number;
}

export interface DependencyQueryOptions {
  readonly maxDepth?: number;
  readonly edgeTypes?: readonly EdgeType[];
}
