import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PathloomError } from '@pathloom/shared';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildRepositoryGraph,
  createFileNodeId,
  findCycles,
  findShortestPath,
  getDirectDependencies,
  getDirectDependents,
  getGraphStats,
  getTransitiveDependents,
  topologicalSort,
} from '../src/graph/index.js';
import { indexRepository } from '../src/indexing/index.js';

const tempDirs: string[] = [];

async function createTempRepo(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pathloom-graph-int-test-'));
  tempDirs.push(dir);
  return dir;
}

async function writeRepoFile(repoRoot: string, relPath: string, content: string): Promise<void> {
  const fullPath = path.join(repoRoot, ...relPath.split('/'));
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, content, 'utf8');
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe('SQLite-to-Graph integration', () => {
  it('throws DATABASE_NOT_FOUND when repository has not been indexed', async () => {
    const repo = await createTempRepo();
    expect(() => buildRepositoryGraph(repo)).toThrow(PathloomError);
  });

  it('builds graph from SQLite with file/symbol nodes, resolved & unresolved edges, and updates after re-index', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(repo, 'src/a.ts', 'export function alpha() { return 1; }\n');
    await writeRepoFile(repo, 'src/b.ts', 'export function beta() { return 2; }\n');
    await writeRepoFile(repo, 'src/barrel.ts', "export { alpha } from './a.js';\n");
    await writeRepoFile(
      repo,
      'src/index.ts',
      [
        "import { alpha } from './a.js';",
        "import { missing } from './missing.js';",
        "import fs from 'node:fs';",
        'export const out = alpha();',
      ].join('\n'),
    );

    await indexRepository(repo);

    const graph1 = buildRepositoryGraph(repo);
    const graph1Rebuild = buildRepositoryGraph(repo);

    expect(graph1.getNodes().map((n) => n.id)).toEqual(graph1Rebuild.getNodes().map((n) => n.id));
    expect(graph1.getEdges().map((e) => e.id)).toEqual(graph1Rebuild.getEdges().map((e) => e.id));

    const stats1 = getGraphStats(graph1);
    expect(stats1.fileNodes).toBe(4);
    expect(stats1.symbolNodes).toBeGreaterThanOrEqual(3);
    expect(stats1.edgeCountsByType.IMPORTS).toBe(1); // index.ts -> a.ts
    expect(stats1.edgeCountsByType.RE_EXPORTS).toBe(1); // barrel.ts -> a.ts
    expect(stats1.edgeCountsByType.CONTAINS).toBe(stats1.symbolNodes);
    expect(stats1.unresolvedRelationshipsCount).toBeGreaterThanOrEqual(2); // missing.js, node:fs, syntactic calls

    const indexNodeId = createFileNodeId('src/index.ts');
    const aNodeId = createFileNodeId('src/a.ts');
    const bNodeId = createFileNodeId('src/b.ts');

    expect(
      getDirectDependencies(graph1, indexNodeId, { edgeTypes: ['IMPORTS'] }).map((n) => n.id),
    ).toEqual([aNodeId]);
    expect(
      getDirectDependents(graph1, aNodeId, { edgeTypes: ['IMPORTS', 'RE_EXPORTS'] }).map(
        (n) => n.id,
      ),
    ).toEqual([createFileNodeId('src/barrel.ts'), indexNodeId]);

    // Modify src/index.ts: replace ./a.js import with ./b.js import
    await writeRepoFile(
      repo,
      'src/index.ts',
      "import { beta } from './b.js';\nexport const out = beta();\n",
    );
    await indexRepository(repo);

    const graph2 = buildRepositoryGraph(repo);
    expect(
      getDirectDependencies(graph2, indexNodeId, { edgeTypes: ['IMPORTS'] }).map((n) => n.id),
    ).toEqual([bNodeId]);
    expect(
      getDirectDependents(graph2, aNodeId, { edgeTypes: ['IMPORTS'] }).map((n) => n.id),
    ).toEqual([]);
  });

  it('builds an empty graph for an indexed empty repository', async () => {
    const repo = await createTempRepo();
    await indexRepository(repo);

    const graph = buildRepositoryGraph(repo);
    const stats = getGraphStats(graph);

    expect(stats.totalNodes).toBe(0);
    expect(stats.totalEdges).toBe(0);
  });

  it('resolves CALLS, EXTENDS, and IMPLEMENTS edges to exact symbol nodes while keeping external calls unresolved, and cleans up stale edges on re-index', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(
      repo,
      'src/contracts.ts',
      'export interface Printable { print(): string; }\nexport class BaseItem { id = 1; }\n',
    );
    await writeRepoFile(
      repo,
      'src/helper.ts',
      'export function formatValue(n: number): string { return String(n); }\n',
    );
    await writeRepoFile(
      repo,
      'src/service.ts',
      [
        "import { BaseItem, type Printable } from './contracts.js';",
        "import { formatValue } from './helper.js';",
        '',
        'export class Report extends BaseItem implements Printable {',
        '  print(): string {',
        '    const rounded = Math.round(3.6);',
        '    return formatValue(rounded);',
        '  }',
        '}',
        '',
        'export function runReport(): string {',
        '  const report = new Report();',
        '  return report.print();',
        '}',
      ].join('\n'),
    );

    await indexRepository(repo);
    const graph1 = buildRepositoryGraph(repo);
    const stats1 = getGraphStats(graph1);

    expect(stats1.edgeCountsByType.EXTENDS).toBe(1);
    expect(stats1.edgeCountsByType.IMPLEMENTS).toBe(1);
    expect(stats1.edgeCountsByType.CALLS).toBe(2); // formatValue(...) and new Report()

    const symbols = graph1.getSymbolNodes();
    const reportSym = symbols.find((s) => s.name === 'Report' && s.kind === 'class');
    const baseItemSym = symbols.find((s) => s.name === 'BaseItem' && s.kind === 'class');
    const printableSym = symbols.find((s) => s.name === 'Printable' && s.kind === 'interface');
    const printMethodSym = symbols.find((s) => s.name === 'print' && s.kind === 'method');
    const formatValueSym = symbols.find((s) => s.name === 'formatValue' && s.kind === 'function');
    const runReportSym = symbols.find((s) => s.name === 'runReport' && s.kind === 'function');

    expect(
      reportSym && baseItemSym && printableSym && printMethodSym && formatValueSym && runReportSym,
    ).toBeTruthy();

    const edges1 = graph1.getEdges();
    expect(edges1).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'EXTENDS',
          source: reportSym?.id,
          target: baseItemSym?.id,
        }),
        expect.objectContaining({
          type: 'IMPLEMENTS',
          source: reportSym?.id,
          target: printableSym?.id,
        }),
        expect.objectContaining({
          type: 'CALLS',
          source: printMethodSym?.id,
          target: formatValueSym?.id,
        }),
        expect.objectContaining({
          type: 'CALLS',
          source: runReportSym?.id,
          target: reportSym?.id,
        }),
      ]),
    );

    // Math.round(...) and report.print() are external/untyped receiver calls -> must stay unresolved
    const unresolvedCalls = graph1.getUnresolvedRelationships().filter((r) => r.type === 'CALLS');
    expect(unresolvedCalls.some((r) => r.targetSpecifier === 'Math.round')).toBe(true);

    // Verify shortest path, topological sort (DAG), and transitive dependents
    const serviceFileId = createFileNodeId('src/service.ts');
    const helperFileId = createFileNodeId('src/helper.ts');
    const contractsFileId = createFileNodeId('src/contracts.ts');

    const shortest = findShortestPath(graph1, serviceFileId, helperFileId, {
      edgeTypes: ['IMPORTS'],
    });
    expect(shortest.found).toBe(true);
    expect(shortest.length).toBe(1);

    const fileTopo = topologicalSort(graph1, {
      edgeTypes: ['IMPORTS'],
      nodeFilter: (n) => n.type === 'file',
    });
    expect(fileTopo.hasCycle).toBe(false);
    expect(fileTopo.ordered.indexOf(serviceFileId)).toBeLessThan(
      fileTopo.ordered.indexOf(helperFileId),
    );
    expect(fileTopo.ordered.indexOf(serviceFileId)).toBeLessThan(
      fileTopo.ordered.indexOf(contractsFileId),
    );

    expect(
      getTransitiveDependents(graph1, helperFileId, { edgeTypes: ['IMPORTS'] }).map((n) => n.id),
    ).toEqual([serviceFileId]);

    // Remove formatValue from helper.ts -> re-index -> stale CALLS edge must disappear
    await writeRepoFile(repo, 'src/helper.ts', 'export const unused = 1;\n');
    await indexRepository(repo);
    const graph2 = buildRepositoryGraph(repo);

    expect(
      graph2.getEdges().filter((e) => e.type === 'CALLS' && e.target === formatValueSym?.id),
    ).toEqual([]);
    expect(findCycles(graph2).hasCycles).toBe(false);
  });
});
