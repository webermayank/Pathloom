import type {
  CycleDetectionOptions,
  CycleDetectionResult,
  CycleInfo,
  DependencyGraph,
  EdgeType,
  GraphEdge,
} from '../types.js';

/**
 * Detects directed elementary cycles using iterative Tarjan's SCC decomposition
 * followed by canonical cycle enumeration per cyclic SCC.
 * Time complexity: O(V + E) for SCC decomposition; O((V_scc + E_scc)(c + 1)) for cycle listing.
 */
export function findCycles(
  graph: DependencyGraph,
  options: CycleDetectionOptions = {},
): CycleDetectionResult {
  const edgeTypeFilter = options.edgeTypes ? new Set(options.edgeTypes) : undefined;
  const sccs = computeStronglyConnectedComponents(graph, edgeTypeFilter);

  const cycles: CycleInfo[] = [];

  for (const scc of sccs) {
    if (scc.length === 1) {
      const onlyNode = scc[0];
      if (!onlyNode) {
        continue;
      }
      const selfLoop = graph
        .getOutgoingEdges(onlyNode, edgeTypeFilter)
        .find((edge) => edge.target === onlyNode);
      if (selfLoop) {
        cycles.push({
          nodes: [onlyNode],
          edges: [selfLoop],
          edgeTypes: [selfLoop.type],
        });
      }
      continue;
    }

    const sccSet = new Set(scc);
    const orderedScc = [...scc].sort((a, b) => a.localeCompare(b));
    enumerateCyclesInScc(graph, orderedScc, sccSet, edgeTypeFilter, cycles);
  }

  return {
    hasCycles: cycles.length > 0,
    cycleCount: cycles.length,
    cycles,
  };
}

function computeStronglyConnectedComponents(
  graph: DependencyGraph,
  edgeTypeFilter: ReadonlySet<EdgeType> | undefined,
): string[][] {
  const nodes = graph.getNodes().map((node) => node.id);
  const indexMap = new Map<string, number>();
  const lowLinkMap = new Map<string, number>();
  const onStack = new Set<string>();
  const tarjanStack: string[] = [];
  const sccs: string[][] = [];
  let nextIndex = 0;

  interface Frame {
    readonly nodeId: string;
    readonly neighbors: readonly string[];
    neighborIdx: number;
  }

  for (const startId of nodes) {
    if (indexMap.has(startId)) {
      continue;
    }

    const callStack: Frame[] = [createFrame(startId)];

    while (callStack.length > 0) {
      const frame = callStack[callStack.length - 1];
      if (!frame) {
        break;
      }

      if (frame.neighborIdx < frame.neighbors.length) {
        const nextId = frame.neighbors[frame.neighborIdx];
        frame.neighborIdx += 1;
        if (!nextId) {
          continue;
        }

        if (!indexMap.has(nextId)) {
          callStack.push(createFrame(nextId));
        } else if (onStack.has(nextId)) {
          const currentLow = lowLinkMap.get(frame.nodeId) ?? 0;
          const neighborIdx = indexMap.get(nextId) ?? 0;
          lowLinkMap.set(frame.nodeId, Math.min(currentLow, neighborIdx));
        }
      } else {
        callStack.pop();
        const parent = callStack[callStack.length - 1];
        if (parent) {
          const parentLow = lowLinkMap.get(parent.nodeId) ?? 0;
          const childLow = lowLinkMap.get(frame.nodeId) ?? 0;
          lowLinkMap.set(parent.nodeId, Math.min(parentLow, childLow));
        }

        if (lowLinkMap.get(frame.nodeId) === indexMap.get(frame.nodeId)) {
          const component: string[] = [];
          while (tarjanStack.length > 0) {
            const member = tarjanStack.pop();
            if (!member) {
              break;
            }
            onStack.delete(member);
            component.push(member);
            if (member === frame.nodeId) {
              break;
            }
          }
          sccs.push(component);
        }
      }
    }
  }

  function createFrame(nodeId: string): Frame {
    indexMap.set(nodeId, nextIndex);
    lowLinkMap.set(nodeId, nextIndex);
    nextIndex += 1;
    tarjanStack.push(nodeId);
    onStack.add(nodeId);

    const neighbors = graph.getOutgoingEdges(nodeId, edgeTypeFilter).map((edge) => edge.target);
    return { nodeId, neighbors, neighborIdx: 0 };
  }

  return sccs;
}

function enumerateCyclesInScc(
  graph: DependencyGraph,
  orderedScc: readonly string[],
  sccSet: ReadonlySet<string>,
  edgeTypeFilter: ReadonlySet<EdgeType> | undefined,
  cyclesOut: CycleInfo[],
): void {
  const rankMap = new Map<string, number>();
  orderedScc.forEach((id, idx) => rankMap.set(id, idx));

  const seenCanonicalKeys = new Set<string>();

  for (let startRank = 0; startRank < orderedScc.length; startRank += 1) {
    const startNode = orderedScc[startRank];
    if (!startNode) {
      continue;
    }

    const blocked = new Set<string>();
    const blockedMap = new Map<string, Set<string>>();
    const pathNodes: string[] = [];
    const pathEdges: GraphEdge[] = [];

    const unblock = (nodeId: string): void => {
      blocked.delete(nodeId);
      const waiters = blockedMap.get(nodeId);
      if (waiters) {
        for (const waiter of waiters) {
          if (blocked.has(waiter)) {
            unblock(waiter);
          }
        }
        blockedMap.delete(nodeId);
      }
    };

    const circuit = (currentId: string): boolean => {
      let foundCycle = false;
      pathNodes.push(currentId);
      blocked.add(currentId);

      const outgoing = [...graph.getOutgoingEdges(currentId, edgeTypeFilter)]
        .filter((edge) => {
          if (!sccSet.has(edge.target)) {
            return false;
          }
          const targetRank = rankMap.get(edge.target);
          return targetRank !== undefined && targetRank >= startRank;
        })
        .sort((a, b) => a.target.localeCompare(b.target));

      for (const edge of outgoing) {
        if (edge.target === startNode) {
          const cycleNodes = [...pathNodes];
          const cycleEdges = [...pathEdges, edge];
          const key = cycleNodes.join('->');
          if (!seenCanonicalKeys.has(key)) {
            seenCanonicalKeys.add(key);
            const uniqueEdgeTypes = [...new Set(cycleEdges.map((e) => e.type))];
            cyclesOut.push({
              nodes: cycleNodes,
              edges: cycleEdges,
              edgeTypes: uniqueEdgeTypes,
            });
          }
          foundCycle = true;
        } else if (!blocked.has(edge.target)) {
          pathEdges.push(edge);
          if (circuit(edge.target)) {
            foundCycle = true;
          }
          pathEdges.pop();
        }
      }

      if (foundCycle) {
        unblock(currentId);
      } else {
        for (const edge of outgoing) {
          let waiters = blockedMap.get(edge.target);
          if (!waiters) {
            waiters = new Set<string>();
            blockedMap.set(edge.target, waiters);
          }
          waiters.add(currentId);
        }
      }

      pathNodes.pop();
      return foundCycle;
    };

    circuit(startNode);
  }
}
