import dagre from '@dagrejs/dagre';
import type { ApiEdge, ApiNodeSummary, LayoutMode } from '../types.js';

export const NODE_WIDTH = 256;
export const NODE_HEIGHT = 72;

export function computeGraphLayout(
  nodes: readonly ApiNodeSummary[],
  edges: readonly ApiEdge[],
  mode: LayoutMode,
): Map<string, { x: number; y: number }> {
  if (nodes.length === 0) {
    return new Map();
  }

  switch (mode) {
    case 'hierarchical':
      return computeHierarchicalLayout(nodes, edges);
    case 'circular':
      return computeCircularLayout(nodes);
    case 'force':
      return computeForceLayout(nodes, edges);
  }
}

export function selectFocusedInitialSlice(
  nodes: readonly ApiNodeSummary[],
  edges: readonly ApiEdge[],
  maxNodes = 16,
): { nodes: ApiNodeSummary[]; edges: ApiEdge[] } {
  if (nodes.length <= maxNodes) {
    return { nodes: [...nodes], edges: [...edges] };
  }

  const degree = new Map<string, number>();
  for (const node of nodes) {
    degree.set(node.id, 0);
  }
  for (const edge of edges) {
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
  }

  const ranked = [...nodes].sort((a, b) => {
    const diff = (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0);
    if (diff !== 0) return diff;
    return a.filePath.localeCompare(b.filePath);
  });

  const keepIds = new Set(ranked.slice(0, maxNodes).map((n) => n.id));
  const focusedNodes = ranked.slice(0, maxNodes);
  const focusedEdges = edges.filter((e) => keepIds.has(e.source) && keepIds.has(e.target));

  return { nodes: focusedNodes, edges: focusedEdges };
}

/**
 * Places only newly added neighbor nodes around the clicked anchor node without moving
 * any existing nodes or disturbing the user's current viewport.
 */
export function placeNeighborsAroundAnchor(
  existingPositions: ReadonlyMap<string, { x: number; y: number }>,
  anchorId: string,
  incomingNodes: readonly ApiNodeSummary[],
  incomingEdges: readonly ApiEdge[],
  fallbackCenter: { x: number; y: number } = { x: 0, y: 0 },
): Map<string, { x: number; y: number }> {
  const next = new Map<string, { x: number; y: number }>();
  for (const [id, pos] of existingPositions.entries()) {
    next.set(id, { x: pos.x, y: pos.y });
  }

  const newNodes = incomingNodes.filter((n) => !next.has(n.id));
  if (newNodes.length === 0) {
    return next;
  }

  const anchorPos = next.get(anchorId) ?? fallbackCenter;
  if (!next.has(anchorId) && incomingNodes.some((n) => n.id === anchorId)) {
    next.set(anchorId, { x: Math.round(anchorPos.x), y: Math.round(anchorPos.y) });
  }

  const occupied = [...next.values()];
  const isFree = (candidate: { x: number; y: number }): boolean => {
    for (const pos of occupied) {
      if (
        Math.abs(candidate.x - pos.x) < NODE_WIDTH + 18 &&
        Math.abs(candidate.y - pos.y) < NODE_HEIGHT + 14
      ) {
        return false;
      }
    }
    return true;
  };

  const incomingSet = new Set<string>();
  const outgoingSet = new Set<string>();
  for (const edge of incomingEdges) {
    if (edge.target === anchorId && edge.source !== anchorId) {
      incomingSet.add(edge.source);
    } else if (edge.source === anchorId && edge.target !== anchorId) {
      outgoingSet.add(edge.target);
    }
  }

  const leftBucket: ApiNodeSummary[] = [];
  const rightBucket: ApiNodeSummary[] = [];
  for (const node of newNodes) {
    if (node.id === anchorId) continue;
    if (incomingSet.has(node.id) && !outgoingSet.has(node.id)) {
      leftBucket.push(node);
    } else {
      rightBucket.push(node);
    }
  }

  const placeColumn = (bucket: readonly ApiNodeSummary[], side: -1 | 1): void => {
    const colGap = NODE_WIDTH + 64;
    const rowGap = NODE_HEIGHT + 20;
    const perColumn = 7;

    bucket.forEach((node, index) => {
      const col = Math.floor(index / perColumn) + 1;
      const rowInCol = index % perColumn;
      const countInCol = Math.min(
        perColumn,
        bucket.length - Math.floor(index / perColumn) * perColumn,
      );
      const centeredRow = rowInCol - (countInCol - 1) / 2;

      let candidate = {
        x: Math.round(anchorPos.x + side * col * colGap),
        y: Math.round(anchorPos.y + centeredRow * rowGap),
      };

      let attempts = 0;
      while (!isFree(candidate) && attempts < 24) {
        attempts += 1;
        const offsetY = Math.ceil(attempts / 2) * (attempts % 2 === 1 ? 1 : -1) * rowGap;
        candidate = {
          x: candidate.x,
          y: Math.round(anchorPos.y + centeredRow * rowGap + offsetY),
        };
        if (attempts === 12) {
          candidate = {
            x: Math.round(anchorPos.x + side * (col + 1) * colGap),
            y: Math.round(anchorPos.y + centeredRow * rowGap),
          };
        }
      }

      next.set(node.id, candidate);
      occupied.push(candidate);
    });
  };

  placeColumn(leftBucket, -1);
  placeColumn(rightBucket, 1);

  return next;
}

function computeHierarchicalLayout(
  nodes: readonly ApiNodeSummary[],
  edges: readonly ApiEdge[],
): Map<string, { x: number; y: number }> {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir: 'LR',
    nodesep: 32,
    ranksep: 96,
    marginx: 48,
    marginy: 48,
  });

  const nodeIds = new Set(nodes.map((n) => n.id));
  for (const node of nodes) {
    g.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }
  for (const edge of edges) {
    if (nodeIds.has(edge.source) && nodeIds.has(edge.target)) {
      g.setEdge(edge.source, edge.target);
    }
  }

  dagre.layout(g);

  const positions = new Map<string, { x: number; y: number }>();
  for (const node of nodes) {
    const placed = g.node(node.id) as { x: number; y: number } | undefined;
    if (placed) {
      positions.set(node.id, {
        x: Math.round(placed.x - NODE_WIDTH / 2),
        y: Math.round(placed.y - NODE_HEIGHT / 2),
      });
    }
  }
  return positions;
}

function computeCircularLayout(
  nodes: readonly ApiNodeSummary[],
): Map<string, { x: number; y: number }> {
  const sorted = [...nodes].sort(
    (a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name),
  );
  const radius = Math.max(280, sorted.length * 44);
  const positions = new Map<string, { x: number; y: number }>();

  for (let i = 0; i < sorted.length; i += 1) {
    const node = sorted[i];
    if (!node) continue;
    const angle = (2 * Math.PI * i) / sorted.length;
    positions.set(node.id, {
      x: Math.round(radius * Math.cos(angle)),
      y: Math.round(radius * Math.sin(angle)),
    });
  }
  return positions;
}

function computeForceLayout(
  nodes: readonly ApiNodeSummary[],
  edges: readonly ApiEdge[],
): Map<string, { x: number; y: number }> {
  const coords = new Map<string, { x: number; y: number }>();
  const radius = Math.max(260, Math.sqrt(nodes.length) * 155);

  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (!node) continue;
    const angle = (2 * Math.PI * i) / nodes.length;
    coords.set(node.id, {
      x: radius * Math.cos(angle),
      y: radius * Math.sin(angle),
    });
  }

  const validEdges = edges.filter((e) => coords.has(e.source) && coords.has(e.target));
  const iterations = Math.min(90, Math.max(36, Math.floor(4200 / Math.max(1, nodes.length))));
  const repulsion = 46000;
  const springLength = 260;
  const springK = 0.045;

  for (let iter = 0; iter < iterations; iter += 1) {
    const forces = new Map<string, { fx: number; fy: number }>();
    for (const node of nodes) {
      forces.set(node.id, { fx: 0, fy: 0 });
    }

    for (let i = 0; i < nodes.length; i += 1) {
      const a = nodes[i];
      if (!a) continue;
      const posA = coords.get(a.id);
      const fA = forces.get(a.id);
      if (!posA || !fA) continue;

      for (let j = i + 1; j < nodes.length; j += 1) {
        const b = nodes[j];
        if (!b) continue;
        const posB = coords.get(b.id);
        const fB = forces.get(b.id);
        if (!posB || !fB) continue;

        let dx = posA.x - posB.x;
        let dy = posA.y - posB.y;
        const distSq = dx * dx + dy * dy + 1;
        const dist = Math.sqrt(distSq);
        const mag = repulsion / distSq;
        dx /= dist;
        dy /= dist;

        fA.fx += dx * mag;
        fA.fy += dy * mag;
        fB.fx -= dx * mag;
        fB.fy -= dy * mag;
      }
    }

    for (const edge of validEdges) {
      const posA = coords.get(edge.source);
      const posB = coords.get(edge.target);
      const fA = forces.get(edge.source);
      const fB = forces.get(edge.target);
      if (!posA || !posB || !fA || !fB) continue;

      const dx = posB.x - posA.x;
      const dy = posB.y - posA.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const displacement = dist - springLength;
      const mag = springK * displacement;
      const nx = dx / dist;
      const ny = dy / dist;

      fA.fx += nx * mag;
      fA.fy += ny * mag;
      fB.fx -= nx * mag;
      fB.fy -= ny * mag;
    }

    const damping = 0.85 * (1 - iter / (iterations + 10));
    for (const node of nodes) {
      const pos = coords.get(node.id);
      const f = forces.get(node.id);
      if (!pos || !f) continue;
      pos.x += Math.max(-55, Math.min(55, f.fx * damping));
      pos.y += Math.max(-55, Math.min(55, f.fy * damping));
    }
  }

  const rounded = new Map<string, { x: number; y: number }>();
  for (const [id, pos] of coords.entries()) {
    rounded.set(id, { x: Math.round(pos.x), y: Math.round(pos.y) });
  }
  return rounded;
}
