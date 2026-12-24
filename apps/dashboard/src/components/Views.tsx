import { AlertCircle, ArrowRight, Search } from 'lucide-react';
import { useEffect, useState, type JSX } from 'react';
import { api } from '../api.js';
import { EDGE_COLORS } from '../graph/transform.js';
import type {
  DashboardSearchHit,
  EdgeType,
  OverviewResponse,
  SymbolListResponse,
} from '../types.js';
import { NODE_KIND_STYLES } from './CustomNode.js';

export function OverviewView({
  overview,
  onOpenGraph,
}: {
  readonly overview: OverviewResponse;
  readonly onOpenGraph: () => void;
}): JSX.Element {
  const { stats, cycles } = overview;
  const cards = [
    { label: 'File Nodes', value: stats.fileNodes, color: '#7C9CBF' },
    { label: 'Symbol Nodes', value: stats.symbolNodes, color: '#A896B8' },
    { label: 'Resolved Edges', value: stats.totalEdges, color: '#8DB38B' },
    { label: 'Connected Components', value: stats.connectedComponents, color: '#8A94A6' },
    { label: 'Syntactic Only', value: stats.unresolvedRelationshipsCount, color: '#C9A66B' },
    { label: 'Detected Cycles', value: cycles.cycleCount, color: '#C98C7C' },
  ];

  const edgeEntries = Object.entries(stats.edgeCountsByType);
  const maxEdgeCount = Math.max(1, ...edgeEntries.map(([, count]) => count));

  return (
    <div className="h-full overflow-y-auto bg-[#1C1E21] p-6 lg:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#3A3F47] bg-[#25282D] p-6">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-[#E6E8EB]">
              {overview.repositoryName}
            </h1>
            <p className="mt-1 break-all font-mono text-[12px] text-[#9AA1AB]">
              {overview.repositoryRoot}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenGraph}
            className="inline-flex items-center gap-2 rounded-md border border-[#5FB3A1] bg-[#5FB3A1]/15 px-4 py-2 text-[14px] font-medium text-[#E6E8EB] transition-colors hover:bg-[#5FB3A1]/25"
          >
            Open Dependency Graph
            <ArrowRight className="h-4 w-4 text-[#5FB3A1]" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => (
            <div key={card.label} className="rounded-lg border border-[#3A3F47] bg-[#25282D] p-5">
              <div className="flex items-center gap-2 text-[13px] text-[#9AA1AB]">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: card.color }} />
                {card.label}
              </div>
              <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[#E6E8EB]">
                {card.value.toLocaleString()}
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-lg border border-[#3A3F47] bg-[#25282D] p-6">
          <h2 className="text-[15px] font-semibold text-[#E6E8EB]">Relationship Breakdown</h2>
          <p className="mt-0.5 text-[13px] text-[#9AA1AB]">
            Resolved edges persisted in SQLite grouped by relationship type.
          </p>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {edgeEntries.map(([type, count]) => {
              const color = EDGE_COLORS[type as EdgeType] ?? '#9AA1AB';
              const pct = Math.max(2, Math.round((count / maxEdgeCount) * 100));
              return (
                <div key={type} className="rounded-md border border-[#3A3F47] bg-[#2C3036] p-3.5">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="flex items-center gap-2 font-mono font-medium text-[#E6E8EB]">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
                      {type}
                    </span>
                    <span className="font-mono tabular-nums text-[#E6E8EB]">
                      {count.toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[#1C1E21]">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SearchView({
  onNavigateToNode,
}: {
  readonly onNavigateToNode: (nodeId: string) => void;
}): JSX.Element {
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const [results, setResults] = useState<DashboardSearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runSearch = async () => {
    if (query.trim().length === 0) {
      setResults([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const hits = await api.search(query, type, 40);
      setResults(hits);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#1C1E21] p-6 lg:p-8">
      <div className="mx-auto max-w-4xl space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-[#E6E8EB]">Keyword Code Search (FTS5)</h1>
          <p className="mt-1 text-[14px] text-[#9AA1AB]">
            Search indexed files, symbols, and source code locally using SQLite FTS5.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch();
          }}
          className="flex flex-wrap gap-2.5"
        >
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3.5 top-3 h-4 w-4 text-[#9AA1AB]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search symbols, files, or code..."
              className="w-full rounded-md border border-[#3A3F47] bg-[#25282D] py-2.5 pl-10 pr-3.5 text-[14px] text-[#E6E8EB] placeholder-[#9AA1AB] focus:border-[#5FB3A1] focus:outline-none"
            />
          </div>
          <select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="rounded-md border border-[#3A3F47] bg-[#25282D] px-3.5 py-2.5 text-[14px] text-[#E6E8EB] focus:border-[#5FB3A1] focus:outline-none"
          >
            <option value="all">All types</option>
            <option value="function">Function</option>
            <option value="class">Class</option>
            <option value="method">Method</option>
            <option value="interface">Interface</option>
            <option value="file">File</option>
          </select>
          <button
            type="submit"
            className="rounded-md border border-[#5FB3A1] bg-[#5FB3A1]/15 px-5 py-2.5 text-[14px] font-medium text-[#E6E8EB] transition-colors hover:bg-[#5FB3A1]/25"
          >
            Search
          </button>
        </form>

        {error && (
          <div className="rounded-md border border-[#C98C7C]/50 bg-[#C98C7C]/10 p-4 text-[13px] text-[#E6E8EB]">
            {error}
          </div>
        )}
        {loading && <div className="text-[14px] text-[#9AA1AB]">Searching...</div>}

        <div className="space-y-2.5">
          {results.map((hit) => {
            const style = NODE_KIND_STYLES[hit.kind];
            return (
              <button
                key={`${hit.nodeId}-${hit.startLine}`}
                type="button"
                onClick={() => onNavigateToNode(hit.nodeId)}
                className="block w-full rounded-lg border border-[#3A3F47] bg-[#25282D] p-4 text-left transition-colors hover:border-[#5FB3A1]/70"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-[14px] font-medium text-[#E6E8EB]">
                    {hit.name}
                  </span>
                  <span
                    className="rounded border border-[#3A3F47] bg-[#2C3036] px-2 py-0.5 font-mono text-[11px]"
                    style={{ color: style?.color ?? '#9AA1AB' }}
                  >
                    {style?.label ?? hit.kind}
                  </span>
                </div>
                <div className="mt-1 font-mono text-[12px] text-[#9AA1AB]">
                  {hit.filePath}:{hit.startLine}-{hit.endLine}
                </div>
                {hit.snippet && (
                  <div className="mt-2 truncate rounded bg-[#1C1E21] px-3 py-1.5 font-mono text-[12px] text-[#E6E8EB]">
                    {hit.snippet}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function SymbolsView({
  onNavigateToNode,
}: {
  readonly onNavigateToNode: (nodeId: string) => void;
}): JSX.Element {
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const [data, setData] = useState<SymbolListResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .listSymbols(query, type, 80, 0)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {
        // Ignore transient filter errors
      });
    return () => {
      cancelled = true;
    };
  }, [query, type]);

  return (
    <div className="h-full overflow-y-auto bg-[#1C1E21] p-6 lg:p-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[#E6E8EB]">
              Indexed Symbols {data ? `(${data.total.toLocaleString()})` : ''}
            </h1>
            <p className="mt-0.5 text-[14px] text-[#9AA1AB]">
              Click any symbol to jump to it in the dependency graph.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter symbols..."
              className="rounded-md border border-[#3A3F47] bg-[#25282D] px-3.5 py-2 text-[14px] text-[#E6E8EB] placeholder-[#9AA1AB] focus:border-[#5FB3A1] focus:outline-none"
            />
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="rounded-md border border-[#3A3F47] bg-[#25282D] px-3 py-2 text-[14px] text-[#E6E8EB] focus:border-[#5FB3A1] focus:outline-none"
            >
              <option value="all">All kinds</option>
              <option value="function">Function</option>
              <option value="arrow_function">Arrow Function</option>
              <option value="class">Class</option>
              <option value="method">Method</option>
              <option value="interface">Interface</option>
              <option value="type_alias">Type Alias</option>
              <option value="enum">Enum</option>
            </select>
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-[#3A3F47] bg-[#25282D]">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#3A3F47] bg-[#2C3036] text-[11px] font-medium uppercase tracking-wider text-[#9AA1AB]">
              <tr>
                <th className="px-4 py-3">Symbol</th>
                <th className="px-4 py-3">Kind</th>
                <th className="px-4 py-3">Location</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3A3F47]/60">
              {data?.items.map((sym) => {
                const style = NODE_KIND_STYLES[sym.kind];
                return (
                  <tr
                    key={sym.id}
                    onClick={() => onNavigateToNode(sym.id)}
                    className="cursor-pointer transition-colors hover:bg-[#2C3036]"
                  >
                    <td className="px-4 py-3 font-mono font-medium text-[#E6E8EB]">{sym.name}</td>
                    <td className="px-4 py-3">
                      <span
                        className="rounded border border-[#3A3F47] bg-[#1C1E21] px-2 py-0.5 font-mono text-[11px]"
                        style={{ color: style?.color ?? '#9AA1AB' }}
                      >
                        {style?.label ?? sym.kind}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px] text-[#9AA1AB]">
                      {sym.filePath}:{sym.startLine}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function AnalysisView({
  overview,
  onNavigateToNode,
}: {
  readonly overview: OverviewResponse;
  readonly onNavigateToNode: (nodeId: string) => void;
}): JSX.Element {
  return (
    <div className="h-full overflow-y-auto bg-[#1C1E21] p-6 lg:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-[#E6E8EB]">Graph Analysis</h1>
          <p className="mt-1 text-[14px] text-[#9AA1AB]">
            Structural cycles detected across persisted import and call relationships.
          </p>
        </div>

        <div className="rounded-lg border border-[#3A3F47] bg-[#25282D] p-6">
          <div className="flex items-center gap-2.5 text-[15px] font-semibold text-[#E6E8EB]">
            <AlertCircle className="h-5 w-5 text-[#C9A66B]" />
            Detected Directed Cycles ({overview.cycles.cycleCount})
          </div>
          {!overview.cycles.hasCycles ? (
            <div className="mt-3 text-[14px] text-[#8DB38B]">No directed cycles detected.</div>
          ) : (
            <div className="mt-4 space-y-3">
              {overview.cycles.items.map((cycle, idx) => (
                <div key={idx} className="rounded-md border border-[#3A3F47] bg-[#2C3036] p-4">
                  <div className="mb-2 flex items-center gap-2 text-[12px] font-medium text-[#C9A66B]">
                    <span>Cycle {idx + 1}</span>
                    <span className="rounded border border-[#C9A66B]/35 bg-[#C9A66B]/10 px-2 py-0.5 font-mono text-[11px]">
                      {cycle.edgeTypes.join(', ')}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[12px]">
                    {cycle.nodes.map((node) => (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => onNavigateToNode(node.id)}
                        className="rounded border border-[#3A3F47] bg-[#25282D] px-2.5 py-1 text-[#E6E8EB] transition-colors hover:border-[#5FB3A1] hover:text-[#5FB3A1]"
                      >
                        {node.filePath}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
