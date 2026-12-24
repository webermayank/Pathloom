import { PathloomError } from '@pathloom/shared';
import type { DependencyGraph, GraphEdge, TraversalOptions, TraversalResult } from '../types.js';

/**
 * Iterative Depth-First Search from `startNodeId` (avoids call-stack overflow on deep graphs).
 * Time complexity: O(V + E) over the visited subgraph.
 * Space complexity: O(V) for visited set and explicit stack.
 */
export function depthFirstSearch(
  graph: DependencyGraph,
  startNodeId: string,
  options: TraversalOptions = {},
): TraversalResult {
  if (!graph.hasNode(startNodeId)) {
    throw new PathloomError(`Start node not found in graph: ${startNodeId}`, 'NODE_NOT_FOUND');
  }

  const maxDepth = options.maxDepth ?? Number.POSITIVE_INFINITY;
  const edgeTypeFilter = options.edgeTypes ? new Set(options.edgeTypes) : undefined;

  const visited = new Set<string>();
  const visitedNodeIds: string[] = [];
  const traversedEdges: GraphEdge[] = [];
  const stack: Array<{ nodeId: string; depth: number; viaEdge: GraphEdge | null }> = [
    { nodeId: startNodeId, depth: 0, viaEdge: null },
  ];

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || visited.has(current.nodeId)) {
      continue;
    }

    visited.add(current.nodeId);
    visitedNodeIds.push(current.nodeId);
    if (current.viaEdge) {
      traversedEdges.push(current.viaEdge);
    }

    if (current.depth >= maxDepth) {
      continue;
    }

    const outgoing = [...graph.getOutgoingEdges(current.nodeId, edgeTypeFilter)].sort(
      (a, b) => a.target.localeCompare(b.target) || a.id.localeCompare(b.id),
    );

    for (let i = outgoing.length - 1; i >= 0; i -= 1) {
      const edge = outgoing[i];
      if (edge && !visited.has(edge.target)) {
        stack.push({
          nodeId: edge.target,
          depth: current.depth + 1,
          viaEdge: edge,
        });
      }
    }
  }

  return {
    startNodeId,
    visitedNodeIds,
    traversedEdges,
  };
}
