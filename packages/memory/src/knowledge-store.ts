import type Database from "better-sqlite3";

export type KnowledgeChunkRecord = {
  id: string;
  taskId: string | null;
  fileId: string | null;
  sourceType: "file" | "web";
  sourceTitle: string;
  sourceUrl: string | null;
  chunkIndex: number;
  content: string;
  contentHash: string;
  embedding: number[];
  metadataJson: string;
  createdAt: string;
};

type KnowledgeChunkRow = {
  id: string;
  task_id: string | null;
  file_id: string | null;
  source_type: "file" | "web";
  source_title: string;
  source_url: string | null;
  chunk_index: number;
  content: string;
  content_hash: string;
  embedding: string;
  metadata_json: string;
  created_at: string;
};

const KNOWLEDGE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS knowledge_chunks (
    id            TEXT PRIMARY KEY,
    task_id       TEXT,
    file_id       TEXT,
    source_type   TEXT NOT NULL,
    source_title  TEXT NOT NULL,
    source_url    TEXT,
    chunk_index   INTEGER NOT NULL,
    content       TEXT NOT NULL,
    content_hash  TEXT NOT NULL,
    embedding     TEXT NOT NULL,
    metadata_json TEXT NOT NULL,
    created_at    TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_task_id ON knowledge_chunks(task_id);
  CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_file_id ON knowledge_chunks(file_id);
  CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_source_type ON knowledge_chunks(source_type);
`;

function ensureKnowledgeStoreSchema(db: Database.Database): void {
  db.exec(KNOWLEDGE_SCHEMA);
}

export function insertKnowledgeChunks(db: Database.Database, chunks: KnowledgeChunkRecord[]): void {
  ensureKnowledgeStoreSchema(db);

  if (chunks.length === 0) {
    return;
  }

  const selectExisting = db.prepare(
    `SELECT id FROM knowledge_chunks WHERE
      task_id IS ? AND file_id IS ? AND content_hash = ? AND chunk_index = ?`,
  );
  const insertChunk = db.prepare(`
    INSERT INTO knowledge_chunks (
      id,
      task_id,
      file_id,
      source_type,
      source_title,
      source_url,
      chunk_index,
      content,
      content_hash,
      embedding,
      metadata_json,
      created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertMany = db.transaction((records: KnowledgeChunkRecord[]) => {
    for (const chunk of records) {
      const existing = selectExisting.get(chunk.taskId, chunk.fileId, chunk.contentHash, chunk.chunkIndex) as { id: string } | undefined;

      if (existing) {
        continue;
      }

      insertChunk.run(
        chunk.id,
        chunk.taskId,
        chunk.fileId,
        chunk.sourceType,
        chunk.sourceTitle,
        chunk.sourceUrl,
        chunk.chunkIndex,
        chunk.content,
        chunk.contentHash,
        JSON.stringify(chunk.embedding),
        chunk.metadataJson,
        chunk.createdAt,
      );
    }
  });

  insertMany(chunks);
}

export function listKnowledgeChunksByTask(db: Database.Database, taskId: string): KnowledgeChunkRecord[] {
  ensureKnowledgeStoreSchema(db);

  const rows = db
    .prepare(
      `SELECT
        id,
        task_id,
        file_id,
        source_type,
        source_title,
        source_url,
        chunk_index,
        content,
        content_hash,
        embedding,
        metadata_json,
        created_at
      FROM knowledge_chunks
      WHERE task_id = ?
      ORDER BY chunk_index ASC`,
    )
    .all(taskId) as KnowledgeChunkRow[];

  return rows.map(mapKnowledgeChunkRow);
}

export function deleteKnowledgeChunksByTask(db: Database.Database, taskId: string): void {
  ensureKnowledgeStoreSchema(db);
  db.prepare("DELETE FROM knowledge_chunks WHERE task_id = ?").run(taskId);
}

function mapKnowledgeChunkRow(row: KnowledgeChunkRow): KnowledgeChunkRecord {
  return {
    id: row.id,
    taskId: row.task_id,
    fileId: row.file_id,
    sourceType: row.source_type,
    sourceTitle: row.source_title,
    sourceUrl: row.source_url,
    chunkIndex: row.chunk_index,
    content: row.content,
    contentHash: row.content_hash,
    embedding: JSON.parse(row.embedding) as number[],
    metadataJson: row.metadata_json,
    createdAt: row.created_at,
  };
}
