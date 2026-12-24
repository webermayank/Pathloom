import { PathloomError } from '@pathloom/shared';
import { describe, expect, it } from 'vitest';
import {
  InMemoryDependencyGraph,
  breadthFirstSearch,
  depthFirstSearch,
  findCycles,
  findShortestPath,
  getDirectDependencies,
  getDirectDependents,
  getGraphStats,
  getTransitiveDependencies,
  getTransitiveDependents,
  topologicalSort,
  type EdgeType,
  type FileNode,
} from '../src/graph/index.js';

function makeFileNode(id: string): FileNode {
  return {
    id,
    type: 'file',
    repositoryId: 1,
    fileId: 1,
    relativePath: id,
    language: 'typescript',
  };
}

function addImportEdge(
  graph: InMemoryDependencyGraph,
  source: string,
  target: string,
  type: EdgeType = 'IMPORTS',
) {
  return graph.addEdge({
    source,
    target,
    type,
    resolutionStatus: 'resolved',
    location: null,
    metadata: {},
  });
}

describe('Graph store & algorithms', () => {
  it('deduplicates identical edges and ignores edges referencing missing nodes', () => {
    const graph = new InMemoryDependencyGraph('/repo', 1);
    graph.addNode(makeFileNode('A'));
    graph.addNode(makeFileNode('B'));

    const first = addImportEdge(graph, 'A', 'B');
    const duplicate = addImportEdge(graph, 'A', 'B');
    const missingTarget = addImportEdge(graph, 'A', 'MISSING');

    expect(first).not.toBeNull();
    expect(duplicate).toBeNull();
    expect(missingTarget).toBeNull();
    expect(graph.getEdges()).toHaveLength(1);
  });

  it('handles empty graphs cleanly', () => {
    const graph = new InMemoryDependencyGraph('/empty', 1);
    const stats = getGraphStats(graph);
    const cycles = findCycles(graph);
    const topo = topologicalSort(graph);

    expect(stats.totalNodes).toBe(0);
    expect(stats.totalEdges).toBe(0);
    expect(stats.connectedComponents).toBe(0);
    expect(cycles.hasCycles).toBe(false);
    expect(cycles.cycles).toEqual([]);
    expect(topo).toEqual({ ordered: [], hasCycle: false, cycleNodes: [] });
  });

  it('performs BFS and DFS with depth limits, edge-type filters, cycles, and missing start nodes', () => {
    const graph = new InMemoryDependencyGraph('/repo', 1);
    for (const id of ['A', 'B', 'C', 'D', 'Z']) {
      graph.addNode(makeFileNode(id));
    }
    addImportEdge(graph, 'A', 'B', 'IMPORTS');
    addImportEdge(graph, 'A', 'C', 'RE_EXPORTS');
    addImportEdge(graph, 'B', 'D', 'IMPORTS');
    addImportEdge(graph, 'D', 'A', 'IMPORTS'); // cycle back to A

    const bfsAll = breadthFirstSearch(graph, 'A');
    expect(bfsAll.visitedNodeIds).toEqual(['A', 'B', 'C', 'D']);

    const bfsDepth1 = breadthFirstSearch(graph, 'A', { maxDepth: 1 });
    expect(bfsDepth1.visitedNodeIds).toEqual(['A', 'B', 'C']);

    const bfsImportsOnly = breadthFirstSearch(graph, 'A', { edgeTypes: ['IMPORTS'] });
    expect(bfsImportsOnly.visitedNodeIds).toEqual(['A', 'B', 'D']);

    const dfsAll = depthFirstSearch(graph, 'A');
    expect(dfsAll.visitedNodeIds).toEqual(['A', 'B', 'D', 'C']);

    expect(() => breadthFirstSearch(graph, 'NON_EXISTENT')).toThrow(PathloomError);
    expect(() => depthFirstSearch(graph, 'NON_EXISTENT')).toThrow(PathloomError);
  });

  it('handles large chains without call-stack overflow in iterative DFS and Tarjan cycles', () => {
    const graph = new InMemoryDependencyGraph('/large', 1);
    const length = 15000;
    for (let i = 0; i < length; i += 1) {
      graph.addNode(makeFileNode(`N${i}`));
    }
    for (let i = 0; i < length - 1; i += 1) {
      addImportEdge(graph, `N${i}`, `N${i + 1}`);
    }

    const dfs = depthFirstSearch(graph, 'N0');
    expect(dfs.visitedNodeIds).toHaveLength(length);

    const cycles = findCycles(graph);
    expect(cycles.hasCycles).toBe(false);
  });

  it('computes direct and transitive dependencies and dependents', () => {
    const graph = new InMemoryDependencyGraph('/repo', 1);
    for (const id of ['A', 'B', 'C', 'D', 'E']) {
      graph.addNode(makeFileNode(id));
    }
    addImportEdge(graph, 'A', 'B');
    addImportEdge(graph, 'A', 'C');
    addImportEdge(graph, 'B', 'D');
    addImportEdge(graph, 'C', 'D');
    addImportEdge(graph, 'D', 'E');

    expect(getDirectDependencies(graph, 'A').map((n) => n.id)).toEqual(['B', 'C']);
    expect(getTransitiveDependencies(graph, 'A').map((n) => n.id)).toEqual(['B', 'C', 'D', 'E']);
    expect(getTransitiveDependencies(graph, 'A', { maxDepth: 2 }).map((n) => n.id)).toEqual([
      'B',
      'C',
      'D',
    ]);

    expect(getDirectDependents(graph, 'D').map((n) => n.id)).toEqual(['B', 'C']);
    expect(getTransitiveDependents(graph, 'D').map((n) => n.id)).toEqual(['A', 'B', 'C']);
  });

  it('detects distinct directed cycles, self-loops, and ignores acyclic components', () => {
    const graph = new InMemoryDependencyGraph('/repo', 1);
    for (const id of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) {
      graph.addNode(makeFileNode(id));
    }
    // Cycle 1: A -> B -> C -> A
    addImportEdge(graph, 'A', 'B');
    addImportEdge(graph, 'B', 'C');
    addImportEdge(graph, 'C', 'A');
    // Cycle 2: D -> E -> D
    addImportEdge(graph, 'D', 'E');
    addImportEdge(graph, 'E', 'D');
    // Cycle 3: F -> F (self-loop)
    addImportEdge(graph, 'F', 'F');
    // Acyclic: G -> H
    addImportEdge(graph, 'G', 'H');

    const result = findCycles(graph);
    expect(result.hasCycles).toBe(true);
    expect(result.cycleCount).toBe(3);

    const cycleNodeSets = result.cycles.map((c) => [...c.nodes].sort().join(','));
    expect(cycleNodeSets).toEqual(['A,B,C', 'D,E', 'F']);
  });

  it('computes valid topological orderings for DAGs and detects cycles / self-loops', () => {
    const dag = new InMemoryDependencyGraph('/dag', 1);
    for (const id of ['A', 'B', 'C', 'D', 'X']) {
      dag.addNode(makeFileNode(id));
    }
    addImportEdge(dag, 'A', 'B');
    addImportEdge(dag, 'A', 'C');
    addImportEdge(dag, 'B', 'D');
    addImportEdge(dag, 'C', 'D');
    // X is a disconnected single node

    const topo = topologicalSort(dag);
    expect(topo.hasCycle).toBe(false);
    expect(topo.ordered).toHaveLength(5);

    for (const edge of dag.getEdges()) {
      expect(topo.ordered.indexOf(edge.source)).toBeLessThan(topo.ordered.indexOf(edge.target));
    }

    // Cyclic graph
    addImportEdge(dag, 'D', 'A');
    const cyclicTopo = topologicalSort(dag);
    expect(cyclicTopo.hasCycle).toBe(true);
    expect(cyclicTopo.ordered).toEqual([]);
    expect(cyclicTopo.cycleNodes.length).toBeGreaterThan(0);

    // Self-loop
    const selfLoopGraph = new InMemoryDependencyGraph('/self', 1);
    selfLoopGraph.addNode(makeFileNode('S'));
    addImportEdge(selfLoopGraph, 'S', 'S');
    expect(topologicalSort(selfLoopGraph).hasCycle).toBe(true);
  });

  it('finds shortest directed paths, handles edge filters, no-path, same-node, and missing nodes', () => {
    const graph = new InMemoryDependencyGraph('/path', 1);
    for (const id of ['A', 'B', 'C', 'D', 'E']) {
      graph.addNode(makeFileNode(id));
    }
    // Longer path: A -> B -> C -> D
    addImportEdge(graph, 'A', 'B', 'IMPORTS');
    addImportEdge(graph, 'B', 'C', 'IMPORTS');
    addImportEdge(graph, 'C', 'D', 'IMPORTS');
    // Shorter path via RE_EXPORTS: A -> D
    addImportEdge(graph, 'A', 'D', 'RE_EXPORTS');

    const shortestAll = findShortestPath(graph, 'A', 'D');
    expect(shortestAll.found).toBe(true);
    expect(shortestAll.nodes).toEqual(['A', 'D']);
    expect(shortestAll.length).toBe(1);

    const shortestImportsOnly = findShortestPath(graph, 'A', 'D', { edgeTypes: ['IMPORTS'] });
    expect(shortestImportsOnly.found).toBe(true);
    expect(shortestImportsOnly.nodes).toEqual(['A', 'B', 'C', 'D']);
    expect(shortestImportsOnly.length).toBe(3);

    const sameNode = findShortestPath(graph, 'A', 'A');
    expect(sameNode).toEqual({ found: true, nodes: ['A'], edges: [], length: 0 });

    const noPath = findShortestPath(graph, 'A', 'E');
    expect(noPath).toEqual({ found: false, nodes: [], edges: [], length: 0 });

    expect(() => findShortestPath(graph, 'MISSING', 'D')).toThrow(PathloomError);
    expect(() => findShortestPath(graph, 'A', 'MISSING')).toThrow(PathloomError);
  });
});
