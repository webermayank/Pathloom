import { readFile } from 'node:fs/promises';
import path from 'node:path';
import ignore, { type Ignore } from 'ignore';
import { ALWAYS_IGNORED_DIRECTORIES, DEFAULT_IGNORED_PATTERNS } from './constants.js';
import type { ScanWarning } from './types.js';

interface IgnoreLayer {
  readonly baseDirPosix: string;
  readonly matcher: Ignore;
}

export function toPosixPath(filePath: string): string {
  return filePath.split(path.sep).join('/');
}

export class IgnoreManager {
  private readonly defaultLayer: IgnoreLayer;
  private readonly gitignoreLayers = new Map<string, Ignore>();

  constructor(additionalPatterns: readonly string[] = []) {
    const matcher = ignore();
    matcher.add([...DEFAULT_IGNORED_PATTERNS, ...additionalPatterns]);
    this.defaultLayer = {
      baseDirPosix: '',
      matcher,
    };
  }

  async loadGitignoreForDirectory(
    dirAbsPath: string,
    dirRelPosix: string,
  ): Promise<ScanWarning | null> {
    const gitignorePath = path.join(dirAbsPath, '.gitignore');
    try {
      const content = await readFile(gitignorePath, 'utf8');
      const matcher = ignore().add(content);
      this.gitignoreLayers.set(dirRelPosix, matcher);
      return null;
    } catch (error: unknown) {
      if (isNodeError(error) && error.code === 'ENOENT') {
        return null;
      }
      const relPath = dirRelPosix ? `${dirRelPosix}/.gitignore` : '.gitignore';
      return {
        code: 'GITIGNORE_READ_ERROR',
        path: relPath,
        message: `Failed to read ${relPath}: ${getErrorMessage(error)}`,
      };
    }
  }

  isIgnored(relPosixPath: string, isDirectory: boolean): boolean {
    if (!relPosixPath) {
      return false;
    }

    if (isDirectory) {
      const baseName = relPosixPath.slice(relPosixPath.lastIndexOf('/') + 1);
      if (ALWAYS_IGNORED_DIRECTORIES.has(baseName)) {
        return true;
      }
    }

    const testTarget = isDirectory ? `${relPosixPath}/` : relPosixPath;
    const defaultResult = this.defaultLayer.matcher.test(testTarget);
    let ignored = defaultResult.ignored;

    const ancestorDirs = getAncestorDirs(relPosixPath);
    if (ignored) {
      for (const anc of ancestorDirs) {
        if (anc !== '' && this.isDirectoryUnignoredByGitignore(anc)) {
          ignored = false;
          break;
        }
      }
    }

    for (const dirPosix of ancestorDirs) {
      const layer = this.gitignoreLayers.get(dirPosix);
      if (!layer) {
        continue;
      }

      const pathInLayer = dirPosix === '' ? testTarget : testTarget.slice(dirPosix.length + 1);
      const result = layer.test(pathInLayer);
      if (result.ignored) {
        ignored = true;
      } else if (result.unignored) {
        ignored = false;
      }
    }

    return ignored;
  }

  private isDirectoryUnignoredByGitignore(dirRelPosix: string): boolean {
    const dirTarget = `${dirRelPosix}/`;
    const ancestors = getAncestorDirs(dirRelPosix);
    let unignored = false;

    for (const baseDir of ancestors) {
      const layer = this.gitignoreLayers.get(baseDir);
      if (!layer) {
        continue;
      }
      const pathInLayer = baseDir === '' ? dirTarget : dirTarget.slice(baseDir.length + 1);
      const result = layer.test(pathInLayer);
      if (result.ignored) {
        unignored = false;
      } else if (result.unignored) {
        unignored = true;
      }
    }

    return unignored;
  }
}

function getAncestorDirs(relPosixPath: string): string[] {
  const dirs = [''];
  let index = relPosixPath.indexOf('/');
  while (index !== -1) {
    dirs.push(relPosixPath.slice(0, index));
    index = relPosixPath.indexOf('/', index + 1);
  }
  return dirs;
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
