import { MarkerType, type Edge, type Node } from '@xyflow/react';
import type { ApiEdge, ApiNodeSummary, EdgeType, GraphSliceResponse } from '../types.js';

export type DensityMode = 'comfortable' | 'compact';

export interface FlowNodeData extends Record<string, unknown> {
  readonly summary: ApiNodeSummary;
  readonly isSelected: boolean;
  readonly isNeighbor: boolean;
  readonly isDimmed: boolean;
  readonly isPulsing: boolean;
  readonly density: DensityMode;
  readonly incomingCount: number;
  readonly outgoingCount: number;
}

export type PathloomFlowNode = Node<FlowNodeData, 'pathloom'>;
export type PathloomFlowEdge = Edge<{ readonly raw: ApiEdge }>;

export const ALL_EDGE_TYPES: readonly EdgeType[] = [
  'IMPORTS',
  'RE_EXPORTS',
  'CALLS',
  'CONTAINS',
  'EXTENDS',
  'IMPLEMENTS',
];

export const ALL_NODE_KINDS: readonly string[] = [
  'file',
  'function',
  'arrow_function',
  'method',
  'constructor',
  'class',
  'interface',
  'type_alias',
  'enum',
  'variable',
  'property',
];

export const EDGE_COLORS: Readonly<Record<EdgeType, string>> = {
  IMPORTS: '#7C9CBF',
  RE_EXPORTS: '#6F9EA8',
  CALLS: '#8DB38B',
  CONTAINS: '#6F7682',
  EXTENDS: '#C9A66B',
  IMPLEMENTS: '#A896B8',
};

export function mergeGraphSlices(
  existingNodes: readonly ApiNodeSummary[],
  existingEdges: readonly ApiEdge[],
  incoming: GraphSliceResponse,
): { nodes: ApiNodeSummary[]; edges: ApiEdge[] } {
  const nodeMap = new Map<string, ApiNodeSummary>();
  for (const node of existingNodes) nodeMap.set(node.id, node);
  for (const node of incoming.nodes) nodeMap.set(node.id, node);

  const edgeMap = new Map<string, ApiEdge>();
  for (const edge of existingEdges) edgeMap.set(edge.id, edge);
  for (const edge of incoming.edges) edgeMap.set(edge.id, edge);

  return {
    nodes: [...nodeMap.values()],
    edges: [...edgeMap.values()],
  };
}

export function buildFlowElements(
  rawNodes: readonly ApiNodeSummary[],
  rawEdges: readonly ApiEdge[],
  positions: ReadonlyMap<string, { x: number; y: number }>,
  options: {
    readonly enabledNodeKinds: ReadonlySet<string>;
    readonly enabledEdgeTypes: ReadonlySet<EdgeType>;
    readonly selectedNodeId: string | null;
    readonly selectedEdgeId: string | null;
    readonly pulsingNodeId?: string | null;
    readonly density?: DensityMode;
  },
): { nodes: PathloomFlowNode[]; edges: PathloomFlowEdge[] } {
  const density = options.density ?? 'comfortable';
  const visibleNodeIds = new Set<string>();
  const filteredRawNodes = rawNodes.filter((n) => {
    const keep = options.enabledNodeKinds.has(n.kind);
    if (keep) visibleNodeIds.add(n.id);
    return keep;
  });

  const filteredRawEdges = rawEdges.filter(
    (e) =>
      options.enabledEdgeTypes.has(e.type) &&
      visibleNodeIds.has(e.source) &&
      visibleNodeIds.has(e.target),
  );

  const incomingCountMap = new Map<string, number>();
  const outgoingCountMap = new Map<string, number>();
  for (const edge of filteredRawEdges) {
    outgoingCountMap.set(edge.source, (outgoingCountMap.get(edge.source) ?? 0) + 1);
    incomingCountMap.set(edge.target, (incomingCountMap.get(edge.target) ?? 0) + 1);
  }

  const neighborIds = new Set<string>();
  const connectedEdgeIds = new Set<string>();

  if (options.selectedNodeId) {
    for (const edge of filteredRawEdges) {
      if (edge.source === options.selectedNodeId) {
        neighborIds.add(edge.target);
        connectedEdgeIds.add(edge.id);
      } else if (edge.target === options.selectedNodeId) {
        neighborIds.add(edge.source);
        connectedEdgeIds.add(edge.id);
      }
    }
  } else if (options.selectedEdgeId) {
    const selectedEdge = filteredRawEdges.find((e) => e.id === options.selectedEdgeId);
    if (selectedEdge) {
      neighborIds.add(selectedEdge.source);
      neighborIds.add(selectedEdge.target);
      connectedEdgeIds.add(selectedEdge.id);
    }
  }

  const hasSelection = options.selectedNodeId !== null || options.selectedEdgeId !== null;

  const nodes: PathloomFlowNode[] = filteredRawNodes.map((summary, idx) => {
    const isSelected = summary.id === options.selectedNodeId;
    const isNeighbor = neighborIds.has(summary.id);
    const isDimmed = hasSelection && !isSelected && !isNeighbor;
    const isPulsing = summary.id === options.pulsingNodeId;
    const pos = positions.get(summary.id) ?? {
      x: (idx % 6) * 268,
      y: Math.floor(idx / 6) * 100,
    };

    return {
      id: summary.id,
      type: 'pathloom',
      position: pos,
      data: {
        summary,
        isSelected,
        isNeighbor,
        isDimmed,
        isPulsing,
        density,
        incomingCount: incomingCountMap.get(summary.id) ?? 0,
        outgoingCount: outgoingCountMap.get(summary.id) ?? 0,
      },
      selected: isSelected,
    };
  });

  const edges: PathloomFlowEdge[] = filteredRawEdges.map((edge) => {
    const isSelectedEdge = edge.id === options.selectedEdgeId;
    const isConnected = connectedEdgeIds.has(edge.id);
    const isDimmed = hasSelection && !isConnected;
    const baseColor = EDGE_COLORS[edge.type];
    const isUnresolved = edge.resolutionStatus !== 'resolved';

    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      type: 'smoothstep',
      animated: isConnected && !isUnresolved && edge.type === 'CALLS',
      selected: isSelectedEdge,
      label: isSelectedEdge || isConnected ? edge.type : undefined,
      labelStyle: {
        fill: '#E6E8EB',
        fontSize: 10,
        fontWeight: 500,
      },
      labelBgPadding: [5, 2],
      labelBgBorderRadius: 4,
      labelBgStyle: {
        fill: '#25282D',
        fillOpacity: 0.96,
        stroke: isSelectedEdge ? '#5FB3A1' : baseColor,
        strokeWidth: 0.75,
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: isDimmed ? '#3A3F47' : isConnected ? baseColor : '#5A616D',
        width: isConnected ? 13 : 11,
        height: isConnected ? 13 : 11,
      },
      style: {
        stroke: isDimmed ? '#2E3238' : isSelectedEdge ? '#5FB3A1' : baseColor,
        strokeWidth: isSelectedEdge ? 2.2 : isConnected ? 1.8 : 1,
        strokeDasharray: isUnresolved ? '5 4' : edge.type === 'CONTAINS' ? '2 3' : undefined,
        opacity: isDimmed ? 0.14 : isConnected ? 0.95 : 0.36,
      },
      data: { raw: edge },
    };
  });

  return { nodes, edges };
}
