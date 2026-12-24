import type {
  AiExplainResponse,
  AiStatusResponse,
  DashboardSearchHit,
  EdgeDetailsResponse,
  ExpandDirection,
  GraphSliceResponse,
  NodeDetailsResponse,
  OverviewResponse,
  SourceResponse,
  SymbolListResponse,
} from './types.js';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    let message = `Request failed (HTTP ${response.status})`;
    try {
      const errBody = (await response.json()) as { error?: string };
      if (typeof errBody.error === 'string') {
        message = errBody.error;
      }
    } catch {
      // Keep default HTTP message
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

function getCsrfHeaders(): Record<string, string> {
  const token = document.querySelector<HTMLMetaElement>(
    'meta[name="pathloom-csrf-token"]',
  )?.content;
  return token ? { 'X-Pathloom-Token': token } : {};
}

export const api = {
  getOverview: (): Promise<OverviewResponse> => fetchJson('/api/overview'),
  getInitialGraph: (): Promise<GraphSliceResponse> => fetchJson('/api/graph/initial'),
  refreshGraph: (): Promise<OverviewResponse> =>
    fetchJson('/api/graph/refresh', { method: 'POST' }),
  expandNode: (
    nodeId: string,
    direction: ExpandDirection,
    limit = 80,
  ): Promise<GraphSliceResponse> =>
    fetchJson('/api/graph/expand', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodeId, direction, limit }),
    }),
  getNodeDetails: (nodeId: string): Promise<NodeDetailsResponse> =>
    fetchJson(`/api/nodes/${encodeURIComponent(nodeId)}`),
  getEdgeDetails: (edgeId: string): Promise<EdgeDetailsResponse> =>
    fetchJson(`/api/edges/${encodeURIComponent(edgeId)}`),
  search: async (query: string, type?: string, limit = 25): Promise<DashboardSearchHit[]> => {
    const params = new URLSearchParams({ q: query, limit: String(limit) });
    if (type && type !== 'all') {
      params.set('type', type);
    }
    const res = await fetchJson<{ results: DashboardSearchHit[] }>(`/api/search?${params}`);
    return res.results;
  },
  listSymbols: (query = '', type = 'all', limit = 50, offset = 0): Promise<SymbolListResponse> => {
    const params = new URLSearchParams({
      q: query,
      type,
      limit: String(limit),
      offset: String(offset),
    });
    return fetchJson(`/api/symbols?${params}`);
  },
  getSource: (
    filePath: string,
    start?: number | null,
    end?: number | null,
  ): Promise<SourceResponse> => {
    const params = new URLSearchParams({ path: filePath });
    if (start !== null && start !== undefined) params.set('start', String(start));
    if (end !== null && end !== undefined) params.set('end', String(end));
    return fetchJson(`/api/source?${params}`);
  },
  getAiStatus: (): Promise<AiStatusResponse> => fetchJson('/api/ai/status'),
  setAiConsent: (options: {
    readonly granted?: boolean;
    readonly revokeAll?: boolean;
  }): Promise<{ readonly remoteConsentGranted: boolean }> =>
    fetchJson('/api/ai/consent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getCsrfHeaders() },
      body: JSON.stringify(options),
    }),
  explainNode: (
    nodeId: string,
    options?: { readonly consentAccepted?: boolean; readonly rememberConsent?: boolean },
  ): Promise<AiExplainResponse> =>
    fetchJson('/api/ai/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getCsrfHeaders() },
      body: JSON.stringify({
        nodeId,
        ...(options?.consentAccepted ? { consentAccepted: true } : {}),
        ...(options?.rememberConsent ? { rememberConsent: true } : {}),
      }),
    }),
};
