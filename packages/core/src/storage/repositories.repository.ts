import type { DatabaseSync } from 'node:sqlite';
import type { RepositoryRecord } from './storage.types.js';

interface RepositoryRow {
  id: number;
  root_path: string;
  name: string;
  created_at: string;
  updated_at: string;
  last_indexed_at: string | null;
  schema_version: number;
}

export class RepositoriesRepository {
  constructor(private readonly db: DatabaseSync) {}

  findByRootPath(rootPath: string): RepositoryRecord | null {
    const row = this.db.prepare('SELECT * FROM repositories WHERE root_path = ?').get(rootPath) as
      RepositoryRow | undefined;

    return row ? mapRepositoryRow(row) : null;
  }

  upsertRepository(rootPath: string, name: string, schemaVersion: number): RepositoryRecord {
    const now = new Date().toISOString();
    const existing = this.findByRootPath(rootPath);

    if (existing) {
      this.db
        .prepare(
          'UPDATE repositories SET name = ?, updated_at = ?, schema_version = ? WHERE id = ?',
        )
        .run(name, now, schemaVersion, existing.id);
      return {
        ...existing,
        name,
        updatedAt: now,
        schemaVersion,
      };
    }

    const result = this.db
      .prepare(
        'INSERT INTO repositories (root_path, name, created_at, updated_at, last_indexed_at, schema_version) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(rootPath, name, now, now, null, schemaVersion);

    return {
      id: Number(result.lastInsertRowid),
      rootPath,
      name,
      createdAt: now,
      updatedAt: now,
      lastIndexedAt: null,
      schemaVersion,
    };
  }

  updateLastIndexedAt(repositoryId: number, timestamp: string, schemaVersion: number): void {
    this.db
      .prepare(
        'UPDATE repositories SET last_indexed_at = ?, updated_at = ?, schema_version = ? WHERE id = ?',
      )
      .run(timestamp, timestamp, schemaVersion, repositoryId);
  }
}

function mapRepositoryRow(row: RepositoryRow): RepositoryRecord {
  return {
    id: row.id,
    rootPath: row.root_path,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastIndexedAt: row.last_indexed_at,
    schemaVersion: row.schema_version,
  };
}
