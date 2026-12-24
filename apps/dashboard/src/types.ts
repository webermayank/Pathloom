export type EdgeType = 'IMPORTS' | 'CALLS' | 'CONTAINS' | 'EXTENDS' | 'IMPLEMENTS' | 'RE_EXPORTS';

export type LayoutMode = 'hierarchical' | 'force' | 'circular';

export type NavSection = 'graph' | 'overview' | 'search' | 'symbols' | 'analysis';

export type ExpandDirection =
  | 'callers'
  | 'callees'
  | 'dependencies'
  | 'dependents'
  | 'contains'
  | 'parent'
  | 'inheritance'
  | 'neighborhood';

export interface EdgeLocation {
  readonly startLine: number;
  readonly startColumn: number;
  readonly endLine: number;
  readonly endColumn: number;
}

export interface ApiNodeSummary {
  readonly id: string;
  readonly type: 'file' | 'symbol';
  readonly name: string;
  readonly kind: string;
  readonly filePath: string;
  readonly startLine: number | null;
  readonly endLine: number | null;
  readonly parentSymbolId: string | null;
  readonly isExported: boolean;
  readonly language?: string;
}

export interface ApiEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly type: EdgeType;
  readonly resolutionStatus: 'resolved' | 'syntactic' | 'unresolved' | 'external';
  readonly location: EdgeLocation | null;
  readonly metadata: Readonly<Record<string, string | number | boolean | null>>;
}

export interface ApiUnresolvedRelationship {
  readonly type: EdgeType;
  readonly sourceId: string;
  readonly targetSpecifier: string;
  readonly resolutionStatus: 'unresolved' | 'external' | 'syntactic';
  readonly location: EdgeLocation | null;
  readonly metadata: Readonly<Record<string, string | number | boolean | null>>;
}

export interface GraphSliceResponse {
  readonly nodes: readonly ApiNodeSummary[];
  readonly edges: readonly ApiEdge[];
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

export interface OverviewResponse {
  readonly repositoryName: string;
  readonly repositoryRoot: string;
  readonly stats: GraphStats;
  readonly cycles: {
    readonly hasCycles: boolean;
    readonly cycleCount: number;
    readonly items: ReadonlyArray<{
      readonly nodes: readonly ApiNodeSummary[];
      readonly edgeTypes: readonly EdgeType[];
    }>;
  };
}

export interface NodeDetailsResponse {
  readonly node: ApiNodeSummary;
  readonly absolutePath: string;
  readonly relationships: {
    readonly calls: readonly ApiNodeSummary[];
    readonly calledBy: readonly ApiNodeSummary[];
    readonly imports: readonly ApiNodeSummary[];
    readonly importedBy: readonly ApiNodeSummary[];
    readonly contains: readonly ApiNodeSummary[];
    readonly parent: readonly ApiNodeSummary[];
    readonly inheritance: readonly ApiNodeSummary[];
  };
  readonly unresolved: readonly ApiUnresolvedRelationship[];
}

export interface EdgeDetailsResponse {
  readonly edge: ApiEdge;
  readonly sourceNode: ApiNodeSummary | null;
  readonly targetNode: ApiNodeSummary | null;
}

export interface SourceLine {
  readonly lineNumber: number;
  readonly text: string;
  readonly highlighted: boolean;
}

export interface SourceResponse {
  readonly filePath: string;
  readonly absolutePath: string;
  readonly totalLines: number;
  readonly startLine: number;
  readonly endLine: number;
  readonly highlightStart: number | null;
  readonly highlightEnd: number | null;
  readonly lines: readonly SourceLine[];
}

export interface DashboardSearchHit {
  readonly nodeId: string;
  readonly docKind: 'file' | 'symbol';
  readonly name: string;
  readonly kind: string;
  readonly filePath: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly score: number;
  readonly matchCategory: string;
  readonly snippet: string;
}

export interface SymbolListResponse {
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
  readonly items: readonly ApiNodeSummary[];
}

export interface AiStatusResponse {
  readonly configured: boolean;
  readonly ready: boolean;
  readonly provider: 'ollama' | 'openai' | 'openai-compatible' | 'gemini' | null;
  readonly model: string | null;
  readonly isRemote: boolean;
  readonly credentialSource: 'none' | 'env' | 'keychain' | 'missing';
  readonly remoteConsentGranted: boolean;
}

export interface AiExplainResponse {
  readonly explanation: string;
  readonly provider: 'ollama' | 'openai' | 'openai-compatible' | 'gemini';
  readonly model: string;
  readonly isRemote: boolean;
  readonly durationMs: number;
  readonly contextTruncated: boolean;
  readonly relationshipsIncluded: number;
  readonly secretsRedacted: boolean;
  readonly redactionCount: number;
}
