import path from 'node:path';
import { PathloomError } from '@pathloom/shared';
import { createFileNodeId, normalizeGraphPath } from './graph-store.js';
import type { DependencyGraph, FileNode } from './types.js';

export function resolveFileNode(graph: DependencyGraph, fileArgument: string): FileNode {
  if (graph.hasNode(fileArgument)) {
    const direct = graph.getNode(fileArgument);
    if (direct && direct.type === 'file') {
      return direct;
    }
  }

  let relativeCandidate: string;
  if (path.isAbsolute(fileArgument)) {
    const rel = path.relative(graph.repositoryRoot, path.resolve(fileArgument));
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new PathloomError(
        `File path is outside the indexed repository: ${fileArgument}`,
        'FILE_OUTSIDE_REPOSITORY',
      );
    }
    relativeCandidate = normalizeGraphPath(rel);
  } else {
    const normalized = normalizeGraphPath(fileArgument);
    if (normalized === '..' || normalized.startsWith('../')) {
      throw new PathloomError(
        `File path is outside the indexed repository: ${fileArgument}`,
        'FILE_OUTSIDE_REPOSITORY',
      );
    }
    relativeCandidate = normalized;
  }

  const nodeId = createFileNodeId(relativeCandidate);
  const node = graph.getNode(nodeId);
  if (!node || node.type !== 'file') {
    throw new PathloomError(
      `File not found in indexed repository graph: ${relativeCandidate}`,
      'NODE_NOT_FOUND',
    );
  }

  return node;
}
