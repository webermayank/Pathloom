import type { Dirent } from 'node:fs';
import { lstat, readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { PathloomError } from '@pathloom/shared';
import { IgnoreManager, toPosixPath } from './ignore.js';
import type { ScanWarning } from './types.js';

export interface DiscoveredFile {
  readonly absolutePath: string;
  readonly relativePath: string;
  readonly extension: string;
}

export interface FileDiscoveryResult {
  readonly repositoryRoot: string;
  readonly files: readonly DiscoveredFile[];
  readonly warnings: readonly ScanWarning[];
  readonly ignoredCount: number;
}

export interface FileDiscoveryOptions {
  readonly supportedExtensions: ReadonlySet<string>;
  readonly followSymlinks: boolean;
  readonly respectGitignore: boolean;
  readonly additionalIgnorePatterns: readonly string[];
}

export async function discoverRepositoryFiles(
  targetPath: string,
  options: FileDiscoveryOptions,
): Promise<FileDiscoveryResult> {
  const resolvedTarget = path.resolve(targetPath);
  const repositoryRoot = await validateRepositoryRoot(resolvedTarget);

  const ignoreManager = new IgnoreManager(options.additionalIgnorePatterns);
  const files: DiscoveredFile[] = [];
  const warnings: ScanWarning[] = [];
  let ignoredCount = 0;

  const visitedDirs = new Set<string>();
  const queue: Array<{ absPath: string; relPosix: string }> = [
    { absPath: repositoryRoot, relPosix: '' },
  ];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) {
      continue;
    }

    if (options.followSymlinks) {
      try {
        const realDir = await realpath(current.absPath);
        if (visitedDirs.has(realDir)) {
          continue;
        }
        visitedDirs.add(realDir);
      } catch (error: unknown) {
        warnings.push(mapDirErrorToWarning(error, current.relPosix || '.'));
        continue;
      }
    }

    if (options.respectGitignore) {
      const gitignoreWarning = await ignoreManager.loadGitignoreForDirectory(
        current.absPath,
        current.relPosix,
      );
      if (gitignoreWarning) {
        warnings.push(gitignoreWarning);
      }
    }

    let entries: Dirent[];
    try {
      entries = await readdir(current.absPath, { withFileTypes: true });
    } catch (error: unknown) {
      warnings.push(mapDirErrorToWarning(error, current.relPosix || '.'));
      continue;
    }

    for (const entry of entries) {
      const entryAbsPath = path.join(current.absPath, entry.name);
      const entryRelPosix = current.relPosix ? `${current.relPosix}/${entry.name}` : entry.name;

      if (!isWithinRoot(repositoryRoot, entryAbsPath)) {
        warnings.push({
          code: 'PATH_OUTSIDE_ROOT',
          path: entryRelPosix,
          message: `Skipped path outside repository root: ${entryRelPosix}`,
        });
        continue;
      }

      if (entry.isSymbolicLink()) {
        const symlinkOutcome = await handleSymlinkEntry(
          entryAbsPath,
          entryRelPosix,
          repositoryRoot,
          options,
          ignoreManager,
        );

        if (symlinkOutcome.warning) {
          warnings.push(symlinkOutcome.warning);
        }
        if (symlinkOutcome.ignored) {
          ignoredCount += 1;
        }
        if (symlinkOutcome.dirToQueue) {
          queue.push(symlinkOutcome.dirToQueue);
        }
        if (symlinkOutcome.fileToAdd) {
          files.push(symlinkOutcome.fileToAdd);
        }
        continue;
      }

      if (entry.isDirectory()) {
        if (ignoreManager.isIgnored(entryRelPosix, true)) {
          ignoredCount += 1;
          continue;
        }
        queue.push({ absPath: entryAbsPath, relPosix: entryRelPosix });
        continue;
      }

      if (entry.isFile()) {
        if (ignoreManager.isIgnored(entryRelPosix, false)) {
          ignoredCount += 1;
          continue;
        }

        const extension = path.extname(entry.name).toLowerCase();
        if (!options.supportedExtensions.has(extension)) {
          continue;
        }

        files.push({
          absolutePath: entryAbsPath,
          relativePath: toPosixPath(entryRelPosix),
          extension,
        });
      }
    }
  }

  return {
    repositoryRoot,
    files,
    warnings,
    ignoredCount,
  };
}

async function validateRepositoryRoot(resolvedTarget: string): Promise<string> {
  try {
    const targetStat = await stat(resolvedTarget);
    if (!targetStat.isDirectory()) {
      throw new PathloomError(
        `Repository path is not a directory: ${resolvedTarget}`,
        'INVALID_REPOSITORY_PATH',
      );
    }
    return await realpath(resolvedTarget);
  } catch (error: unknown) {
    if (error instanceof PathloomError) {
      throw error;
    }

    const code = getErrnoCode(error);
    if (code === 'ENOENT') {
      throw new PathloomError(
        `Repository path does not exist: ${resolvedTarget}`,
        'REPOSITORY_NOT_FOUND',
        { cause: error },
      );
    }
    if (code === 'EACCES' || code === 'EPERM') {
      throw new PathloomError(
        `Permission denied accessing repository path: ${resolvedTarget}`,
        'REPOSITORY_PERMISSION_DENIED',
        { cause: error },
      );
    }

    throw new PathloomError(
      `Invalid repository path: ${resolvedTarget}`,
      'INVALID_REPOSITORY_PATH',
      { cause: error },
    );
  }
}

interface SymlinkOutcome {
  readonly warning?: ScanWarning;
  readonly ignored?: boolean;
  readonly dirToQueue?: { absPath: string; relPosix: string };
  readonly fileToAdd?: DiscoveredFile;
}

async function handleSymlinkEntry(
  entryAbsPath: string,
  entryRelPosix: string,
  repositoryRoot: string,
  options: FileDiscoveryOptions,
  ignoreManager: IgnoreManager,
): Promise<SymlinkOutcome> {
  try {
    await lstat(entryAbsPath);
    const targetStat = await stat(entryAbsPath);

    if (!options.followSymlinks) {
      return {
        warning: {
          code: 'SYMLINK_SKIPPED',
          path: entryRelPosix,
          message: `Skipped symlink (followSymlinks=false): ${entryRelPosix}`,
        },
      };
    }

    const resolvedTarget = await realpath(entryAbsPath);
    if (!isWithinRoot(repositoryRoot, resolvedTarget)) {
      return {
        warning: {
          code: 'PATH_OUTSIDE_ROOT',
          path: entryRelPosix,
          message: `Skipped symlink pointing outside repository root: ${entryRelPosix}`,
        },
      };
    }

    if (targetStat.isDirectory()) {
      if (ignoreManager.isIgnored(entryRelPosix, true)) {
        return { ignored: true };
      }
      return { dirToQueue: { absPath: entryAbsPath, relPosix: entryRelPosix } };
    }

    if (targetStat.isFile()) {
      if (ignoreManager.isIgnored(entryRelPosix, false)) {
        return { ignored: true };
      }
      const extension = path.extname(entryAbsPath).toLowerCase();
      if (!options.supportedExtensions.has(extension)) {
        return {};
      }
      return {
        fileToAdd: {
          absolutePath: entryAbsPath,
          relativePath: entryRelPosix,
          extension,
        },
      };
    }

    return {};
  } catch (error: unknown) {
    const code = getErrnoCode(error);
    if (code === 'ENOENT') {
      return {
        warning: {
          code: 'BROKEN_SYMLINK',
          path: entryRelPosix,
          message: `Skipped broken symlink: ${entryRelPosix}`,
        },
      };
    }
    return {
      warning: mapDirErrorToWarning(error, entryRelPosix),
    };
  }
}

function isWithinRoot(rootPath: string, candidatePath: string): boolean {
  const relative = path.relative(rootPath, candidatePath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function mapDirErrorToWarning(error: unknown, relPath: string): ScanWarning {
  const code = getErrnoCode(error);
  const detail = error instanceof Error ? error.message : String(error);

  if (code === 'EACCES' || code === 'EPERM') {
    return {
      code: 'PERMISSION_DENIED',
      path: relPath,
      message: `Permission denied accessing directory: ${relPath}`,
    };
  }

  if (code === 'ENOENT') {
    return {
      code: 'FILE_DELETED',
      path: relPath,
      message: `Directory removed during scan: ${relPath}`,
    };
  }

  return {
    code: 'UNREADABLE_FILE',
    path: relPath,
    message: `Failed to read directory ${relPath}: ${detail}`,
  };
}

function getErrnoCode(error: unknown): string | undefined {
  if (error instanceof Error && 'code' in error && typeof error.code === 'string') {
    return error.code;
  }
  return undefined;
}
