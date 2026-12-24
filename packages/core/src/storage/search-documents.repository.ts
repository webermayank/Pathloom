import type { DatabaseSync } from 'node:sqlite';
import type { SearchDocumentInsertInput } from './storage.types.js';

export class SearchDocumentsRepository {
  constructor(private readonly db: DatabaseSync) {}

  replaceForFile(fileId: number, documents: readonly SearchDocumentInsertInput[]): void {
    this.db.prepare('DELETE FROM search_documents WHERE file_id = ?').run(fileId);
    if (documents.length === 0) {
      return;
    }

    const insert = this.db.prepare(
      `INSERT INTO search_documents (
        stable_doc_id, repository_id, file_id, symbol_id, doc_kind,
        file_path, file_name, symbol_name, symbol_type, parent_symbol_name,
        content, start_line, end_line
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const doc of documents) {
      insert.run(
        doc.stableDocId,
        doc.repositoryId,
        fileId,
        doc.symbolId,
        doc.docKind,
        doc.filePath,
        doc.fileName,
        doc.symbolName,
        doc.symbolType,
        doc.parentSymbolName,
        doc.content,
        doc.startLine,
        doc.endLine,
      );
    }
  }

  countByRepositoryId(repositoryId: number): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS count FROM search_documents WHERE repository_id = ?')
      .get(repositoryId) as { count: number } | undefined;

    return row?.count ?? 0;
  }

  hasDocumentsForFile(fileId: number): boolean {
    const row = this.db
      .prepare('SELECT 1 AS found FROM search_documents WHERE file_id = ? LIMIT 1')
      .get(fileId) as { found: number } | undefined;

    return row !== undefined;
  }
}
