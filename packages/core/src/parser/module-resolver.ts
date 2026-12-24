import { existsSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { toPosixPath } from '../scanner/ignore.js';
import type { ModuleResolution } from './types.js';

export interface TsConfigPaths {
  readonly baseDirPosix: string;
  readonly paths: Readonly<Record<string, readonly string[]>>;
}

const SOURCE_EXTENSIONS: readonly string[] = [
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
];

const ESM_EXTENSION_REMAP: Readonly<Record<string, readonly string[]>> = {
  '.js': ['.ts', '.tsx', '.js'],
  '.jsx': ['.tsx', '.jsx'],
  '.mjs': ['.mts', '.mjs'],
  '.cjs': ['.cts', '.cjs'],
};

export function loadTsConfigPaths(repositoryRoot: string): TsConfigPaths | null {
  const tsconfigPath = path.join(repositoryRoot, 'tsconfig.json');
  if (!existsSync(tsconfigPath)) {
    return null;
  }

  const configResult = ts.readConfigFile(tsconfigPath, (filePath) => ts.sys.readFile(filePath));
  if (configResult.error || !configResult.config) {
    return null;
  }

  const parsed = ts.parseJsonConfigFileContent(
    configResult.config,
    ts.sys,
    path.dirname(tsconfigPath),
  );

  const rawPaths = parsed.options.paths;
  const rawBaseUrl = parsed.options.baseUrl;
  if (!rawPaths && !rawBaseUrl) {
    return null;
  }

  const baseDirAbs = rawBaseUrl ? path.resolve(rawBaseUrl) : repositoryRoot;
  const baseRel = toPosixPath(path.relative(repositoryRoot, baseDirAbs));
  const baseDirPosix = baseRel === '.' ? '' : baseRel;

  const paths: Record<string, readonly string[]> = {};
  if (rawPaths) {
    for (const [pattern, targets] of Object.entries(rawPaths)) {
      if (Array.isArray(targets)) {
        paths[pattern] = targets.filter((t): t is string => typeof t === 'string');
      }
    }
  }

  return {
    baseDirPosix,
    paths,
  };
}

export function resolveModuleSpecifier(
  fromFilePath: string,
  specifier: string,
  knownFilePaths: ReadonlySet<string>,
  tsConfigPaths: TsConfigPaths | null,
): ModuleResolution {
  if (isRelativeSpecifier(specifier)) {
    const fromDir = path.posix.dirname(fromFilePath);
    const normalized = path.posix.normalize(
      fromDir === '.' ? specifier : path.posix.join(fromDir, specifier),
    );
    if (normalized === '..' || normalized.startsWith('../')) {
      return { status: 'unresolved', method: 'unresolved', resolvedPath: null };
    }
    return resolveCandidatePath(normalized, knownFilePaths, false);
  }

  if (tsConfigPaths) {
    const aliasMatch = resolveWithTsConfigPaths(specifier, knownFilePaths, tsConfigPaths);
    if (aliasMatch) {
      return aliasMatch;
    }
  }

  return {
    status: 'external',
    method: 'external',
    resolvedPath: null,
  };
}

function resolveWithTsConfigPaths(
  specifier: string,
  knownFilePaths: ReadonlySet<string>,
  tsConfigPaths: TsConfigPaths,
): ModuleResolution | null {
  for (const [pattern, targets] of Object.entries(tsConfigPaths.paths)) {
    const wildcardIndex = pattern.indexOf('*');
    if (wildcardIndex === -1) {
      if (specifier !== pattern) {
        continue;
      }
      for (const target of targets) {
        const candidate = joinBaseDir(tsConfigPaths.baseDirPosix, target);
        const resolved = resolveCandidatePath(candidate, knownFilePaths, true);
        if (resolved.status === 'resolved') {
          return resolved;
        }
      }
    } else {
      const prefix = pattern.slice(0, wildcardIndex);
      const suffix = pattern.slice(wildcardIndex + 1);
      if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) {
        continue;
      }
      const matchedStar = specifier.slice(prefix.length, specifier.length - suffix.length);
      for (const target of targets) {
        const substituted = target.replace('*', matchedStar);
        const candidate = joinBaseDir(tsConfigPaths.baseDirPosix, substituted);
        const resolved = resolveCandidatePath(candidate, knownFilePaths, true);
        if (resolved.status === 'resolved') {
          return resolved;
        }
      }
    }
  }

  return null;
}

function resolveCandidatePath(
  candidatePosix: string,
  knownFilePaths: ReadonlySet<string>,
  isAlias: boolean,
): ModuleResolution {
  if (knownFilePaths.has(candidatePosix)) {
    return {
      status: 'resolved',
      method: isAlias ? 'tsconfig_alias' : 'relative',
      resolvedPath: candidatePosix,
    };
  }

  const ext = path.posix.extname(candidatePosix).toLowerCase();
  const remappedExts = ESM_EXTENSION_REMAP[ext];
  if (remappedExts) {
    const stem = candidatePosix.slice(0, -ext.length);
    for (const replacementExt of remappedExts) {
      const alt = `${stem}${replacementExt}`;
      if (knownFilePaths.has(alt)) {
        return {
          status: 'resolved',
          method: isAlias ? 'tsconfig_alias' : 'extension',
          resolvedPath: alt,
        };
      }
    }
  }

  for (const sourceExt of SOURCE_EXTENSIONS) {
    const withExt = `${candidatePosix}${sourceExt}`;
    if (knownFilePaths.has(withExt)) {
      return {
        status: 'resolved',
        method: isAlias ? 'tsconfig_alias' : 'extension',
        resolvedPath: withExt,
      };
    }
  }

  for (const sourceExt of SOURCE_EXTENSIONS) {
    const indexCandidate = path.posix.join(candidatePosix, `index${sourceExt}`);
    if (knownFilePaths.has(indexCandidate)) {
      return {
        status: 'resolved',
        method: isAlias ? 'tsconfig_alias' : 'index',
        resolvedPath: indexCandidate,
      };
    }
  }

  return {
    status: 'unresolved',
    method: 'unresolved',
    resolvedPath: null,
  };
}

function joinBaseDir(baseDirPosix: string, target: string): string {
  const cleanTarget = target.startsWith('./') ? target.slice(2) : target;
  const joined = baseDirPosix ? path.posix.join(baseDirPosix, cleanTarget) : cleanTarget;
  return path.posix.normalize(joined);
}

function isRelativeSpecifier(specifier: string): boolean {
  return (
    specifier === '.' ||
    specifier === '..' ||
    specifier.startsWith('./') ||
    specifier.startsWith('../')
  );
}
