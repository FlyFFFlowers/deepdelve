import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { deleteKnowledgeChunksByTask, insertKnowledgeChunks, listKnowledgeChunksByTask } from "./knowledge-store.js";

describe("knowledge store", () => {
  it("stores and lists task chunks", () => {
    const db = new Database(":memory:");

    insertKnowledgeChunks(db, [
      {
        id: "chunk-1",
        taskId: "task-1",
        fileId: null,
        sourceType: "web",
        sourceTitle: "Example",
        sourceUrl: "https://example.com",
        chunkIndex: 0,
        content: "retrieved content",
        contentHash: "hash-1",
        embedding: [1, 0],
        metadataJson: JSON.stringify({ kind: "test" }),
        createdAt: "2026-05-29T00:00:00.000Z",
      },
    ]);

    expect(listKnowledgeChunksByTask(db, "task-1")).toEqual([
      expect.objectContaining({ id: "chunk-1", taskId: "task-1", content: "retrieved content" }),
    ]);
  });

  it("ignores duplicate content for the same task and chunk index", () => {
    const db = new Database(":memory:");

    insertKnowledgeChunks(db, [
      {
        id: "chunk-1",
        taskId: "task-1",
        fileId: null,
        sourceType: "web",
        sourceTitle: "Example",
        sourceUrl: "https://example.com",
        chunkIndex: 0,
        content: "retrieved content",
        contentHash: "hash-1",
        embedding: [1, 0],
        metadataJson: "{}",
        createdAt: "2026-05-29T00:00:00.000Z",
      },
      {
        id: "chunk-2",
        taskId: "task-1",
        fileId: null,
        sourceType: "web",
        sourceTitle: "Example",
        sourceUrl: "https://example.com",
        chunkIndex: 0,
        content: "retrieved content",
        contentHash: "hash-1",
        embedding: [1, 0],
        metadataJson: "{}",
        createdAt: "2026-05-29T00:00:00.000Z",
      },
    ]);

    expect(listKnowledgeChunksByTask(db, "task-1")).toHaveLength(1);
  });

  it("deletes task chunks", () => {
    const db = new Database(":memory:");

    insertKnowledgeChunks(db, [
      {
        id: "chunk-1",
        taskId: "task-1",
        fileId: null,
        sourceType: "web",
        sourceTitle: "Example",
        sourceUrl: "https://example.com",
        chunkIndex: 0,
        content: "retrieved content",
        contentHash: "hash-1",
        embedding: [1, 0],
        metadataJson: "{}",
        createdAt: "2026-05-29T00:00:00.000Z",
      },
    ]);

    deleteKnowledgeChunksByTask(db, "task-1");

    expect(listKnowledgeChunksByTask(db, "task-1")).toEqual([]);
  });
});
