import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { insertKnowledgeChunks } from "./knowledge-store.js";
import { rankKnowledgeChunks, retrieveRelevantChunks } from "./rag.js";

describe("rankKnowledgeChunks", () => {
  it("sorts chunks by descending similarity", () => {
    const ranked = rankKnowledgeChunks([1, 0], [
      { id: "a", embedding: [1, 0] },
      { id: "b", embedding: [0, 1] },
    ] as never[]);

    expect(ranked[0]?.id).toBe("a");
  });
});

describe("retrieveRelevantChunks", () => {
  it("returns mixed top-k chunks for one task", async () => {
    const db = new Database(":memory:");

    insertKnowledgeChunks(db, [
      {
        id: "file-1",
        taskId: "task-1",
        fileId: "f-1",
        sourceType: "file",
        sourceTitle: "notes.md",
        sourceUrl: "",
        chunkIndex: 0,
        content: "alpha fact",
        contentHash: "hash-a",
        embedding: [1, 0],
        metadataJson: "{}",
        createdAt: "2026-05-29T00:00:00.000Z",
      },
      {
        id: "web-1",
        taskId: "task-1",
        fileId: null,
        sourceType: "web",
        sourceTitle: "example article",
        sourceUrl: "https://example.com",
        chunkIndex: 1,
        content: "beta fact",
        contentHash: "hash-b",
        embedding: [0.9, 0.1],
        metadataJson: "{}",
        createdAt: "2026-05-29T00:00:00.000Z",
      },
      {
        id: "web-2",
        taskId: "task-2",
        fileId: null,
        sourceType: "web",
        sourceTitle: "other article",
        sourceUrl: "https://other.example.com",
        chunkIndex: 0,
        content: "gamma fact",
        contentHash: "hash-c",
        embedding: [0, 1],
        metadataJson: "{}",
        createdAt: "2026-05-29T00:00:00.000Z",
      },
    ]);

    const results = await retrieveRelevantChunks({
      db,
      taskId: "task-1",
      query: "alpha",
      topK: 2,
      embed: async () => [1, 0],
    });

    expect(results).toHaveLength(2);
    expect(results[0]?.sourceType).toMatch(/file|web/);
    expect(results[0]?.content).toEqual(expect.any(String));
    expect(results.every((result) => result.sourceTitle !== "other article")).toBe(true);
    expect(results[0]!.score).toBeGreaterThanOrEqual(results[1]!.score);
  });
});
