import { PathloomError } from '@pathloom/shared';
import type { DependencyGraph, DependencyQueryOptions, GraphNode } from '../types.js';

export function getDirectDependents(
  graph: DependencyGraph,
  nodeId: string,
  options: Pick<DependencyQueryOptions, 'edgeTypes'> = {},
): readonly GraphNode[] {
  if (!graph.hasNode(nodeId)) {
    throw new PathloomError(`Node not found in graph: ${nodeId}`, 'NODE_NOT_FOUND');
  }

  const edgeTypeFilter = options.edgeTypes ? new Set(options.edgeTypes) : undefined;
  const seen = new Set<string>();
  const result: GraphNode[] = [];

  for (const edge of graph.getIncomingEdges(nodeId, edgeTypeFilter)) {
    if (seen.has(edge.source)) {
      continue;
    }
    const sourceNode = graph.getNode(edge.source);
    if (sourceNode) {
      seen.add(edge.source);
      result.push(sourceNode);
    }
  }

  return result.sort((a, b) => a.id.localeCompare(b.id));
}

export function getTransitiveDependents(
  graph: DependencyGraph,
  nodeId: string,
  options: DependencyQueryOptions = {},
): readonly GraphNode[] {
  if (!graph.hasNode(nodeId)) {
    throw new PathloomError(`Node not found in graph: ${nodeId}`, 'NODE_NOT_FOUND');
  }

  const maxDepth = options.maxDepth ?? Number.POSITIVE_INFINITY;
  const edgeTypeFilter = options.edgeTypes ? new Set(options.edgeTypes) : undefined;

  const visited = new Set<string>([nodeId]);
  const result: GraphNode[] = [];
  const queue: Array<{ id: string; depth: number }> = [{ id: nodeId, depth: 0 }];
  let head = 0;

  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    if (!current || current.depth >= maxDepth) {
      continue;
    }

    for (const edge of graph.getIncomingEdges(current.id, edgeTypeFilter)) {
      if (visited.has(edge.source)) {
        continue;
      }
      visited.add(edge.source);
      const sourceNode = graph.getNode(edge.source);
      if (sourceNode) {
        result.push(sourceNode);
        queue.push({ id: edge.source, depth: current.depth + 1 });
      }
    }
  }

  return result.sort((a, b) => a.id.localeCompare(b.id));
}
