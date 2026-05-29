import Database from "better-sqlite3";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.DB_PATH || path.join(__dirname, "..", "..", "..", "..", "data", "agent.db");

let db: Database.Database;

export function getDb(): Database.Database {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma("journal_mode = WAL");
    initSchema();
  }
  return db;
}

function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id            TEXT PRIMARY KEY,
      title         TEXT NOT NULL,
      question      TEXT NOT NULL,
      status        TEXT NOT NULL DEFAULT 'pending',
      report        TEXT,
      sources       TEXT,
      token_usage   INTEGER DEFAULT 0,
      tool_calls    INTEGER DEFAULT 0,
      created_at    TEXT NOT NULL,
      updated_at    TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS steps (
      id            TEXT PRIMARY KEY,
      task_id       TEXT NOT NULL REFERENCES tasks(id),
      step_index    INTEGER NOT NULL,
      type          TEXT NOT NULL,
      input         TEXT,
      output        TEXT,
      tool_name     TEXT,
      tool_args     TEXT,
      tool_result   TEXT,
      tokens        INTEGER DEFAULT 0,
      duration_ms   INTEGER,
      created_at    TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id            TEXT PRIMARY KEY,
      task_id       TEXT NOT NULL REFERENCES tasks(id),
      role          TEXT NOT NULL,
      content       TEXT NOT NULL,
      created_at    TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS files (
      id            TEXT PRIMARY KEY,
      task_id       TEXT REFERENCES tasks(id),
      filename      TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type     TEXT NOT NULL,
      size          INTEGER NOT NULL,
      path          TEXT NOT NULL,
      content_text  TEXT,
      created_at    TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS task_files (
      task_id       TEXT NOT NULL REFERENCES tasks(id),
      file_id       TEXT NOT NULL REFERENCES files(id),
      created_at    TEXT NOT NULL,
      PRIMARY KEY (task_id, file_id)
    );

    CREATE TABLE IF NOT EXISTS knowledge_chunks (
      id            TEXT PRIMARY KEY,
      task_id       TEXT REFERENCES tasks(id),
      file_id       TEXT REFERENCES files(id),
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
    CREATE UNIQUE INDEX IF NOT EXISTS idx_knowledge_chunks_hash_per_task_chunk
      ON knowledge_chunks(task_id, content_hash, chunk_index);

    CREATE TABLE IF NOT EXISTS app_settings (
      key           TEXT PRIMARY KEY,
      value         TEXT NOT NULL,
      updated_at    TEXT NOT NULL
    );
  `);
}

export function closeDb(): void {
  if (db) {
    db.close();
  }
}
