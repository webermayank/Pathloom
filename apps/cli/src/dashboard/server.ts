import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import {
  createGenerationProvider,
  explainSymbolWithAi,
  resolveEffectiveAiConfig,
  revokeAllRemoteConsent,
  setRemoteConsentForProvider,
  truncateSourceSnippet,
  type ExplanationContext,
  type RelationshipSummary,
} from '@pathloom/core';
import { PathloomError } from '@pathloom/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { DashboardQueryService } from './queries.js';
import type { ExpandDirection } from './types.js';

export interface DashboardServerOptions {
  readonly repositoryPath: string;
  readonly port?: number;
  readonly staticDir?: string;
}

const VALID_EXPAND_DIRECTIONS = new Set<ExpandDirection>([
  'callers',
  'callees',
  'dependencies',
  'dependents',
  'contains',
  'parent',
  'inheritance',
  'neighborhood',
]);

const LOOPBACK_HOST_RE = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;
const LOOPBACK_ORIGIN_RE = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;

function isLoopbackHost(host: string | undefined): boolean {
  return typeof host === 'string' && LOOPBACK_HOST_RE.test(host.trim());
}

function isLoopbackOrigin(origin: string | undefined): boolean {
  return typeof origin === 'string' && LOOPBACK_ORIGIN_RE.test(origin.trim());
}

function tokensMatch(expected: string, actual: string | undefined): boolean {
  if (typeof actual !== 'string' || actual.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(actual, 'utf8'));
}

export async function createDashboardServer(options: DashboardServerOptions): Promise<{
  readonly app: FastifyInstance;
  readonly service: DashboardQueryService;
  readonly csrfToken: string;
}> {
  const service = new DashboardQueryService(options.repositoryPath);
  const csrfToken = randomBytes(32).toString('base64url');
  const app = Fastify({ logger: false });

  await app.register(cors, {
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      callback(null, isLoopbackOrigin(origin));
    },
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'X-Pathloom-Token'],
  });

  app.addHook('onRequest', (request, reply, done) => {
    const urlPath = request.url.split('?')[0] ?? request.url;
    if (!urlPath.startsWith('/api/')) {
      done();
      return;
    }

    if (!isLoopbackHost(request.headers.host)) {
      void reply.status(403).send({
        error: 'Forbidden: dashboard API accepts loopback Host headers only.',
        code: 'INVALID_HOST',
      });
      return;
    }

    if (request.method === 'POST' && urlPath.startsWith('/api/ai/')) {
      const origin = request.headers.origin;
      if (origin !== undefined && !isLoopbackOrigin(origin)) {
        void reply.status(403).send({
          error: 'Forbidden: cross-origin AI requests are not allowed.',
          code: 'INVALID_ORIGIN',
        });
        return;
      }

      const providedToken = request.headers['x-pathloom-token'];
      if (!tokensMatch(csrfToken, typeof providedToken === 'string' ? providedToken : undefined)) {
        void reply.status(403).send({
          error: 'Forbidden: missing or invalid dashboard security token.',
          code: 'INVALID_CSRF_TOKEN',
        });
        return;
      }
    }

    done();
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof PathloomError) {
      const statusCode =
        error.code === 'NOT_FOUND' ||
        error.code === 'NODE_NOT_FOUND' ||
        error.code === 'EDGE_NOT_FOUND'
          ? 404
          : error.code === 'PATH_OUTSIDE_ROOT' || error.code === 'AI_CONSENT_REQUIRED'
            ? 403
            : error.code === 'DATABASE_NOT_FOUND'
              ? 400
              : 400;
      void reply.status(statusCode).send({ error: error.message, code: error.code });
      return;
    }

    void reply.status(500).send({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
  });

  app.get('/api/overview', () => service.getOverview());

  app.get('/api/graph/initial', () => service.getInitialGraph());

  app.post('/api/graph/refresh', () => service.refresh());

  app.post<{
    Body: { nodeId?: string; direction?: string; limit?: number };
  }>('/api/graph/expand', (request) => {
    const { nodeId, direction, limit } = request.body ?? {};
    if (!nodeId || typeof nodeId !== 'string') {
      throw new PathloomError('Missing required field "nodeId".', 'INVALID_REQUEST');
    }
    const dir = (direction ?? 'neighborhood') as ExpandDirection;
    if (!VALID_EXPAND_DIRECTIONS.has(dir)) {
      throw new PathloomError(`Invalid expansion direction "${dir}".`, 'INVALID_REQUEST');
    }
    return service.expandNode(nodeId, dir, typeof limit === 'number' ? limit : undefined);
  });

  app.get<{ Params: { id: string } }>('/api/nodes/:id', (request) =>
    service.getNodeDetails(decodeURIComponent(request.params.id)),
  );

  app.get<{ Params: { id: string } }>('/api/edges/:id', (request) =>
    service.getEdgeDetails(decodeURIComponent(request.params.id)),
  );

  app.get<{
    Querystring: { q?: string; type?: string; limit?: string };
  }>('/api/search', (request) => {
    const q = request.query.q ?? '';
    const limit = request.query.limit ? Number(request.query.limit) : 25;
    return {
      query: q,
      results: service.search(q, request.query.type, Number.isFinite(limit) ? limit : 25),
    };
  });

  app.get<{
    Querystring: { q?: string; type?: string; limit?: string; offset?: string };
  }>('/api/symbols', (request) => {
    const limit = request.query.limit ? Number(request.query.limit) : 50;
    const offset = request.query.offset ? Number(request.query.offset) : 0;
    return service.listSymbols(
      request.query.q ?? '',
      request.query.type ?? 'all',
      Number.isFinite(limit) ? limit : 50,
      Number.isFinite(offset) ? offset : 0,
    );
  });

  app.get<{
    Querystring: { path?: string; start?: string; end?: string };
  }>('/api/source', (request) => {
    const filePath = request.query.path ?? '';
    const start = request.query.start ? Number(request.query.start) : undefined;
    const end = request.query.end ? Number(request.query.end) : undefined;
    return service.readSourceFile(
      filePath,
      start !== undefined && Number.isFinite(start) ? start : undefined,
      end !== undefined && Number.isFinite(end) ? end : undefined,
    );
  });

  app.get('/api/ai/status', async () => {
    const { effective } = await resolveEffectiveAiConfig();
    const ready =
      effective.configured &&
      (effective.provider === 'ollama' || effective.credentialSource !== 'missing');
    return {
      configured: effective.configured,
      ready,
      provider: effective.provider,
      model: effective.model,
      isRemote: effective.isRemote,
      credentialSource: effective.credentialSource,
      remoteConsentGranted: effective.remoteConsentGranted,
    };
  });

  app.post<{ Body: { granted?: boolean; revokeAll?: boolean } }>(
    '/api/ai/consent',
    async (request) => {
      const body = request.body ?? {};
      if (body.revokeAll === true) {
        revokeAllRemoteConsent();
        return { remoteConsentGranted: false };
      }
      const { effective } = await resolveEffectiveAiConfig();
      if (!effective.configured || !effective.provider) {
        throw new PathloomError('AI explanations are not configured.', 'AI_NOT_CONFIGURED');
      }
      const granted = body.granted === true;
      setRemoteConsentForProvider(effective.provider, granted);
      return {
        provider: effective.provider,
        remoteConsentGranted: !effective.isRemote || granted,
      };
    },
  );

  app.post<{
    Body: { nodeId?: string; consentAccepted?: boolean; rememberConsent?: boolean };
  }>('/api/ai/explain', async (request) => {
    const nodeId = request.body?.nodeId;
    if (!nodeId || typeof nodeId !== 'string') {
      throw new PathloomError('Missing required field "nodeId".', 'INVALID_REQUEST');
    }

    const { effective, apiKey } = await resolveEffectiveAiConfig();
    if (!effective.configured || !effective.provider) {
      throw new PathloomError(
        'AI explanations are not configured. Run "pathloom ai setup" in your terminal.',
        'AI_NOT_CONFIGURED',
      );
    }

    if (effective.isRemote && !effective.remoteConsentGranted) {
      if (request.body?.consentAccepted !== true) {
        throw new PathloomError(
          `Explicit confirmation is required before sending code context to remote provider "${effective.provider}".`,
          'AI_CONSENT_REQUIRED',
        );
      }
      if (request.body.rememberConsent === true) {
        setRemoteConsentForProvider(effective.provider, true);
      }
    }

    const details = service.getNodeDetails(nodeId);
    const source = service.readSourceFile(
      details.node.filePath,
      details.node.startLine ?? undefined,
      details.node.endLine ?? undefined,
    );
    const highlighted = source.lines
      .filter((line) => line.highlighted)
      .map((line) => `${line.lineNumber}: ${line.text}`)
      .join('\n');
    const rawSnippet =
      highlighted.length > 0
        ? highlighted
        : source.lines.map((line) => `${line.lineNumber}: ${line.text}`).join('\n');
    const snippet = truncateSourceSnippet(rawSnippet, effective.maxContextChars);

    const toRelSummary = (
      items: readonly { name: string; kind: string; filePath: string; startLine: number | null }[],
    ): RelationshipSummary[] =>
      items.map((item) => ({
        name: item.name,
        kind: item.kind,
        filePath: item.filePath,
        startLine: item.startLine,
      }));

    const context: ExplanationContext = {
      nodeId: details.node.id,
      name: details.node.name,
      kind: details.node.kind,
      filePath: details.node.filePath,
      startLine: details.node.startLine,
      endLine: details.node.endLine,
      isExported: details.node.isExported,
      sourceSnippet: snippet.text,
      sourceTruncated: snippet.truncated,
      callers: toRelSummary(details.relationships.calledBy),
      callees: toRelSummary(details.relationships.calls),
      imports: toRelSummary(details.relationships.imports),
      importedBy: toRelSummary(details.relationships.importedBy),
      parent: toRelSummary(details.relationships.parent),
      inheritance: toRelSummary(details.relationships.inheritance),
      unresolvedCount: details.unresolved.length,
    };

    const provider = createGenerationProvider(effective, apiKey);
    return await explainSymbolWithAi(context, provider);
  });

  const packagedStaticDir = path.resolve(import.meta.dirname, '..', '..', 'dashboard-dist');
  const workspaceStaticDir = path.resolve(
    import.meta.dirname,
    '..',
    '..',
    '..',
    'dashboard',
    'dist',
  );
  const resolvedStaticDir =
    options.staticDir ?? (existsSync(packagedStaticDir) ? packagedStaticDir : workspaceStaticDir);

  if (existsSync(resolvedStaticDir)) {
    const indexPath = path.join(resolvedStaticDir, 'index.html');
    const sendIndexHtml = (reply: {
      header: (name: string, value: string) => unknown;
      type: (contentType: string) => unknown;
      send: (payload: string) => unknown;
    }): void => {
      const rawHtml = existsSync(indexPath) ? readFileSync(indexPath, 'utf8') : '';
      const injected = rawHtml.includes('</head>')
        ? rawHtml.replace(
            '</head>',
            `  <meta name="pathloom-csrf-token" content="${csrfToken}" />\n  </head>`,
          )
        : rawHtml;
      reply.header('Cache-Control', 'no-store');
      reply.type('text/html; charset=utf-8');
      reply.send(injected);
    };

    await app.register(fastifyStatic, {
      root: resolvedStaticDir,
      prefix: '/',
      wildcard: false,
      index: false,
    });

    app.get('/', (_request, reply) => {
      sendIndexHtml(reply);
    });

    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/')) {
        void reply.status(404).send({ error: 'API route not found', code: 'NOT_FOUND' });
        return;
      }
      sendIndexHtml(reply);
    });
  }

  return { app, service, csrfToken };
}
