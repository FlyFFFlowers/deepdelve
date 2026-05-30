import Database from "better-sqlite3";
import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { indexTaskFileSource, indexTaskWebSource, retrieveTaskContext } from "./index.js";
import { getOllamaEmbedding } from "./llamaindex-store.js";

describe("api rag adapter", () => {
  let tempDir: string | undefined;
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(async () => {
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
      tempDir = undefined;
    }
    delete process.env.LLAMAINDEX_STORE_DIR;
    delete process.env.OLLAMA_BASE_URL;
    delete process.env.OLLAMA_EMBED_MODEL;
  });

  it("reads embeddings from Ollama /api/embeddings", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ embedding: [0.1, 0.2, 0.3] }),
    });

    const result = await getOllamaEmbedding("虽然但是");

    expect(result).toEqual([0.1, 0.2, 0.3]);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/embeddings"),
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("falls back from /api/embeddings to /api/embed response format", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ embeddings: [[0.4, 0.5, 0.6]] }),
      });

    const result = await getOllamaEmbedding("虽然但是");

    expect(result).toEqual([0.4, 0.5, 0.6]);
  });

  it("persists a llamaindex task index for web content", async () => {
    tempDir = await mkdtemp(path.join(tmpdir(), "deepdelve-rag-"));
    process.env.LLAMAINDEX_STORE_DIR = path.join(tempDir, "llamaindex");
    const db = new Database(":memory:");
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ embedding: [0.1, 0.2, 0.3] }),
    });

    await indexTaskWebSource(db, "task-1", {
      title: "Example article",
      url: "https://example.com",
      content: "retrieved web fact",
    });

    await expect(
      access(path.join(process.env.LLAMAINDEX_STORE_DIR, "tasks", "task-1", "vector_store.json")),
    ).resolves.toBeUndefined();
  });

  it("retrieves mixed file and web chunks from llamaindex stores", async () => {
    tempDir = await mkdtemp(path.join(tmpdir(), "deepdelve-rag-"));
    process.env.LLAMAINDEX_STORE_DIR = path.join(tempDir, "llamaindex");
    const db = new Database(":memory:");
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ embedding: [0.1, 0.2, 0.3] }),
    });

    db.exec(`
      CREATE TABLE IF NOT EXISTS task_files (task_id TEXT NOT NULL, file_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (task_id, file_id));
    `);

    await indexTaskWebSource(db, "task-1", {
      title: "虽然但是的用法",
      url: "https://example.com/grammar",
      content: "虽然但是 常用于表达让步转折。",
    });

    await indexTaskFileSource(db, "file-1", {
      title: "notes.md",
      url: "",
      content: "File note: 虽然但是 也常用于口语表达。",
    });

    db.prepare("INSERT INTO task_files (task_id, file_id, created_at) VALUES (?, ?, ?)").run(
      "task-1",
      "file-1",
      "2026-05-29T00:00:00.000Z",
    );

    const results = await retrieveTaskContext(db, "task-1", "虽然但是 用法", 4);

    expect(results.length).toBeGreaterThan(0);
    expect(results.some((result) => result.sourceType === "web")).toBe(true);
    expect(results.some((result) => result.sourceType === "file")).toBe(true);
    expect(results.some((result) => result.content.includes("让步转折"))).toBe(true);
  });
});
