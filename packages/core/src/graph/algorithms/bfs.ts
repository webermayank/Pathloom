import { PathloomError } from '@pathloom/shared';
import type { DependencyGraph, GraphEdge, TraversalOptions, TraversalResult } from '../types.js';

/**
 * Breadth-First Search from `startNodeId`.
 * Time complexity: O(V + E) over the visited subgraph.
 * Space complexity: O(V) for visited set and queue.
 */
export function breadthFirstSearch(
  graph: DependencyGraph,
  startNodeId: string,
  options: TraversalOptions = {},
): TraversalResult {
  if (!graph.hasNode(startNodeId)) {
    throw new PathloomError(`Start node not found in graph: ${startNodeId}`, 'NODE_NOT_FOUND');
  }

  const maxDepth = options.maxDepth ?? Number.POSITIVE_INFINITY;
  const edgeTypeFilter = options.edgeTypes ? new Set(options.edgeTypes) : undefined;

  const visited = new Set<string>([startNodeId]);
  const visitedNodeIds: string[] = [startNodeId];
  const traversedEdges: GraphEdge[] = [];
  const queue: Array<{ nodeId: string; depth: number }> = [{ nodeId: startNodeId, depth: 0 }];
  let head = 0;

  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    if (!current || current.depth >= maxDepth) {
      continue;
    }

    const outgoing = [...graph.getOutgoingEdges(current.nodeId, edgeTypeFilter)].sort(
      (a, b) => a.target.localeCompare(b.target) || a.id.localeCompare(b.id),
    );

    for (const edge of outgoing) {
      if (visited.has(edge.target)) {
        continue;
      }
      visited.add(edge.target);
      visitedNodeIds.push(edge.target);
      traversedEdges.push(edge);
      queue.push({ nodeId: edge.target, depth: current.depth + 1 });
    }
  }

  return {
    startNodeId,
    visitedNodeIds,
    traversedEdges,
  };
}
