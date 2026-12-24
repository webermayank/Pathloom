import { describe, expect, it } from 'vitest';
import {
  computeGraphLayout,
  placeNeighborsAroundAnchor,
  selectFocusedInitialSlice,
} from '../src/graph/layout.js';
import {
  ALL_EDGE_TYPES,
  ALL_NODE_KINDS,
  buildFlowElements,
  mergeGraphSlices,
} from '../src/graph/transform.js';
import type { ApiEdge, ApiNodeSummary } from '../src/types.js';

const sampleNodes: ApiNodeSummary[] = [
  {
    id: 'file:src/a.ts',
    type: 'file',
    name: 'a.ts',
    kind: 'file',
    filePath: 'src/a.ts',
    startLine: null,
    endLine: null,
    parentSymbolId: null,
    isExported: false,
  },
  {
    id: 'sym_fn',
    type: 'symbol',
    name: 'run',
    kind: 'function',
    filePath: 'src/a.ts',
    startLine: 1,
    endLine: 5,
    parentSymbolId: null,
    isExported: true,
  },
  {
    id: 'file:src/b.ts',
    type: 'file',
    name: 'b.ts',
    kind: 'file',
    filePath: 'src/b.ts',
    startLine: null,
    endLine: null,
    parentSymbolId: null,
    isExported: false,
  },
];

const sampleEdges: ApiEdge[] = [
  {
    id: 'edge_1',
    source: 'file:src/a.ts',
    target: 'file:src/b.ts',
    type: 'IMPORTS',
    resolutionStatus: 'resolved',
    location: null,
    metadata: {},
  },
  {
    id: 'edge_2',
    source: 'file:src/a.ts',
    target: 'sym_fn',
    type: 'CONTAINS',
    resolutionStatus: 'resolved',
    location: null,
    metadata: {},
  },
  {
    id: 'edge_3',
    source: 'sym_fn',
    target: 'file:src/b.ts',
    type: 'CALLS',
    resolutionStatus: 'syntactic',
    location: null,
    metadata: {},
  },
];

describe('Dashboard graph transforms & layouts', () => {
  it('merges graph slices without creating duplicate nodes or edges', () => {
    const merged = mergeGraphSlices(sampleNodes, sampleEdges, {
      nodes: [sampleNodes[0]!, sampleNodes[1]!],
      edges: [sampleEdges[0]!],
    });
    expect(merged.nodes).toHaveLength(3);
    expect(merged.edges).toHaveLength(3);
  });

  it('highlights selected node neighbors, dims unrelated nodes, and styles unresolved edges with dashes', () => {
    const positions = computeGraphLayout(sampleNodes, sampleEdges, 'hierarchical');
    const { nodes, edges } = buildFlowElements(sampleNodes, sampleEdges, positions, {
      enabledNodeKinds: new Set(ALL_NODE_KINDS),
      enabledEdgeTypes: new Set(ALL_EDGE_TYPES),
      selectedNodeId: 'file:src/b.ts',
      selectedEdgeId: null,
      pulsingNodeId: 'file:src/b.ts',
      density: 'compact',
    });

    const nodeB = nodes.find((n) => n.id === 'file:src/b.ts');
    const nodeA = nodes.find((n) => n.id === 'file:src/a.ts');
    expect(nodeB?.data.isSelected).toBe(true);
    expect(nodeB?.data.isPulsing).toBe(true);
    expect(nodeB?.data.density).toBe('compact');
    expect(nodeA?.data.isNeighbor).toBe(true);

    const syntacticEdge = edges.find((e) => e.id === 'edge_3');
    expect(syntacticEdge?.style?.strokeDasharray).toBe('5 4');
  });

  it('computes finite positions for hierarchical, circular, and force layouts', () => {
    for (const mode of ['hierarchical', 'circular', 'force'] as const) {
      const positions = computeGraphLayout(sampleNodes, sampleEdges, mode);
      expect(positions.size).toBe(3);
      for (const pos of positions.values()) {
        expect(Number.isFinite(pos.x)).toBe(true);
        expect(Number.isFinite(pos.y)).toBe(true);
      }
    }
  });

  it('selects the most connected hub files for the focused initial graph slice', () => {
    const focused = selectFocusedInitialSlice(sampleNodes, sampleEdges, 2);
    expect(focused.nodes).toHaveLength(2);
    const ids = new Set(focused.nodes.map((n) => n.id));
    expect(ids.has('file:src/a.ts')).toBe(true);
    expect(focused.edges.every((e) => ids.has(e.source) && ids.has(e.target))).toBe(true);
  });

  it('places newly expanded neighbors around the anchor without moving existing nodes', () => {
    const existing = new Map<string, { x: number; y: number }>([
      ['file:src/b.ts', { x: 400, y: 200 }],
    ]);

    const next = placeNeighborsAroundAnchor(existing, 'file:src/b.ts', sampleNodes, sampleEdges);

    expect(next.get('file:src/b.ts')).toEqual({ x: 400, y: 200 });
    expect(next.size).toBe(3);

    const incomingPos = next.get('file:src/a.ts');
    expect(incomingPos).toBeDefined();
    expect(incomingPos!.x).toBeLessThan(400);
  });
});
