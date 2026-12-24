import { PathloomError } from '@pathloom/shared';
import type {
  DependencyGraph,
  GraphEdge,
  ShortestPathOptions,
  ShortestPathResult,
} from '../types.js';

/**
 * Finds the shortest unweighted directed path between `sourceId` and `targetId` using BFS.
 * Time complexity: O(V + E).
 * Space complexity: O(V).
 */
export function findShortestPath(
  graph: DependencyGraph,
  sourceId: string,
  targetId: string,
  options: ShortestPathOptions = {},
): ShortestPathResult {
  if (!graph.hasNode(sourceId)) {
    throw new PathloomError(`Source node not found in graph: ${sourceId}`, 'NODE_NOT_FOUND');
  }
  if (!graph.hasNode(targetId)) {
    throw new PathloomError(`Target node not found in graph: ${targetId}`, 'NODE_NOT_FOUND');
  }

  if (sourceId === targetId) {
    return {
      found: true,
      nodes: [sourceId],
      edges: [],
      length: 0,
    };
  }

  const edgeTypeFilter = options.edgeTypes ? new Set(options.edgeTypes) : undefined;
  const visited = new Set<string>([sourceId]);
  const parentEdgeByNode = new Map<string, GraphEdge>();
  const queue: string[] = [sourceId];
  let head = 0;

  while (head < queue.length) {
    const currentId = queue[head];
    head += 1;
    if (!currentId) {
      continue;
    }

    const outgoing = [...graph.getOutgoingEdges(currentId, edgeTypeFilter)].sort(
      (a, b) => a.target.localeCompare(b.target) || a.id.localeCompare(b.id),
    );

    for (const edge of outgoing) {
      if (visited.has(edge.target)) {
        continue;
      }

      visited.add(edge.target);
      parentEdgeByNode.set(edge.target, edge);

      if (edge.target === targetId) {
        return reconstructPath(sourceId, targetId, parentEdgeByNode);
      }

      queue.push(edge.target);
    }
  }

  return {
    found: false,
    nodes: [],
    edges: [],
    length: 0,
  };
}

function reconstructPath(
  sourceId: string,
  targetId: string,
  parentEdgeByNode: ReadonlyMap<string, GraphEdge>,
): ShortestPathResult {
  const reversedEdges: GraphEdge[] = [];
  const reversedNodes: string[] = [targetId];

  let cursor = targetId;
  while (cursor !== sourceId) {
    const edge = parentEdgeByNode.get(cursor);
    if (!edge) {
      break;
    }
    reversedEdges.push(edge);
    reversedNodes.push(edge.source);
    cursor = edge.source;
  }

  const nodes = reversedNodes.reverse();
  const edges = reversedEdges.reverse();

  return {
    found: true,
    nodes,
    edges,
    length: edges.length,
  };
}
