import { mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PathloomError } from '@pathloom/shared';
import type { DatabasePaths, OpenDatabaseOptions } from './storage.types.js';

export const PATHLOOM_DIR_NAME = '.pathloom';
export const INDEX_DB_FILE_NAME = 'index.sqlite';
export const MIGRATIONS_DIR_NAME = 'migrations';
export const DEFAULT_BUSY_TIMEOUT_MS = 5000;

export function resolveDatabasePaths(repositoryRoot: string): DatabasePaths {
  const pathloomDir = path.join(repositoryRoot, PATHLOOM_DIR_NAME);
  return {
    pathloomDir,
    dbPath: path.join(pathloomDir, INDEX_DB_FILE_NAME),
    migrationsDir: path.join(pathloomDir, MIGRATIONS_DIR_NAME),
  };
}

export function openDatabaseConnection(options: OpenDatabaseOptions): {
  readonly db: DatabaseSync;
  readonly paths: DatabasePaths;
} {
  ensureRepositoryDirExists(options.repositoryRoot);
  const paths = resolveDatabasePaths(options.repositoryRoot);

  try {
    mkdirSync(paths.pathloomDir, { recursive: true });
    mkdirSync(paths.migrationsDir, { recursive: true });
  } catch (error: unknown) {
    throw mapFilesystemError(error, `Failed to create database directory at ${paths.pathloomDir}`);
  }

  const busyTimeoutMs = options.busyTimeoutMs ?? DEFAULT_BUSY_TIMEOUT_MS;
  let db: DatabaseSync;

  try {
    db = new DatabaseSync(paths.dbPath, { timeout: busyTimeoutMs });
  } catch (error: unknown) {
    throw mapSqliteError(error, `Failed to open SQLite database at ${paths.dbPath}`);
  }

  try {
    db.exec(`PRAGMA busy_timeout = ${busyTimeoutMs};`);
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  } catch (error: unknown) {
    db.close();
    throw mapSqliteError(error, `Failed to configure SQLite database at ${paths.dbPath}`);
  }

  return { db, paths };
}

export function mapSqliteError(error: unknown, contextMessage: string): PathloomError {
  if (error instanceof PathloomError) {
    return error;
  }

  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();

  if (lower.includes('database is locked') || lower.includes('sqlite_busy')) {
    return new PathloomError(
      `${contextMessage}: database is locked by another process (${message})`,
      'DATABASE_LOCKED',
      { cause: error },
    );
  }

  if (
    lower.includes('not a database') ||
    lower.includes('malformed') ||
    lower.includes('corrupt')
  ) {
    return new PathloomError(
      `${contextMessage}: database file is corrupt or invalid (${message})`,
      'DATABASE_CORRUPT',
      { cause: error },
    );
  }

  if (
    lower.includes('readonly') ||
    lower.includes('unable to open') ||
    lower.includes('cantopen')
  ) {
    return new PathloomError(
      `${contextMessage}: database file is inaccessible (${message})`,
      'DATABASE_ACCESS_ERROR',
      { cause: error },
    );
  }

  return new PathloomError(`${contextMessage}: ${message}`, 'DATABASE_ERROR', { cause: error });
}

function ensureRepositoryDirExists(repositoryRoot: string): void {
  try {
    const stats = statSync(repositoryRoot);
    if (!stats.isDirectory()) {
      throw new PathloomError(
        `Repository path is not a directory: ${repositoryRoot}`,
        'INVALID_REPOSITORY_PATH',
      );
    }
  } catch (error: unknown) {
    if (error instanceof PathloomError) {
      throw error;
    }
    throw mapFilesystemError(error, `Repository path is not accessible: ${repositoryRoot}`);
  }
}

function mapFilesystemError(error: unknown, contextMessage: string): PathloomError {
  const code =
    error instanceof Error && 'code' in error && typeof error.code === 'string'
      ? error.code
      : undefined;
  const detail = error instanceof Error ? error.message : String(error);

  if (code === 'ENOENT') {
    return new PathloomError(`${contextMessage} (${detail})`, 'REPOSITORY_NOT_FOUND', {
      cause: error,
    });
  }
  if (code === 'EACCES' || code === 'EPERM') {
    return new PathloomError(`${contextMessage} (${detail})`, 'DATABASE_ACCESS_ERROR', {
      cause: error,
    });
  }
  return new PathloomError(`${contextMessage}: ${detail}`, 'DATABASE_ACCESS_ERROR', {
    cause: error,
  });
}
