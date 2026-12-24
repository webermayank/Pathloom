import { mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { indexRepository } from '@pathloom/core';
import { PathloomError } from '@pathloom/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { createCli } from '../src/cli.js';
import { createDashboardServer } from '../src/dashboard/server.js';
import type {
  EdgeDetailsResponse,
  GraphSliceResponse,
  NodeDetailsResponse,
  OverviewResponse,
  SourceResponse,
} from '../src/dashboard/types.js';

const tempDirs: string[] = [];

async function createIndexedRepo(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pathloom-dash-api-test-'));
  tempDirs.push(dir);
  await mkdir(path.join(dir, 'src'), { recursive: true });
  await writeFile(
    path.join(dir, 'src', 'math.ts'),
    'export function add(a: number, b: number): number {\n  return a + b;\n}\n',
  );
  await writeFile(
    path.join(dir, 'src', 'app.ts'),
    [
      "import { add } from './math.js';",
      'export function runApp(): number {',
      '  const x = Math.round(1.4);',
      '  return add(x, 2);',
      '}',
    ].join('\n'),
  );
  await indexRepository(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe('Dashboard API server & CLI registration', () => {
  it('registers the dashboard CLI command with --port and --no-open', () => {
    const program = createCli();
    const dashCmd = program.commands.find((c) => c.name() === 'dashboard');
    expect(dashCmd).toBeDefined();
    expect(dashCmd?.options.map((o) => o.long)).toEqual(
      expect.arrayContaining(['--port', '--no-open']),
    );
  });

  it('rejects unindexed repositories cleanly', async () => {
    const emptyDir = await mkdtemp(path.join(os.tmpdir(), 'pathloom-dash-unindexed-'));
    tempDirs.push(emptyDir);
    await expect(createDashboardServer({ repositoryPath: emptyDir })).rejects.toBeInstanceOf(
      PathloomError,
    );
  });

  it('serves overview, initial graph, expand, node/edge details, search, source, and refresh with path-traversal protection', async () => {
    const repo = await createIndexedRepo();
    const { app } = await createDashboardServer({ repositoryPath: repo });

    try {
      const ovRes = await app.inject({ method: 'GET', url: '/api/overview' });
      expect(ovRes.statusCode).toBe(200);
      const ov = ovRes.json<OverviewResponse>();
      expect(ov.stats.fileNodes).toBe(2);
      expect(ov.stats.edgeCountsByType.CALLS).toBeGreaterThanOrEqual(1);

      const initRes = await app.inject({ method: 'GET', url: '/api/graph/initial' });
      expect(initRes.statusCode).toBe(200);
      const initial = initRes.json<GraphSliceResponse>();
      expect(initial.nodes).toHaveLength(2);
      expect(initial.edges.some((e) => e.type === 'IMPORTS')).toBe(true);

      const expandRes = await app.inject({
        method: 'POST',
        url: '/api/graph/expand',
        payload: { nodeId: 'file:src/app.ts', direction: 'contains' },
      });
      expect(expandRes.statusCode).toBe(200);
      const expanded = expandRes.json<GraphSliceResponse>();
      const runAppNode = expanded.nodes.find((n) => n.name === 'runApp');
      expect(runAppNode).toBeDefined();

      const nodeRes = await app.inject({
        method: 'GET',
        url: `/api/nodes/${encodeURIComponent(runAppNode!.id)}`,
      });
      expect(nodeRes.statusCode).toBe(200);
      const nodeDetails = nodeRes.json<NodeDetailsResponse>();
      expect(nodeDetails.relationships.calls.some((c) => c.name === 'add')).toBe(true);
      expect(nodeDetails.unresolved.some((u) => u.targetSpecifier === 'Math.round')).toBe(true);

      const edgeId = initial.edges[0]!.id;
      const edgeRes = await app.inject({
        method: 'GET',
        url: `/api/edges/${encodeURIComponent(edgeId)}`,
      });
      expect(edgeRes.statusCode).toBe(200);
      expect(edgeRes.json<EdgeDetailsResponse>().edge.type).toBe('IMPORTS');

      const searchRes = await app.inject({ method: 'GET', url: '/api/search?q=runApp' });
      expect(searchRes.statusCode).toBe(200);
      const searchJson = searchRes.json<{ results: Array<{ nodeId: string }> }>();
      expect(searchJson.results[0]?.nodeId).toBe(runAppNode!.id);

      const srcRes = await app.inject({
        method: 'GET',
        url: '/api/source?path=src/app.ts&start=2&end=4',
      });
      expect(srcRes.statusCode).toBe(200);
      const srcJson = srcRes.json<SourceResponse>();
      expect(srcJson.lines.some((l) => l.highlighted && l.text.includes('runApp'))).toBe(true);

      // Path traversal must be blocked with 403
      const traversalRes = await app.inject({
        method: 'GET',
        url: '/api/source?path=../../package.json',
      });
      expect(traversalRes.statusCode).toBe(403);

      // Deleted source file handled gracefully with 404
      await unlink(path.join(repo, 'src', 'math.ts'));
      const deletedSrcRes = await app.inject({
        method: 'GET',
        url: '/api/source?path=src/math.ts',
      });
      expect(deletedSrcRes.statusCode).toBe(404);

      // Refresh after re-index reflects removed file
      await indexRepository(repo);
      const refreshRes = await app.inject({ method: 'POST', url: '/api/graph/refresh' });
      expect(refreshRes.statusCode).toBe(200);
      expect(refreshRes.json<OverviewResponse>().stats.fileNodes).toBe(1);
    } finally {
      await app.close();
    }
  });
});
