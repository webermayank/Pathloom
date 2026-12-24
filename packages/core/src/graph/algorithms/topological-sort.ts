import type { DependencyGraph, TopologicalSortOptions, TopologicalSortResult } from '../types.js';

/**
 * Kahn's topological sort algorithm with deterministic lexicographical ordering.
 * Returns `{ ordered: [], hasCycle: true, cycleNodes }` if the subgraph contains a cycle.
 * Time complexity: O((V + E) log V) due to deterministic ready-node ordering.
 * Space complexity: O(V + E).
 */
export function topologicalSort(
  graph: DependencyGraph,
  options: TopologicalSortOptions = {},
): TopologicalSortResult {
  const edgeTypeFilter = options.edgeTypes ? new Set(options.edgeTypes) : undefined;
  const nodes = options.nodeFilter ? graph.getNodes().filter(options.nodeFilter) : graph.getNodes();

  const nodeIds = new Set(nodes.map((n) => n.id));
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();

  for (const id of nodeIds) {
    inDegree.set(id, 0);
    adjacency.set(id, []);
  }

  for (const id of nodeIds) {
    const outgoing = graph.getOutgoingEdges(id, edgeTypeFilter);
    for (const edge of outgoing) {
      if (!nodeIds.has(edge.target)) {
        continue;
      }
      adjacency.get(id)?.push(edge.target);
      inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
    }
  }

  const ready: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      ready.push(id);
    }
  }
  ready.sort((a, b) => a.localeCompare(b));

  const ordered: string[] = [];

  while (ready.length > 0) {
    const current = ready.shift();
    if (!current) {
      break;
    }
    ordered.push(current);

    const neighbors = adjacency.get(current) ?? [];
    let addedReady = false;
    for (const neighbor of neighbors) {
      const nextDeg = (inDegree.get(neighbor) ?? 0) - 1;
      inDegree.set(neighbor, nextDeg);
      if (nextDeg === 0) {
        ready.push(neighbor);
        addedReady = true;
      }
    }
    if (addedReady) {
      ready.sort((a, b) => a.localeCompare(b));
    }
  }

  if (ordered.length < nodeIds.size) {
    const orderedSet = new Set(ordered);
    const cycleNodes = [...nodeIds]
      .filter((id) => !orderedSet.has(id))
      .sort((a, b) => a.localeCompare(b));

    return {
      ordered: [],
      hasCycle: true,
      cycleNodes,
    };
  }

  return {
    ordered,
    hasCycle: false,
    cycleNodes: [],
  };
}
