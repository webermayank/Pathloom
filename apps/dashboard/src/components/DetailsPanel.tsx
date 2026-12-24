import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  ExternalLink,
  Plus,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import { useEffect, useState, type JSX } from 'react';
import { api } from '../api.js';
import type {
  AiExplainResponse,
  AiStatusResponse,
  ApiNodeSummary,
  EdgeDetailsResponse,
  ExpandDirection,
  NodeDetailsResponse,
  SourceResponse,
} from '../types.js';
import { NODE_KIND_STYLES } from './CustomNode.js';

interface DetailsPanelProps {
  readonly nodeDetails: NodeDetailsResponse | null;
  readonly edgeDetails: EdgeDetailsResponse | null;
  readonly canGoBack: boolean;
  readonly canCollapseGraph: boolean;
  readonly loading: boolean;
  readonly onGoBack: () => void;
  readonly onCollapseGraph: () => void;
  readonly onClose: () => void;
  readonly onSelectNode: (nodeId: string) => void;
  readonly onExpand: (nodeId: string, direction: ExpandDirection) => void;
}

export function DetailsPanel({
  nodeDetails,
  edgeDetails,
  canGoBack,
  canCollapseGraph,
  loading,
  onGoBack,
  onCollapseGraph,
  onClose,
  onSelectNode,
  onExpand,
}: DetailsPanelProps): JSX.Element | null {
  const [source, setSource] = useState<SourceResponse | null>(null);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [aiResult, setAiResult] = useState<AiExplainResponse | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiConfirmOpen, setAiConfirmOpen] = useState(false);

  useEffect(() => {
    setAiResult(null);
    setAiError(null);
    setAiLoading(false);
    setAiConfirmOpen(false);
    if (!nodeDetails) return;

    let cancelled = false;
    api
      .getAiStatus()
      .then((res) => {
        if (!cancelled) setAiStatus(res);
      })
      .catch(() => {
        if (!cancelled) setAiStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, [nodeDetails]);

  const runExplainRequest = (consentAccepted?: boolean, rememberConsent?: boolean): void => {
    if (!nodeDetails || aiLoading) return;
    setAiConfirmOpen(false);
    setAiLoading(true);
    setAiError(null);
    setAiResult(null);
    api
      .explainNode(nodeDetails.node.id, {
        ...(consentAccepted ? { consentAccepted: true } : {}),
        ...(rememberConsent ? { rememberConsent: true } : {}),
      })
      .then((res) => {
        setAiResult(res);
        if (rememberConsent) {
          setAiStatus((prev) => (prev ? { ...prev, remoteConsentGranted: true } : prev));
        }
      })
      .catch((err: unknown) => {
        setAiError(err instanceof Error ? err.message : 'Unable to generate AI explanation.');
      })
      .finally(() => setAiLoading(false));
  };

  const handleExplainWithAi = (): void => {
    if (!nodeDetails || aiLoading) return;
    if (aiStatus?.configured && aiStatus.isRemote && !aiStatus.remoteConsentGranted) {
      setAiConfirmOpen(true);
      setAiError(null);
      return;
    }
    runExplainRequest();
  };

  const handleRevokeConsent = (): void => {
    api
      .setAiConsent({ granted: false })
      .then((res) => {
        setAiStatus((prev) =>
          prev ? { ...prev, remoteConsentGranted: res.remoteConsentGranted } : prev,
        );
      })
      .catch((err: unknown) => {
        setAiError(err instanceof Error ? err.message : 'Unable to revoke remote AI consent.');
      });
  };

  useEffect(() => {
    if (!nodeDetails) {
      setSource(null);
      setSourceError(null);
      return;
    }

    let cancelled = false;
    setSourceLoading(true);
    setSourceError(null);

    api
      .getSource(nodeDetails.node.filePath, nodeDetails.node.startLine, nodeDetails.node.endLine)
      .then((res) => {
        if (!cancelled) setSource(res);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setSource(null);
          setSourceError(err instanceof Error ? err.message : 'Unable to load source file.');
        }
      })
      .finally(() => {
        if (!cancelled) setSourceLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [nodeDetails]);

  if (!nodeDetails && !edgeDetails && !loading) {
    return null;
  }

  const nodeStyle = nodeDetails ? (NODE_KIND_STYLES[nodeDetails.node.kind] ?? null) : null;

  return (
    <aside className="flex h-full w-[380px] max-w-[44vw] shrink-0 flex-col border-l border-[#3A3F47] bg-[#25282D] lg:w-[416px]">
      <div className="flex items-center justify-between border-b border-[#3A3F47] px-4 py-3">
        <div className="flex items-center gap-2">
          {canGoBack && (
            <button
              type="button"
              onClick={onGoBack}
              className="rounded-md border border-[#3A3F47] bg-[#2C3036] p-1.5 text-[#9AA1AB] transition-colors hover:border-[#525965] hover:text-[#E6E8EB]"
              title="Back to previous selection"
              aria-label="Back to previous selection"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <span className="text-[14px] font-semibold text-[#E6E8EB]">
            {edgeDetails ? 'Edge Details' : 'Node Details'}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1.5 text-[#9AA1AB] transition-colors hover:bg-[#2C3036] hover:text-[#E6E8EB]"
          title="Close panel (Esc)"
          aria-label="Close panel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 text-[13px]">
        {loading && (
          <div className="py-12 text-center text-[13px] text-[#9AA1AB]">Loading details...</div>
        )}

        {!loading && edgeDetails && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-[#3A3F47] bg-[#2C3036] px-2.5 py-1 text-[12px] font-semibold text-[#E6E8EB]">
                {edgeDetails.edge.type}
              </span>
              <span
                className={[
                  'rounded-md border px-2.5 py-1 text-[12px]',
                  edgeDetails.edge.resolutionStatus === 'resolved'
                    ? 'border-[#8DB38B]/40 bg-[#8DB38B]/10 text-[#8DB38B]'
                    : 'border-[#C9A66B]/40 bg-[#C9A66B]/10 text-[#C9A66B]',
                ].join(' ')}
              >
                {edgeDetails.edge.resolutionStatus}
              </span>
            </div>

            {edgeDetails.sourceNode && (
              <RelationSection
                title="Source Node"
                items={[edgeDetails.sourceNode]}
                onSelect={onSelectNode}
              />
            )}
            {edgeDetails.targetNode && (
              <RelationSection
                title="Target Node"
                items={[edgeDetails.targetNode]}
                onSelect={onSelectNode}
              />
            )}

            {edgeDetails.edge.location && (
              <div className="rounded-lg border border-[#3A3F47] bg-[#2C3036] p-3.5">
                <div className="text-[11px] font-medium uppercase tracking-wider text-[#9AA1AB]">
                  Source Location
                </div>
                <div className="mt-1.5 font-mono text-[12px] text-[#E6E8EB]">
                  Line {edgeDetails.edge.location.startLine}:{edgeDetails.edge.location.startColumn}{' '}
                  – {edgeDetails.edge.location.endLine}:{edgeDetails.edge.location.endColumn}
                </div>
              </div>
            )}

            <div className="rounded-lg border border-[#3A3F47] bg-[#2C3036] p-3.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#9AA1AB]">
                Metadata
              </div>
              <pre className="mt-2 overflow-x-auto font-mono text-[11px] leading-relaxed text-[#E6E8EB]">
                {JSON.stringify(edgeDetails.edge.metadata, null, 2)}
              </pre>
            </div>
          </div>
        )}

        {!loading && nodeDetails && (
          <div className="space-y-4">
            <div className="rounded-lg border border-[#3A3F47] bg-[#2C3036] p-4">
              <div className="flex items-start justify-between gap-2">
                <h2
                  className="break-words text-[16px] font-semibold leading-snug text-[#E6E8EB]"
                  title={nodeDetails.node.name}
                >
                  {nodeDetails.node.name}
                </h2>
                <span
                  className="shrink-0 rounded border border-[#3A3F47] bg-[#25282D] px-2 py-0.5 font-mono text-[11px]"
                  style={{ color: nodeStyle?.color ?? '#9AA1AB' }}
                >
                  {nodeStyle?.label ?? nodeDetails.node.kind}
                </span>
              </div>
              <div className="mt-2 break-all font-mono text-[12px] text-[#9AA1AB]">
                {nodeDetails.node.filePath}
                {nodeDetails.node.startLine
                  ? `:${nodeDetails.node.startLine}-${nodeDetails.node.endLine}`
                  : ''}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {nodeDetails.node.isExported && (
                  <span className="rounded border border-[#8DB38B]/40 bg-[#8DB38B]/10 px-2 py-1 text-[11px] font-medium text-[#8DB38B]">
                    Exported
                  </span>
                )}
                <a
                  href={buildVsCodeUrl(nodeDetails.absolutePath, nodeDetails.node.startLine)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#3A3F47] bg-[#25282D] px-2.5 py-1 text-[12px] font-medium text-[#E6E8EB] transition-colors hover:border-[#5FB3A1]/60 hover:text-[#5FB3A1]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open in VS Code
                </a>
              </div>
            </div>

            <div className="rounded-lg border border-[#3A3F47] bg-[#2C3036] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#9AA1AB]">
                  AI Explanation (Optional)
                </span>
                {aiStatus?.configured && aiStatus.provider && (
                  <span className="font-mono text-[10px] text-[#9AA1AB]">
                    {aiStatus.provider}
                    {aiStatus.isRemote ? ' (remote)' : ' (local)'}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleExplainWithAi}
                disabled={aiLoading}
                className="mt-2.5 inline-flex w-full items-center justify-center gap-2 rounded-md border border-[#5FB3A1]/60 bg-[#5FB3A1]/15 px-3 py-2 text-[12px] font-medium text-[#E6E8EB] transition-colors hover:bg-[#5FB3A1]/25 disabled:cursor-wait disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#5FB3A1]" />
                {aiLoading ? 'Generating explanation...' : 'Explain with AI'}
              </button>

              {aiStatus?.configured && aiStatus.isRemote && !aiConfirmOpen && (
                <div className="mt-2 flex items-start justify-between gap-2 text-[11px] leading-relaxed text-[#C9A66B]">
                  <span>
                    Remote provider: clicking above sends this bounded snippet (best-effort secret
                    redaction applied) and direct graph summaries to {aiStatus.provider}.
                  </span>
                  {aiStatus.remoteConsentGranted && (
                    <button
                      type="button"
                      onClick={handleRevokeConsent}
                      className="shrink-0 underline hover:text-[#E6E8EB]"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              )}

              {aiConfirmOpen && aiStatus?.provider && (
                <div className="mt-2.5 space-y-2.5 rounded border border-[#C9A66B]/50 bg-[#1C1E21] p-3 text-[11px] leading-relaxed text-[#E6E8EB]">
                  <p className="font-medium text-[#C9A66B]">
                    Confirm sending context to {aiStatus.provider}
                  </p>
                  <p className="text-[#9AA1AB]">
                    Sending this request transmits the selected node’s bounded source snippet and
                    direct 1-hop graph summaries (names, kinds, paths, lines) to{' '}
                    <span className="font-mono text-[#E6E8EB]">{aiStatus.provider}</span>.
                    Best-effort secret redaction runs first, but cannot guarantee removal of all
                    secrets.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => runExplainRequest(true, false)}
                      className="rounded border border-[#5FB3A1]/60 bg-[#5FB3A1]/15 px-2.5 py-1 font-medium text-[#E6E8EB] hover:bg-[#5FB3A1]/25"
                    >
                      Send once
                    </button>
                    <button
                      type="button"
                      onClick={() => runExplainRequest(true, true)}
                      className="rounded border border-[#3A3F47] bg-[#2C3036] px-2.5 py-1 font-medium text-[#E6E8EB] hover:border-[#5FB3A1]/60"
                    >
                      Remember &amp; send
                    </button>
                    <button
                      type="button"
                      onClick={() => setAiConfirmOpen(false)}
                      className="rounded border border-[#3A3F47] px-2.5 py-1 text-[#9AA1AB] hover:text-[#E6E8EB]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {aiStatus && !aiStatus.configured && (
                <p className="mt-2 text-[11px] leading-relaxed text-[#9AA1AB]">
                  Not configured. Run{' '}
                  <code className="font-mono text-[#E6E8EB]">pathloom ai setup</code> in your
                  terminal to enable optional explanations.
                </p>
              )}

              {aiError && (
                <div className="mt-2.5 rounded border border-[#C98C7C]/45 bg-[#C98C7C]/10 px-3 py-2 text-[12px] text-[#E6E8EB]">
                  {aiError}
                </div>
              )}

              {aiResult && (
                <div className="mt-3 space-y-2 rounded border border-[#3A3F47] bg-[#1C1E21] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9AA1AB]">
                    <span className="font-mono text-[#5FB3A1]">
                      {aiResult.provider} / {aiResult.model}
                    </span>
                    <span>
                      {aiResult.relationshipsIncluded} rels · {Math.round(aiResult.durationMs)} ms
                    </span>
                  </div>
                  <div className="whitespace-pre-wrap text-[12px] leading-relaxed text-[#E6E8EB]">
                    {aiResult.explanation}
                  </div>
                  {aiResult.secretsRedacted && (
                    <div className="text-[11px] text-[#C9A66B]">
                      Best-effort redaction masked {aiResult.redactionCount} potential secret
                      pattern{aiResult.redactionCount === 1 ? '' : 's'} before sending. Always
                      review sensitive code before using remote providers.
                    </div>
                  )}
                  {aiResult.contextTruncated && (
                    <div className="text-[11px] text-[#C9A66B]">
                      Source snippet was truncated to respect the context limit.
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-[#3A3F47] bg-[#2C3036] p-4">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#9AA1AB]">
                  Explore In Place
                </span>
                {canCollapseGraph && (
                  <button
                    type="button"
                    onClick={onCollapseGraph}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[#9AA1AB] transition-colors hover:bg-[#25282D] hover:text-[#E6E8EB]"
                    title="Restore previous graph state"
                  >
                    <Undo2 className="h-3 w-3" />
                    Undo expand
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {nodeDetails.node.type === 'file' ? (
                  <>
                    <ExpandButton
                      label="Symbols"
                      onClick={() => onExpand(nodeDetails.node.id, 'contains')}
                    />
                    <ExpandButton
                      label="Dependencies"
                      onClick={() => onExpand(nodeDetails.node.id, 'dependencies')}
                    />
                    <ExpandButton
                      label="Dependents"
                      onClick={() => onExpand(nodeDetails.node.id, 'dependents')}
                    />
                  </>
                ) : (
                  <>
                    <ExpandButton
                      label="Callers"
                      onClick={() => onExpand(nodeDetails.node.id, 'callers')}
                    />
                    <ExpandButton
                      label="Callees"
                      onClick={() => onExpand(nodeDetails.node.id, 'callees')}
                    />
                    <ExpandButton
                      label="Parent"
                      onClick={() => onExpand(nodeDetails.node.id, 'parent')}
                    />
                    <ExpandButton
                      label="Inheritance"
                      onClick={() => onExpand(nodeDetails.node.id, 'inheritance')}
                    />
                  </>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <RelationSection
                title="Calls"
                items={nodeDetails.relationships.calls}
                onSelect={onSelectNode}
              />
              <RelationSection
                title="Called by"
                items={nodeDetails.relationships.calledBy}
                onSelect={onSelectNode}
              />
              <RelationSection
                title="Imports / Dependencies"
                items={nodeDetails.relationships.imports}
                onSelect={onSelectNode}
              />
              <RelationSection
                title="Imported by / Dependents"
                items={nodeDetails.relationships.importedBy}
                onSelect={onSelectNode}
              />
              <RelationSection
                title="Parent / Containing"
                items={nodeDetails.relationships.parent}
                onSelect={onSelectNode}
              />
              <RelationSection
                title="Inheritance"
                items={nodeDetails.relationships.inheritance}
                onSelect={onSelectNode}
              />
              <RelationSection
                title="Contains"
                items={nodeDetails.relationships.contains.slice(0, 40)}
                onSelect={onSelectNode}
              />
            </div>

            {nodeDetails.unresolved.length > 0 && (
              <div className="rounded-lg border border-[#C9A66B]/35 bg-[#C9A66B]/10 p-3.5">
                <div className="mb-2 flex items-center gap-2 text-[12px] font-medium text-[#C9A66B]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Unresolved / Syntactic ({nodeDetails.unresolved.length})
                </div>
                <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                  {nodeDetails.unresolved.map((rel, idx) => (
                    <div
                      key={`${rel.type}-${rel.targetSpecifier}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded bg-[#25282D] px-2.5 py-1.5 font-mono text-[11px] text-[#E6E8EB]"
                    >
                      <span className="truncate">{rel.targetSpecifier}</span>
                      <span className="shrink-0 text-[#C9A66B]">{rel.type}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="overflow-hidden rounded-lg border border-[#3A3F47] bg-[#1C1E21]">
              <div className="border-b border-[#3A3F47] bg-[#2C3036] px-3.5 py-2 text-[12px] font-medium text-[#E6E8EB]">
                Source Preview
                {source ? (
                  <span className="ml-2 font-normal text-[#9AA1AB]">
                    lines {source.startLine}–{source.endLine} of {source.totalLines}
                  </span>
                ) : null}
              </div>
              {sourceLoading && (
                <div className="p-4 text-[12px] text-[#9AA1AB]">Loading source code...</div>
              )}
              {sourceError && <div className="p-4 text-[12px] text-[#C9A66B]">{sourceError}</div>}
              {!sourceLoading && !sourceError && source && (
                <div className="max-h-96 overflow-auto py-2 font-mono text-[12px] leading-6">
                  {source.lines.map((line) => (
                    <div
                      key={line.lineNumber}
                      className={[
                        'flex px-3',
                        line.highlighted
                          ? 'border-l-2 border-[#5FB3A1] bg-[#5FB3A1]/12 text-[#E6E8EB]'
                          : 'border-l-2 border-transparent text-[#9AA1AB] hover:bg-[#25282D]',
                      ].join(' ')}
                    >
                      <span className="mr-3.5 w-8 shrink-0 select-none text-right text-[#6E7582]">
                        {line.lineNumber}
                      </span>
                      <span className="whitespace-pre">{line.text || ' '}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

function ExpandButton({
  label,
  onClick,
}: {
  readonly label: string;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-md border border-[#3A3F47] bg-[#25282D] px-3 py-1.5 text-[12px] font-medium text-[#E6E8EB] transition-colors hover:border-[#5FB3A1] hover:text-[#5FB3A1]"
    >
      <Plus className="h-3.5 w-3.5 text-[#5FB3A1]" />
      {label}
    </button>
  );
}

function RelationSection({
  title,
  items,
  onSelect,
}: {
  readonly title: string;
  readonly items: readonly ApiNodeSummary[];
  readonly onSelect: (nodeId: string) => void;
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <div>
      <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-[#9AA1AB]">
        {title} ({items.length})
      </div>
      <div className="space-y-1.5">
        {items.map((item) => {
          const itemStyle = NODE_KIND_STYLES[item.kind];
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className="flex w-full items-center justify-between gap-2 rounded-md border border-[#3A3F47] bg-[#2C3036] px-3 py-2 text-left transition-colors hover:border-[#5FB3A1]/70"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: itemStyle?.color ?? '#9AA1AB' }}
                  />
                  <span className="truncate font-mono text-[12px] font-medium text-[#E6E8EB]">
                    {item.name}
                  </span>
                </div>
                <div className="mt-0.5 truncate pl-4 font-mono text-[11px] text-[#9AA1AB]">
                  {item.filePath}
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#6E7582]" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

function buildVsCodeUrl(absolutePath: string, startLine: number | null): string {
  const normalized = absolutePath.replace(/\\/g, '/');
  const lineSuffix = startLine ? `:${startLine}` : '';
  return `vscode://file/${normalized}${lineSuffix}`;
}
