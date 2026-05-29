import Database from "better-sqlite3";
import { describe, expect, it, vi } from "vitest";
import { insertKnowledgeChunks } from "../../../../packages/memory/src/knowledge-store.js";
import { indexTaskWebSource, retrieveTaskContext } from "./index.js";

describe("api rag adapter", () => {
  it("indexes web content into knowledge chunks", async () => {
    const db = new Database(":memory:");

    db.exec(`
      CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS task_files (task_id TEXT NOT NULL, file_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (task_id, file_id));
    `);

    await indexTaskWebSource(db, "task-1", {
      title: "Example article",
      url: "https://example.com",
      content: "retrieved web fact",
    }, async () => [1, 0]);

    const rows = db.prepare("SELECT * FROM knowledge_chunks WHERE task_id = ? AND source_type = 'web'").all("task-1") as { source_title: string }[];

    expect(rows).toHaveLength(1);
    expect(rows[0]?.source_title).toBe("Example article");
  });

  it("retrieves mixed file and web chunks sorted by score", async () => {
    const db = new Database(":memory:");

    db.exec(`
      CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS task_files (task_id TEXT NOT NULL, file_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (task_id, file_id));
    `);

    insertKnowledgeChunks(db, [
      {
        id: "file-1",
        taskId: null,
        fileId: "f-1",
        sourceType: "file",
        sourceTitle: "notes.md",
        sourceUrl: "",
        chunkIndex: 0,
        content: "file fact",
        contentHash: "hash-file",
        embedding: [1, 0],
        metadataJson: "{}",
        createdAt: "2026-05-29T00:00:00.000Z",
      },
      {
        id: "web-1",
        taskId: "task-1",
        fileId: null,
        sourceType: "web",
        sourceTitle: "Example article",
        sourceUrl: "https://example.com",
        chunkIndex: 0,
        content: "web fact",
        contentHash: "hash-web",
        embedding: [0.9, 0.1],
        metadataJson: "{}",
        createdAt: "2026-05-29T00:00:00.000Z",
      },
      {
        id: "other-task-web",
        taskId: "task-2",
        fileId: null,
        sourceType: "web",
        sourceTitle: "Other article",
        sourceUrl: "https://other.example.com",
        chunkIndex: 0,
        content: "other fact",
        contentHash: "hash-other",
        embedding: [0, 1],
        metadataJson: "{}",
        createdAt: "2026-05-29T00:00:00.000Z",
      },
    ]);

    db.prepare("INSERT INTO task_files (task_id, file_id, created_at) VALUES (?, ?, ?)").run(
      "task-1",
      "f-1",
      "2026-05-29T00:00:00.000Z",
    );

    const results = await retrieveTaskContext(db, "task-1", "what are the facts", 2, async () => [1, 0]);

    expect(results).toHaveLength(2);
    expect(results[0]).toEqual(
      expect.objectContaining({
        sourceType: expect.stringMatching(/file|web/),
        content: expect.any(String),
      }),
    );
    expect(results.every((result) => result.sourceTitle !== "Other article")).toBe(true);
    expect(results[0]!.score).toBeGreaterThanOrEqual(results[1]!.score);
  });
});
