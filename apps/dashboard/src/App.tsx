import '@xyflow/react/dist/style.css';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  PanOnScrollMode,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type NodeChange,
  type NodeTypes,
} from '@xyflow/react';
import {
  ChevronDown,
  ChevronUp,
  Filter,
  Maximize2,
  RefreshCw,
  RotateCcw,
  Search,
  Undo2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { api } from './api.js';
import { CustomNode, NODE_KIND_STYLES } from './components/CustomNode.js';
import { DetailsPanel } from './components/DetailsPanel.js';
import { Sidebar } from './components/Sidebar.js';
import { AnalysisView, OverviewView, SearchView, SymbolsView } from './components/Views.js';
import {
  computeGraphLayout,
  placeNeighborsAroundAnchor,
  selectFocusedInitialSlice,
} from './graph/layout.js';
import {
  ALL_EDGE_TYPES,
  ALL_NODE_KINDS,
  EDGE_COLORS,
  buildFlowElements,
  mergeGraphSlices,
  type DensityMode,
} from './graph/transform.js';
import type {
  ApiEdge,
  ApiNodeSummary,
  DashboardSearchHit,
  EdgeDetailsResponse,
  EdgeType,
  ExpandDirection,
  LayoutMode,
  NavSection,
  NodeDetailsResponse,
  OverviewResponse,
} from './types.js';

const nodeTypes: NodeTypes = {
  pathloom: CustomNode,
};

const FOCUSED_INITIAL_NODE_LIMIT = 16;

type GraphScope = 'focused' | 'all';

interface GraphSnapshot {
  readonly nodes: ApiNodeSummary[];
  readonly edges: ApiEdge[];
  readonly positions: Map<string, { x: number; y: number }>;
}

const MIN_ZOOM = 0.15;
const MAX_ZOOM = 2.5;
const PINCH_ZOOM_SENSITIVITY = 0.011;
const MAX_PINCH_DELTA = 48;

function DashboardContent() {
  const { fitView, getViewport, screenToFlowPosition, setViewport } = useReactFlow();
  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);
  const [section, setSection] = useState<NavSection>('graph');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [fullInitialNodes, setFullInitialNodes] = useState<ApiNodeSummary[]>([]);
  const [fullInitialEdges, setFullInitialEdges] = useState<ApiEdge[]>([]);
  const [graphScope, setGraphScope] = useState<GraphScope>('focused');
  const [rawNodes, setRawNodes] = useState<ApiNodeSummary[]>([]);
  const [rawEdges, setRawEdges] = useState<ApiEdge[]>([]);
  const [positions, setPositions] = useState<Map<string, { x: number; y: number }>>(new Map());
  const [graphHistory, setGraphHistory] = useState<GraphSnapshot[]>([]);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('hierarchical');
  const [density, setDensity] = useState<DensityMode>('comfortable');
  const [enabledEdgeTypes, setEnabledEdgeTypes] = useState<Set<EdgeType>>(
    () => new Set(ALL_EDGE_TYPES),
  );
  const [enabledNodeKinds] = useState<Set<string>>(() => new Set(ALL_NODE_KINDS));
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [pulsingNodeId, setPulsingNodeId] = useState<string | null>(null);
  const [selectionHistory, setSelectionHistory] = useState<string[]>([]);
  const [nodeDetails, setNodeDetails] = useState<NodeDetailsResponse | null>(null);
  const [edgeDetails, setEdgeDetails] = useState<EdgeDetailsResponse | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showLegend, setShowLegend] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [searchHits, setSearchHits] = useState<DashboardSearchHit[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchTimeoutRef = useRef<number | null>(null);
  const pulseTimeoutRef = useRef<number | null>(null);

  const triggerPulse = useCallback((nodeId: string) => {
    setPulsingNodeId(nodeId);
    if (pulseTimeoutRef.current !== null) {
      window.clearTimeout(pulseTimeoutRef.current);
    }
    pulseTimeoutRef.current = window.setTimeout(() => {
      setPulsingNodeId((prev) => (prev === nodeId ? null : prev));
    }, 950);
  }, []);

  const pushGraphSnapshot = useCallback(() => {
    setGraphHistory((prev) => [
      ...prev.slice(-19),
      {
        nodes: [...rawNodes],
        edges: [...rawEdges],
        positions: new Map(positions),
      },
    ]);
  }, [positions, rawEdges, rawNodes]);

  const handleCollapseGraph = useCallback(() => {
    setGraphHistory((prev) => {
      const last = prev[prev.length - 1];
      if (!last) return prev;
      setRawNodes(last.nodes);
      setRawEdges(last.edges);
      setPositions(last.positions);
      return prev.slice(0, -1);
    });
  }, []);

  const applyInitialSlice = useCallback(
    (nodes: readonly ApiNodeSummary[], edges: readonly ApiEdge[], mode: LayoutMode) => {
      setRawNodes([...nodes]);
      setRawEdges([...edges]);
      setGraphHistory([]);
      const laidOut = computeGraphLayout(nodes, edges, mode);
      setPositions(laidOut);
      window.setTimeout(() => {
        void fitView({
          padding: 0.18,
          duration: 240,
          maxZoom: 1.12,
        });
      }, 60);
    },
    [fitView],
  );

  const loadInitial = useCallback(
    async (scopeOverride?: GraphScope) => {
      const targetScope = scopeOverride ?? graphScope;
      setLoading(true);
      setError(null);
      try {
        const [ov, slice] = await Promise.all([api.getOverview(), api.getInitialGraph()]);
        setOverview(ov);
        setFullInitialNodes([...slice.nodes]);
        setFullInitialEdges([...slice.edges]);
        const activeSlice =
          targetScope === 'focused'
            ? selectFocusedInitialSlice(slice.nodes, slice.edges, FOCUSED_INITIAL_NODE_LIMIT)
            : { nodes: slice.nodes, edges: slice.edges };
        setSelectedNodeId(null);
        setSelectedEdgeId(null);
        setNodeDetails(null);
        setEdgeDetails(null);
        setSelectionHistory([]);
        applyInitialSlice(activeSlice.nodes, activeSlice.edges, layoutMode);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load repository graph.');
      } finally {
        setLoading(false);
      }
    },
    [applyInitialSlice, graphScope, layoutMode],
  );

  useEffect(() => {
    void loadInitial('focused');
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;

      if (event.key === '/' && !isTyping && section === 'graph') {
        event.preventDefault();
        searchInputRef.current?.focus();
      } else if (event.key === 'Escape') {
        setFiltersOpen(false);
        setSearchOpen(false);
        setSelectedNodeId(null);
        setSelectedEdgeId(null);
        setNodeDetails(null);
        setEdgeDetails(null);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [section]);

  useEffect(() => {
    const el = canvasWrapperRef.current;
    if (!el || section !== 'graph') return;

    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();

      const rect = el.getBoundingClientRect();
      const pointerX = event.clientX - rect.left;
      const pointerY = event.clientY - rect.top;
      const viewport = getViewport();
      const clampedDelta = Math.max(-MAX_PINCH_DELTA, Math.min(MAX_PINCH_DELTA, event.deltaY));
      const scaleFactor = Math.exp(-clampedDelta * PINCH_ZOOM_SENSITIVITY);
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, viewport.zoom * scaleFactor));
      if (nextZoom === viewport.zoom) return;

      const worldX = (pointerX - viewport.x) / viewport.zoom;
      const worldY = (pointerY - viewport.y) / viewport.zoom;
      const nextX = pointerX - worldX * nextZoom;
      const nextY = pointerY - worldY * nextZoom;

      void setViewport({ x: nextX, y: nextY, zoom: nextZoom });
    };

    el.addEventListener('wheel', handleWheel, { passive: false, capture: true });
    return () => el.removeEventListener('wheel', handleWheel, { capture: true });
  }, [getViewport, section, setViewport]);

  const handleChangeScope = (nextScope: GraphScope) => {
    setGraphScope(nextScope);
    const activeSlice =
      nextScope === 'focused'
        ? selectFocusedInitialSlice(fullInitialNodes, fullInitialEdges, FOCUSED_INITIAL_NODE_LIMIT)
        : { nodes: fullInitialNodes, edges: fullInitialEdges };
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setNodeDetails(null);
    setEdgeDetails(null);
    applyInitialSlice(activeSlice.nodes, activeSlice.edges, layoutMode);
  };

  const selectNode = useCallback(
    async (
      nodeId: string,
      options?: { readonly pushHistory?: boolean; readonly pulse?: boolean },
    ) => {
      const shouldPush = options?.pushHistory ?? true;
      setSection('graph');
      if (shouldPush && selectedNodeId && selectedNodeId !== nodeId) {
        setSelectionHistory((prev) => [...prev.slice(-19), selectedNodeId]);
      }

      setSelectedEdgeId(null);
      setEdgeDetails(null);
      setSelectedNodeId(nodeId);
      setDetailsLoading(true);

      if (options?.pulse) {
        triggerPulse(nodeId);
      }

      try {
        const existsInGraph = rawNodes.some((n) => n.id === nodeId);

        if (!existsInGraph) {
          pushGraphSnapshot();
          const neighborhood = await api.expandNode(nodeId, 'neighborhood');
          const merged = mergeGraphSlices(rawNodes, rawEdges, neighborhood);
          const fallbackCenter = screenToFlowPosition({
            x: window.innerWidth * 0.45,
            y: window.innerHeight * 0.45,
          });
          const anchoredPositions = placeNeighborsAroundAnchor(
            positions,
            nodeId,
            neighborhood.nodes,
            neighborhood.edges,
            fallbackCenter,
          );
          setRawNodes(merged.nodes);
          setRawEdges(merged.edges);
          setPositions(anchoredPositions);
        }

        const details = await api.getNodeDetails(nodeId);
        setNodeDetails(details);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to inspect node.');
      } finally {
        setDetailsLoading(false);
      }
    },
    [
      positions,
      pushGraphSnapshot,
      rawEdges,
      rawNodes,
      screenToFlowPosition,
      selectedNodeId,
      triggerPulse,
    ],
  );

  const selectEdge = useCallback(async (edgeId: string) => {
    setSelectedNodeId(null);
    setNodeDetails(null);
    setSelectedEdgeId(edgeId);
    setDetailsLoading(true);
    try {
      const details = await api.getEdgeDetails(edgeId);
      setEdgeDetails(details);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to inspect edge.');
    } finally {
      setDetailsLoading(false);
    }
  }, []);

  const handleExpand = useCallback(
    async (nodeId: string, direction: ExpandDirection) => {
      try {
        const expanded = await api.expandNode(nodeId, direction);
        const existingNodeIds = new Set(rawNodes.map((n) => n.id));
        const hasNewNodes = expanded.nodes.some((n) => !existingNodeIds.has(n.id));
        if (hasNewNodes) {
          pushGraphSnapshot();
        }
        const merged = mergeGraphSlices(rawNodes, rawEdges, expanded);
        const anchoredPositions = placeNeighborsAroundAnchor(
          positions,
          nodeId,
          expanded.nodes,
          expanded.edges,
        );
        setRawNodes(merged.nodes);
        setRawEdges(merged.edges);
        setPositions(anchoredPositions);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to expand node neighborhood.');
      }
    },
    [positions, pushGraphSnapshot, rawEdges, rawNodes],
  );

  const handleApplyLayout = useCallback(
    (mode: LayoutMode) => {
      setLayoutMode(mode);
      const next = computeGraphLayout(rawNodes, rawEdges, mode);
      setPositions(next);
      window.setTimeout(() => void fitView({ padding: 0.18, duration: 240, maxZoom: 1.12 }), 50);
    },
    [fitView, rawEdges, rawNodes],
  );

  const handleRefresh = useCallback(async () => {
    try {
      await api.refreshGraph();
      await loadInitial(graphScope);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to refresh graph.');
    }
  }, [graphScope, loadInitial]);

  const handleToggleEdgeType = (edgeType: EdgeType) => {
    setEnabledEdgeTypes((prev) => {
      const next = new Set(prev);
      if (next.has(edgeType)) next.delete(edgeType);
      else next.add(edgeType);
      return next;
    });
  };

  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    if (searchTimeoutRef.current !== null) {
      window.clearTimeout(searchTimeoutRef.current);
    }
    if (value.trim().length < 2) {
      setSearchHits([]);
      setSearchOpen(false);
      return;
    }
    searchTimeoutRef.current = window.setTimeout(() => {
      api
        .search(value, undefined, 12)
        .then((hits) => {
          setSearchHits(hits);
          setSearchOpen(true);
        })
        .catch(() => {
          setSearchHits([]);
        });
    }, 180);
  };

  const handleNodesChange = useCallback((changes: NodeChange[]) => {
    setPositions((prev) => {
      let updated = false;
      const next = new Map(prev);
      for (const change of changes) {
        if (change.type === 'position' && change.position) {
          next.set(change.id, change.position);
          updated = true;
        }
      }
      return updated ? next : prev;
    });
  }, []);

  const { nodes: flowNodes, edges: flowEdges } = useMemo(
    () =>
      buildFlowElements(rawNodes, rawEdges, positions, {
        enabledNodeKinds,
        enabledEdgeTypes,
        selectedNodeId,
        selectedEdgeId,
        pulsingNodeId,
        density,
      }),
    [
      rawNodes,
      rawEdges,
      positions,
      enabledNodeKinds,
      enabledEdgeTypes,
      selectedNodeId,
      selectedEdgeId,
      pulsingNodeId,
      density,
    ],
  );

  const handleGoBack = () => {
    const prevId = selectionHistory[selectionHistory.length - 1];
    if (!prevId) return;
    setSelectionHistory((prev) => prev.slice(0, -1));
    void selectNode(prevId, { pushHistory: false });
  };

  const activeFilterCount = enabledEdgeTypes.size;

  return (
    <div className="flex h-screen w-screen bg-[#1C1E21] text-[#E6E8EB]">
      <Sidebar activeSection={section} onSelectSection={setSection} overview={overview} />

      <div className="flex min-w-0 flex-1 flex-col">
        {section === 'overview' && overview && (
          <OverviewView overview={overview} onOpenGraph={() => setSection('graph')} />
        )}

        {section === 'search' && (
          <SearchView onNavigateToNode={(id) => void selectNode(id, { pulse: true })} />
        )}

        {section === 'symbols' && (
          <SymbolsView onNavigateToNode={(id) => void selectNode(id, { pulse: true })} />
        )}

        {section === 'analysis' && overview && (
          <AnalysisView
            overview={overview}
            onNavigateToNode={(id) => void selectNode(id, { pulse: true })}
          />
        )}

        {section === 'graph' && (
          <>
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3A3F47] bg-[#25282D] px-4 py-2.5">
              <div className="relative min-w-[220px] max-w-sm flex-1">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#9AA1AB]" />
                <input
                  ref={searchInputRef}
                  value={searchInput}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  onFocus={() => searchHits.length > 0 && setSearchOpen(true)}
                  onBlur={() => window.setTimeout(() => setSearchOpen(false), 180)}
                  placeholder="Jump to file or symbol... (press /)"
                  className="w-full rounded-md border border-[#3A3F47] bg-[#1C1E21] py-2 pl-9 pr-3 text-[13px] text-[#E6E8EB] placeholder-[#9AA1AB] focus:border-[#5FB3A1] focus:outline-none"
                />
                {searchOpen && searchHits.length > 0 && (
                  <div className="absolute left-0 right-0 top-11 z-50 max-h-80 overflow-y-auto rounded-lg border border-[#3A3F47] bg-[#25282D] shadow-xl">
                    {searchHits.map((hit) => {
                      const style = NODE_KIND_STYLES[hit.kind];
                      return (
                        <button
                          key={`${hit.nodeId}-${hit.startLine}`}
                          type="button"
                          onMouseDown={() => {
                            setSearchOpen(false);
                            void selectNode(hit.nodeId, { pulse: true });
                          }}
                          className="flex w-full items-center justify-between gap-2 border-b border-[#3A3F47]/60 px-3.5 py-2.5 text-left text-[12px] transition-colors hover:bg-[#2C3036]"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-mono font-medium text-[#E6E8EB]">
                              {hit.name}
                            </div>
                            <div className="truncate font-mono text-[11px] text-[#9AA1AB]">
                              {hit.filePath}
                            </div>
                          </div>
                          <span
                            className="shrink-0 font-mono text-[11px]"
                            style={{ color: style?.color ?? '#9AA1AB' }}
                          >
                            {style?.shortLabel ?? hit.kind}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setFiltersOpen((open) => !open)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#3A3F47] bg-[#2C3036] px-3 py-1.5 text-[12px] font-medium text-[#E6E8EB] transition-colors hover:border-[#525965]"
                    aria-expanded={filtersOpen}
                  >
                    <Filter className="h-3.5 w-3.5 text-[#9AA1AB]" />
                    Relationships
                    <span className="rounded bg-[#1C1E21] px-1.5 py-0.5 font-mono text-[10px] text-[#9AA1AB]">
                      {activeFilterCount}/{ALL_EDGE_TYPES.length}
                    </span>
                  </button>
                  {filtersOpen && (
                    <div className="absolute right-0 top-10 z-50 w-56 rounded-lg border border-[#3A3F47] bg-[#25282D] p-2 shadow-xl">
                      <div className="px-2 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-[#9AA1AB]">
                        Visible Edges
                      </div>
                      <div className="space-y-1">
                        {ALL_EDGE_TYPES.map((et) => {
                          const active = enabledEdgeTypes.has(et);
                          return (
                            <button
                              key={et}
                              type="button"
                              onClick={() => handleToggleEdgeType(et)}
                              className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-[12px] transition-colors hover:bg-[#2C3036]"
                            >
                              <span className="flex items-center gap-2 font-mono text-[#E6E8EB]">
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: active ? EDGE_COLORS[et] : '#4A505B' }}
                                />
                                {et}
                              </span>
                              <span className="text-[11px] text-[#9AA1AB]">
                                {active ? 'On' : 'Off'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="inline-flex rounded-md border border-[#3A3F47] bg-[#1C1E21] p-0.5">
                  <button
                    type="button"
                    onClick={() => handleChangeScope('focused')}
                    className={[
                      'rounded px-2.5 py-1 text-[12px] font-medium transition-colors',
                      graphScope === 'focused'
                        ? 'bg-[#2C3036] text-[#E6E8EB]'
                        : 'text-[#9AA1AB] hover:text-[#E6E8EB]',
                    ].join(' ')}
                    title="Show top connected files for a readable initial view"
                  >
                    Focused (
                    {Math.min(
                      FOCUSED_INITIAL_NODE_LIMIT,
                      fullInitialNodes.length || FOCUSED_INITIAL_NODE_LIMIT,
                    )}
                    )
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeScope('all')}
                    className={[
                      'rounded px-2.5 py-1 text-[12px] font-medium transition-colors',
                      graphScope === 'all'
                        ? 'bg-[#2C3036] text-[#E6E8EB]'
                        : 'text-[#9AA1AB] hover:text-[#E6E8EB]',
                    ].join(' ')}
                    title="Show all indexed files"
                  >
                    All ({fullInitialNodes.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setDensity((prev) => (prev === 'comfortable' ? 'compact' : 'comfortable'))
                  }
                  className="rounded-md border border-[#3A3F47] bg-[#2C3036] px-2.5 py-1.5 text-[12px] font-medium text-[#E6E8EB] transition-colors hover:border-[#525965]"
                  title="Toggle node density"
                >
                  {density === 'comfortable' ? 'Comfortable' : 'Compact'}
                </button>

                <select
                  value={layoutMode}
                  onChange={(e) => handleApplyLayout(e.target.value as LayoutMode)}
                  className="rounded-md border border-[#3A3F47] bg-[#2C3036] px-2.5 py-1.5 text-[12px] font-medium text-[#E6E8EB] focus:border-[#5FB3A1] focus:outline-none"
                  title="Graph layout algorithm"
                  aria-label="Graph layout algorithm"
                >
                  <option value="hierarchical">Hierarchical</option>
                  <option value="force">Force-directed</option>
                  <option value="circular">Circular</option>
                </select>

                {graphHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={handleCollapseGraph}
                    className="rounded-md border border-[#3A3F47] bg-[#2C3036] p-1.5 text-[#E6E8EB] transition-colors hover:border-[#5FB3A1]"
                    title="Undo last graph expansion"
                    aria-label="Undo last graph expansion"
                  >
                    <Undo2 className="h-4 w-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void fitView({ padding: 0.18, duration: 240, maxZoom: 1.12 })}
                  className="rounded-md border border-[#3A3F47] bg-[#2C3036] p-1.5 text-[#9AA1AB] transition-colors hover:border-[#525965] hover:text-[#E6E8EB]"
                  title="Fit graph to view"
                  aria-label="Fit graph to view"
                >
                  <Maximize2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void loadInitial(graphScope)}
                  className="rounded-md border border-[#3A3F47] bg-[#2C3036] p-1.5 text-[#9AA1AB] transition-colors hover:border-[#525965] hover:text-[#E6E8EB]"
                  title="Reset graph"
                  aria-label="Reset graph"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleRefresh()}
                  className="rounded-md border border-[#3A3F47] bg-[#2C3036] p-1.5 text-[#9AA1AB] transition-colors hover:border-[#525965] hover:text-[#E6E8EB]"
                  title="Refresh graph from SQLite"
                  aria-label="Refresh graph from SQLite"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>
            </header>

            <div className="relative flex min-h-0 flex-1 bg-[#1C1E21]">
              {loading && (
                <div className="flex flex-1 items-center justify-center text-[14px] text-[#9AA1AB]">
                  Loading repository dependency graph...
                </div>
              )}

              {!loading && error && (
                <div className="flex flex-1 items-center justify-center p-6">
                  <div className="max-w-md rounded-lg border border-[#C98C7C]/50 bg-[#C98C7C]/10 p-5 text-[13px] text-[#E6E8EB]">
                    <div className="font-semibold">Unable to load graph</div>
                    <div className="mt-1.5 text-[#9AA1AB]">{error}</div>
                  </div>
                </div>
              )}

              {!loading && !error && (
                <div ref={canvasWrapperRef} className="relative flex-1 bg-[#1C1E21]">
                  <ReactFlow
                    nodes={flowNodes}
                    edges={flowEdges}
                    nodeTypes={nodeTypes}
                    onNodesChange={handleNodesChange}
                    onNodeClick={(_event, node) => void selectNode(node.id)}
                    onEdgeClick={(_event, edge) => void selectEdge(edge.id)}
                    onPaneClick={() => {
                      setFiltersOpen(false);
                      setSelectedNodeId(null);
                      setSelectedEdgeId(null);
                      setNodeDetails(null);
                      setEdgeDetails(null);
                    }}
                    fitView
                    fitViewOptions={{ padding: 0.18, maxZoom: 1.12 }}
                    panOnScroll
                    panOnScrollMode={PanOnScrollMode.Free}
                    panOnScrollSpeed={1.1}
                    zoomOnScroll={false}
                    zoomOnPinch
                    zoomOnDoubleClick={false}
                    minZoom={MIN_ZOOM}
                    maxZoom={MAX_ZOOM}
                    colorMode="dark"
                  >
                    <Background
                      variant={BackgroundVariant.Dots}
                      gap={24}
                      size={1}
                      color="#2F343C"
                    />
                    <Controls position="bottom-left" />
                    <MiniMap
                      position="bottom-right"
                      pannable
                      zoomable
                      nodeColor={(node) => {
                        const data = node.data as { summary?: ApiNodeSummary } | undefined;
                        const kind = data?.summary?.kind;
                        if (!kind) return '#6F7682';
                        return NODE_KIND_STYLES[kind]?.color ?? '#6F7682';
                      }}
                      maskColor="rgba(28, 30, 33, 0.72)"
                    />
                  </ReactFlow>

                  <div className="absolute left-4 top-4 z-10 max-w-sm rounded-lg border border-[#3A3F47] bg-[#25282D]/95 px-3 py-2 text-[12px] text-[#9AA1AB]">
                    <div className="flex items-center justify-between gap-4">
                      <span>
                        <strong className="font-medium text-[#E6E8EB]">{flowNodes.length}</strong>{' '}
                        nodes ·{' '}
                        <strong className="font-medium text-[#E6E8EB]">{flowEdges.length}</strong>{' '}
                        edges
                        {graphScope === 'focused' &&
                          fullInitialNodes.length > FOCUSED_INITIAL_NODE_LIMIT && (
                            <span className="ml-1 text-[#9AA1AB]">
                              (of {fullInitialNodes.length})
                            </span>
                          )}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowLegend((v) => !v)}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[#E6E8EB] transition-colors hover:bg-[#2C3036]"
                      >
                        Legend
                        {showLegend ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                    {showLegend && (
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1.5 border-t border-[#3A3F47] pt-2">
                        {(
                          [
                            'file',
                            'function',
                            'method',
                            'class',
                            'interface',
                            'type_alias',
                            'enum',
                          ] as const
                        ).map((kind) => {
                          const style = NODE_KIND_STYLES[kind];
                          if (!style) return null;
                          return (
                            <span
                              key={kind}
                              className="inline-flex items-center gap-1.5 text-[11px] text-[#E6E8EB]"
                            >
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: style.color }}
                              />
                              {style.label}
                            </span>
                          );
                        })}
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-[#9AA1AB]">
                          <span className="inline-block w-4 border-t border-dashed border-[#C9A66B]" />
                          Syntactic
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <DetailsPanel
                nodeDetails={nodeDetails}
                edgeDetails={edgeDetails}
                canGoBack={selectionHistory.length > 0}
                canCollapseGraph={graphHistory.length > 0}
                loading={detailsLoading}
                onGoBack={handleGoBack}
                onCollapseGraph={handleCollapseGraph}
                onClose={() => {
                  setSelectedNodeId(null);
                  setSelectedEdgeId(null);
                  setNodeDetails(null);
                  setEdgeDetails(null);
                }}
                onSelectNode={(id) => void selectNode(id)}
                onExpand={(id, dir) => void handleExpand(id, dir)}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function App(): JSX.Element {
  return (
    <ReactFlowProvider>
      <DashboardContent />
    </ReactFlowProvider>
  );
}
