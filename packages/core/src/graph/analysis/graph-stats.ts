import type { DependencyGraph, EdgeType, GraphStats } from '../types.js';

export function getGraphStats(graph: DependencyGraph): GraphStats {
  const nodes = graph.getNodes();
  const fileNodes = graph.getFileNodes();
  const symbolNodes = graph.getSymbolNodes();
  const edges = graph.getEdges();
  const unresolved = graph.getUnresolvedRelationships();

  const edgeCountsByType: Record<EdgeType, number> = {
    IMPORTS: 0,
    CALLS: 0,
    CONTAINS: 0,
    EXTENDS: 0,
    IMPLEMENTS: 0,
    RE_EXPORTS: 0,
  };

  for (const edge of edges) {
    edgeCountsByType[edge.type] += 1;
  }

  const connectedComponents = countWeaklyConnectedComponents(graph);

  return {
    repositoryRoot: graph.repositoryRoot,
    totalNodes: nodes.length,
    fileNodes: fileNodes.length,
    symbolNodes: symbolNodes.length,
    totalEdges: edges.length,
    edgeCountsByType,
    resolvedRelationshipsCount: edges.length,
    unresolvedRelationshipsCount: unresolved.length,
    connectedComponents,
    buildDurationMs: graph.getBuildDurationMs(),
  };
}

function countWeaklyConnectedComponents(graph: DependencyGraph): number {
  const nodes = graph.getNodes();
  const visited = new Set<string>();
  let components = 0;

  for (const node of nodes) {
    if (visited.has(node.id)) {
      continue;
    }

    components += 1;
    const queue: string[] = [node.id];
    visited.add(node.id);
    let head = 0;

    while (head < queue.length) {
      const currentId = queue[head];
      head += 1;
      if (!currentId) {
        continue;
      }

      for (const edge of graph.getOutgoingEdges(currentId)) {
        if (!visited.has(edge.target)) {
          visited.add(edge.target);
          queue.push(edge.target);
        }
      }
      for (const edge of graph.getIncomingEdges(currentId)) {
        if (!visited.has(edge.source)) {
          visited.add(edge.source);
          queue.push(edge.source);
        }
      }
    }
  }

  return components;
}
