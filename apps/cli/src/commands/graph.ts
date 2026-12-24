import {
  buildRepositoryGraph,
  findCycles,
  findShortestPath,
  getDirectDependencies,
  getDirectDependents,
  getGraphStats,
  getTransitiveDependencies,
  getTransitiveDependents,
  resolveFileNode,
  type EdgeType,
  type GraphNode,
} from '@pathloom/core';
import { PathloomError } from '@pathloom/shared';
import type { Command } from 'commander';
import type { CommandRegistrar } from './index.js';
import { resolveCliTargetPath } from './path-utils.js';

const FILE_DEPENDENCY_EDGES: readonly EdgeType[] = ['IMPORTS', 'RE_EXPORTS'];

interface JsonOption {
  readonly json?: boolean;
}

interface RepoScopedOptions extends JsonOption {
  readonly repo?: string;
}

interface DepsCommandOptions extends RepoScopedOptions {
  readonly transitive?: boolean;
  readonly maxDepth?: string;
}

export const registerGraphCommand: CommandRegistrar = (program: Command): void => {
  const graphCmd = program
    .command('graph')
    .description('Build and analyze the repository dependency graph from persisted SQLite data');

  graphCmd
    .command('build')
    .description('Build and validate the in-memory dependency graph from SQLite')
    .argument('<path>', 'Path to the indexed repository')
    .option('--json', 'Output graph summary as machine-readable JSON', false)
    .action((targetPath: string, options: JsonOption) => {
      const repoRoot = resolveCliTargetPath(targetPath);
      const graph = buildRepositoryGraph(repoRoot);
      const stats = getGraphStats(graph);

      if (options.json) {
        process.stdout.write(`${JSON.stringify({ status: 'built', stats }, null, 2)}\n`);
        return;
      }

      process.stdout.write(formatStatsOutput('Graph built successfully', stats));
    });

  graphCmd
    .command('stats')
    .description('Display dependency graph statistics for an indexed repository')
    .argument('<path>', 'Path to the indexed repository')
    .option('--json', 'Output graph statistics as machine-readable JSON', false)
    .action((targetPath: string, options: JsonOption) => {
      const repoRoot = resolveCliTargetPath(targetPath);
      const graph = buildRepositoryGraph(repoRoot);
      const stats = getGraphStats(graph);

      if (options.json) {
        process.stdout.write(`${JSON.stringify(stats, null, 2)}\n`);
        return;
      }

      process.stdout.write(formatStatsOutput('Dependency graph statistics', stats));
    });

  graphCmd
    .command('deps')
    .description('List outgoing file dependencies for a file')
    .argument('<file>', 'Repository-relative or absolute path to the target file')
    .option('--repo <path>', 'Path to the indexed repository', '.')
    .option('--transitive', 'Include transitive dependencies', false)
    .option('--max-depth <n>', 'Maximum traversal depth for transitive dependencies')
    .option('--json', 'Output dependencies as machine-readable JSON', false)
    .action((fileArg: string, options: DepsCommandOptions) => {
      const repoRoot = resolveCliTargetPath(options.repo ?? '.');
      const graph = buildRepositoryGraph(repoRoot);
      const targetNode = resolveFileNode(graph, fileArg);
      const maxDepth = parseOptionalPositiveInt(options.maxDepth, '--max-depth');

      const nodes = options.transitive
        ? getTransitiveDependencies(graph, targetNode.id, {
            edgeTypes: FILE_DEPENDENCY_EDGES,
            ...(maxDepth !== undefined ? { maxDepth } : {}),
          })
        : getDirectDependencies(graph, targetNode.id, {
            edgeTypes: FILE_DEPENDENCY_EDGES,
          });

      const dependencies = nodes.map(formatNodeSummary);

      if (options.json) {
        process.stdout.write(
          `${JSON.stringify(
            {
              file: targetNode.relativePath,
              transitive: Boolean(options.transitive),
              count: dependencies.length,
              dependencies,
            },
            null,
            2,
          )}\n`,
        );
        return;
      }

      const modeLabel = options.transitive ? 'Transitive dependencies' : 'Direct dependencies';
      const lines = [`${modeLabel} of ${targetNode.relativePath} (${dependencies.length}):`];
      for (const dep of dependencies) {
        lines.push(`  - ${dep.path}`);
      }
      process.stdout.write(`${lines.join('\n')}\n`);
    });

  graphCmd
    .command('dependents')
    .description('List files that depend on the given file')
    .argument('<file>', 'Repository-relative or absolute path to the target file')
    .option('--repo <path>', 'Path to the indexed repository', '.')
    .option('--transitive', 'Include transitive dependents', false)
    .option('--max-depth <n>', 'Maximum traversal depth for transitive dependents')
    .option('--json', 'Output dependents as machine-readable JSON', false)
    .action((fileArg: string, options: DepsCommandOptions) => {
      const repoRoot = resolveCliTargetPath(options.repo ?? '.');
      const graph = buildRepositoryGraph(repoRoot);
      const targetNode = resolveFileNode(graph, fileArg);
      const maxDepth = parseOptionalPositiveInt(options.maxDepth, '--max-depth');

      const nodes = options.transitive
        ? getTransitiveDependents(graph, targetNode.id, {
            edgeTypes: FILE_DEPENDENCY_EDGES,
            ...(maxDepth !== undefined ? { maxDepth } : {}),
          })
        : getDirectDependents(graph, targetNode.id, {
            edgeTypes: FILE_DEPENDENCY_EDGES,
          });

      const dependents = nodes.map(formatNodeSummary);

      if (options.json) {
        process.stdout.write(
          `${JSON.stringify(
            {
              file: targetNode.relativePath,
              transitive: Boolean(options.transitive),
              count: dependents.length,
              dependents,
            },
            null,
            2,
          )}\n`,
        );
        return;
      }

      const modeLabel = options.transitive ? 'Transitive dependents' : 'Direct dependents';
      const lines = [`${modeLabel} of ${targetNode.relativePath} (${dependents.length}):`];
      for (const dep of dependents) {
        lines.push(`  - ${dep.path}`);
      }
      process.stdout.write(`${lines.join('\n')}\n`);
    });

  graphCmd
    .command('cycles')
    .description('Detect directed dependency cycles in an indexed repository')
    .argument('<path>', 'Path to the indexed repository')
    .option('--json', 'Output cycle detection results as machine-readable JSON', false)
    .action((targetPath: string, options: JsonOption) => {
      const repoRoot = resolveCliTargetPath(targetPath);
      const graph = buildRepositoryGraph(repoRoot);
      const result = findCycles(graph);

      if (options.json) {
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        return;
      }

      const lines = [
        `Repository root: ${graph.repositoryRoot}`,
        `Cycles detected: ${result.hasCycles ? 'Yes' : 'No'}`,
        `Cycle count: ${result.cycleCount}`,
      ];
      for (let i = 0; i < result.cycles.length; i += 1) {
        const cycle = result.cycles[i];
        if (!cycle) continue;
        const labels = cycle.nodes.map((id) => formatNodeIdForDisplay(graph.getNode(id), id));
        lines.push(
          `  Cycle ${i + 1} [${cycle.edgeTypes.join(', ')}]: ${labels.join(' -> ')} -> ${labels[0] ?? ''}`,
        );
      }
      process.stdout.write(`${lines.join('\n')}\n`);
    });

  graphCmd
    .command('path')
    .description('Find the shortest directed dependency path between two files')
    .argument('<source>', 'Source file path')
    .argument('<target>', 'Target file path')
    .option('--repo <path>', 'Path to the indexed repository', '.')
    .option('--json', 'Output shortest path as machine-readable JSON', false)
    .action((sourceArg: string, targetArg: string, options: RepoScopedOptions) => {
      const repoRoot = resolveCliTargetPath(options.repo ?? '.');
      const graph = buildRepositoryGraph(repoRoot);
      const sourceNode = resolveFileNode(graph, sourceArg);
      const targetNode = resolveFileNode(graph, targetArg);

      const pathResult = findShortestPath(graph, sourceNode.id, targetNode.id, {
        edgeTypes: FILE_DEPENDENCY_EDGES,
      });

      if (options.json) {
        process.stdout.write(
          `${JSON.stringify(
            {
              source: sourceNode.relativePath,
              target: targetNode.relativePath,
              ...pathResult,
            },
            null,
            2,
          )}\n`,
        );
        return;
      }

      if (!pathResult.found) {
        process.stdout.write(
          `No directed dependency path found from ${sourceNode.relativePath} to ${targetNode.relativePath}.\n`,
        );
        return;
      }

      const labels = pathResult.nodes.map((id) => formatNodeIdForDisplay(graph.getNode(id), id));
      process.stdout.write(
        `Shortest path (length ${pathResult.length}):\n  ${labels.join(' -> ')}\n`,
      );
    });
};

function parseOptionalPositiveInt(raw: string | undefined, flagName: string): number | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new PathloomError(
      `Invalid ${flagName} value "${raw}". Expected a non-negative integer.`,
      'INVALID_CLI_OPTION',
    );
  }
  return value;
}

function formatNodeSummary(node: GraphNode): { id: string; type: string; path: string } {
  if (node.type === 'file') {
    return { id: node.id, type: node.type, path: node.relativePath };
  }
  return { id: node.id, type: node.type, path: `${node.name} (${node.kind})` };
}

function formatNodeIdForDisplay(node: GraphNode | undefined, fallbackId: string): string {
  if (!node) {
    return fallbackId;
  }
  return node.type === 'file' ? node.relativePath : `${node.name} (${node.kind})`;
}

function formatStatsOutput(title: string, stats: ReturnType<typeof getGraphStats>): string {
  const lines = [
    `${title}:`,
    `Repository root: ${stats.repositoryRoot}`,
    `Total nodes: ${stats.totalNodes}`,
    `File nodes: ${stats.fileNodes}`,
    `Symbol nodes: ${stats.symbolNodes}`,
    `Total edges: ${stats.totalEdges}`,
    `  IMPORTS: ${stats.edgeCountsByType.IMPORTS}`,
    `  RE_EXPORTS: ${stats.edgeCountsByType.RE_EXPORTS}`,
    `  CONTAINS: ${stats.edgeCountsByType.CONTAINS}`,
    `  CALLS: ${stats.edgeCountsByType.CALLS}`,
    `  EXTENDS: ${stats.edgeCountsByType.EXTENDS}`,
    `  IMPLEMENTS: ${stats.edgeCountsByType.IMPLEMENTS}`,
    `Resolved relationships: ${stats.resolvedRelationshipsCount}`,
    `Unresolved/syntactic relationships: ${stats.unresolvedRelationshipsCount}`,
    `Connected components: ${stats.connectedComponents}`,
    `Build duration: ${stats.buildDurationMs.toFixed(2)} ms`,
  ];
  return `${lines.join('\n')}\n`;
}
