import { ArrowDownLeft, ArrowUpRight, Check, Copy } from 'lucide-react';
import { useState, type JSX } from 'react';

interface DemoNode {
  readonly id: string;
  readonly label: string;
  readonly path: string;
  readonly kind: 'file' | 'function' | 'class';
  readonly x: number;
  readonly y: number;
  readonly note: string;
}

interface DemoEdge {
  readonly from: string;
  readonly to: string;
  readonly kind: 'IMPORTS' | 'CALLS';
}

const NODE_W = 218;
const NODE_H = 74;

const KIND_COLOR: Readonly<Record<DemoNode['kind'], string>> = {
  file: '#7C9CBF',
  function: '#8DB38B',
  class: '#C9A66B',
};

const KIND_LABEL: Readonly<Record<DemoNode['kind'], string>> = {
  file: 'File',
  function: 'Function',
  class: 'Class',
};

const DEMO_NODES: readonly DemoNode[] = [
  {
    id: 'cli-index',
    label: 'index.ts',
    path: 'apps/cli/src/index.ts',
    kind: 'file',
    x: 24,
    y: 62,
    note: 'CLI entry point registering scan, parse, index, graph, search, and dashboard commands.',
  },
  {
    id: 'dashboard-srv',
    label: 'server.ts',
    path: 'apps/cli/src/dashboard/server.ts',
    kind: 'file',
    x: 24,
    y: 234,
    note: 'Local loopback Fastify API serving the interactive graph explorer UI.',
  },
  {
    id: 'indexer',
    label: 'indexRepository',
    path: 'packages/core/src/indexing/indexer.ts',
    kind: 'function',
    x: 320,
    y: 52,
    note: 'Coordinates scanning, Tree-sitter parsing, SHA-256 change detection, and SQLite writes.',
  },
  {
    id: 'graph-builder',
    label: 'buildRepositoryGraph',
    path: 'packages/core/src/graph/graph-builder.ts',
    kind: 'function',
    x: 320,
    y: 224,
    note: 'Reconstructs the typed dependency graph from persisted SQLite nodes and edges.',
  },
  {
    id: 'parser',
    label: 'parseSourceFile',
    path: 'packages/core/src/parser/parser.ts',
    kind: 'function',
    x: 616,
    y: 62,
    note: 'Extracts symbols, imports, exports, calls, and heritage clauses with web-tree-sitter.',
  },
  {
    id: 'db',
    label: 'PathloomDatabase',
    path: 'packages/core/src/storage/database.ts',
    kind: 'class',
    x: 616,
    y: 234,
    note: 'Offline node:sqlite database storing repository files, symbols, references, and FTS5 docs.',
  },
];

const DEMO_EDGES: readonly DemoEdge[] = [
  { from: 'cli-index', to: 'indexer', kind: 'CALLS' },
  { from: 'cli-index', to: 'dashboard-srv', kind: 'IMPORTS' },
  { from: 'dashboard-srv', to: 'graph-builder', kind: 'CALLS' },
  { from: 'indexer', to: 'parser', kind: 'CALLS' },
  { from: 'indexer', to: 'db', kind: 'CALLS' },
  { from: 'graph-builder', to: 'db', kind: 'IMPORTS' },
];

const EDGE_COLOR: Readonly<Record<DemoEdge['kind'], string>> = {
  IMPORTS: '#7C9CBF',
  CALLS: '#8DB38B',
};

function computeEdgePath(from: DemoNode, to: DemoNode): string {
  if (from.x === to.x) {
    const x = from.x + NODE_W / 2;
    const startY = from.y + NODE_H;
    const endY = to.y;
    return `M ${x} ${startY} L ${x} ${endY}`;
  }
  const startX = from.x + NODE_W;
  const startY = from.y + NODE_H / 2;
  const endX = to.x;
  const endY = to.y + NODE_H / 2;
  const midX = (startX + endX) / 2;
  return `M ${startX} ${startY} C ${midX} ${startY}, ${midX} ${endY}, ${endX} ${endY}`;
}

export function IllustrativeGraph(): JSX.Element {
  const [selectedId, setSelectedId] = useState<string>('graph-builder');
  const [pulseKey, setPulseKey] = useState<number>(1);
  const [copied, setCopied] = useState<boolean>(false);

  const selectedNode = DEMO_NODES.find((n) => n.id === selectedId) ?? DEMO_NODES[0]!;
  const connectedEdges = DEMO_EDGES.filter((e) => e.from === selectedId || e.to === selectedId);
  const connectedIds = new Set<string>([selectedId]);
  for (const edge of connectedEdges) {
    connectedIds.add(edge.from);
    connectedIds.add(edge.to);
  }

  const handleSelect = (nodeId: string): void => {
    setSelectedId(nodeId);
    setPulseKey((k) => k + 1);
  };

  const handleCopyCommand = (): void => {
    const cmd = 'pnpm dev -- dashboard .';
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(cmd)
        .then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1800);
        })
        .catch(() => undefined);
    }
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-[#262A31] bg-[#0A0B0D] shadow-2xl shadow-black/50">
      {/* Integrated demo header with copyable CLI command + compact legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#22252A] bg-[#0E1014] px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-[#9AA1AB]">
          <span className="inline-flex items-center gap-2 font-medium text-[#EDEDEF]">
            <span className="h-2 w-2 rounded-full bg-[#5FB3A1]" />
            Illustrative diagram
          </span>
          <span>Click a node to trace its connections.</span>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-3 text-[12px] text-[#B8BFC9]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#7C9CBF]" /> File
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#8DB38B]" /> Function
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#C9A66B]" /> Class
            </span>
          </div>

          <button
            type="button"
            onClick={handleCopyCommand}
            className="inline-flex items-center gap-2 rounded-lg border border-[#2C3036] bg-[#000000] px-3 py-1.5 font-mono text-[12px] text-[#A8EBDD] transition-colors hover:border-[#5FB3A1]/70 focus-visible:outline-2 focus-visible:outline-[#5FB3A1]"
            title="Copy CLI command to launch the full local graph explorer"
          >
            <span>pnpm dev -- dashboard .</span>
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#8DB38B]" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#9AA1AB]" />
            )}
            <span className="sr-only">{copied ? 'Copied' : 'Copy command'}</span>
          </button>
        </div>
      </div>

      {/* ~70 / 30 split on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,2.35fr)_minmax(290px,1fr)]">
        <div className="flex min-h-[380px] items-center overflow-x-auto bg-[#000000] p-4 sm:min-h-[430px] sm:p-7">
          <svg
            viewBox="0 0 860 370"
            className="h-auto w-full min-w-[660px]"
            role="img"
            aria-label="Illustrative diagram of Pathloom monorepo module relationships"
          >
            <defs>
              <marker
                id="demo-arrow-calls"
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#8DB38B" />
              </marker>
              <marker
                id="demo-arrow-imports"
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#7C9CBF" />
              </marker>
              <marker
                id="demo-arrow-muted"
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#464C56" />
              </marker>
              <filter id="demo-pulse-glow" x="-150%" y="-150%" width="400%" height="400%">
                <feGaussianBlur stdDeviation="3" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Edges */}
            {DEMO_EDGES.map((edge) => {
              const from = DEMO_NODES.find((n) => n.id === edge.from);
              const to = DEMO_NODES.find((n) => n.id === edge.to);
              if (!from || !to) return null;

              const isConnected = edge.from === selectedId || edge.to === selectedId;
              const pathD = computeEdgePath(from, to);
              const edgeColor = EDGE_COLOR[edge.kind];
              const marker = isConnected
                ? edge.kind === 'CALLS'
                  ? 'url(#demo-arrow-calls)'
                  : 'url(#demo-arrow-imports)'
                : 'url(#demo-arrow-muted)';

              return (
                <g key={`${edge.from}-${edge.to}`}>
                  <path
                    d={pathD}
                    fill="none"
                    stroke={isConnected ? edgeColor : '#2F343C'}
                    strokeWidth={isConnected ? 2.2 : 1.35}
                    opacity={isConnected ? 0.95 : 0.6}
                    markerEnd={marker}
                    className="transition-all duration-200"
                  />
                  {isConnected && (
                    <circle
                      key={`pulse-${edge.from}-${edge.to}-${pulseKey}`}
                      r="4"
                      fill="#EAFDF8"
                      filter="url(#demo-pulse-glow)"
                      opacity="0"
                    >
                      <animateMotion dur="0.85s" repeatCount="1" fill="freeze" path={pathD} />
                      <animate
                        attributeName="opacity"
                        values="0;1;1;0"
                        keyTimes="0;0.12;0.82;1"
                        dur="0.85s"
                        repeatCount="1"
                        fill="freeze"
                      />
                    </circle>
                  )}
                </g>
              );
            })}

            {/* Nodes */}
            {DEMO_NODES.map((node) => {
              const isSelected = node.id === selectedId;
              const isNeighbor = connectedIds.has(node.id);
              const color = KIND_COLOR[node.kind];
              const shortPath = node.path.split('/').slice(-2).join('/');

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  onClick={() => handleSelect(node.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelect(node.id);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={`Inspect ${KIND_LABEL[node.kind]} ${node.label}`}
                  className="group cursor-pointer outline-none transition-opacity duration-200 focus-visible:outline-none"
                  opacity={isNeighbor ? 1 : 0.45}
                >
                  {isSelected && (
                    <rect
                      x="-4"
                      y="-4"
                      width={NODE_W + 8}
                      height={NODE_H + 8}
                      rx="13"
                      fill="none"
                      stroke="#5FB3A1"
                      strokeOpacity="0.35"
                      strokeWidth="2"
                    />
                  )}
                  <rect
                    width={NODE_W}
                    height={NODE_H}
                    rx="10"
                    fill={isSelected ? '#191D22' : '#13161A'}
                    stroke={isSelected ? '#5FB3A1' : isNeighbor ? '#4A515C' : '#2D323A'}
                    strokeWidth={isSelected ? 1.85 : 1.15}
                  />
                  <rect width="4" height={NODE_H} rx="2" fill={isSelected ? '#5FB3A1' : color} />
                  <text
                    x="18"
                    y="32"
                    fill="#F0F2F5"
                    fontSize="15"
                    fontWeight="600"
                    fontFamily="ui-sans-serif, system-ui, sans-serif"
                  >
                    {node.label}
                  </text>
                  <text
                    x="18"
                    y="54"
                    fill="#9CA3AF"
                    fontSize="12"
                    fontFamily="ui-monospace, SFMono-Regular, monospace"
                  >
                    {shortPath}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Details panel (~30%) */}
        <div className="flex flex-col border-t border-[#22252A] bg-[#0E1014] p-6 lg:border-l lg:border-t-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div
                className="text-[12px] font-medium"
                style={{ color: KIND_COLOR[selectedNode.kind] }}
              >
                {KIND_LABEL[selectedNode.kind]}
              </div>
              <h3 className="mt-1 break-words font-mono text-[17px] font-semibold text-[#F0F2F5]">
                {selectedNode.label}
              </h3>
            </div>
          </div>

          <div className="mt-2 break-all font-mono text-[12px] leading-relaxed text-[#9AA1AB]">
            {selectedNode.path}
          </div>

          <p className="mt-4 text-[14px] leading-relaxed text-[#D4D8DF]">{selectedNode.note}</p>

          <div className="mt-6 border-t border-[#22252A] pt-5">
            <div className="text-[12px] font-medium text-[#9AA1AB]">
              Connected ({connectedEdges.length})
            </div>
            <ul className="mt-3 space-y-2">
              {connectedEdges.map((edge) => {
                const isOutgoing = edge.from === selectedId;
                const otherId = isOutgoing ? edge.to : edge.from;
                const other = DEMO_NODES.find((n) => n.id === otherId);
                if (!other) return null;
                const relationLabel =
                  edge.kind === 'CALLS'
                    ? isOutgoing
                      ? 'Calls'
                      : 'Called by'
                    : isOutgoing
                      ? 'Imports'
                      : 'Imported by';

                return (
                  <li key={`${edge.from}-${edge.to}`}>
                    <button
                      type="button"
                      onClick={() => handleSelect(other.id)}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-[#262A31] bg-[#14171C] px-3 py-2.5 text-left transition-colors hover:border-[#5FB3A1]/80 focus-visible:outline-2 focus-visible:outline-[#5FB3A1]"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {isOutgoing ? (
                          <ArrowUpRight
                            className="h-4 w-4 shrink-0"
                            style={{ color: EDGE_COLOR[edge.kind] }}
                          />
                        ) : (
                          <ArrowDownLeft
                            className="h-4 w-4 shrink-0"
                            style={{ color: EDGE_COLOR[edge.kind] }}
                          />
                        )}
                        <span className="truncate font-mono text-[13px] font-medium text-[#EDEDEF]">
                          {other.label}
                        </span>
                      </span>
                      <span className="shrink-0 text-[12px] text-[#9AA1AB]">{relationLabel}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
