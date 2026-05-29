import express from "express";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runAgentMock = vi.fn(async () => ({
  title: "Mock report",
  summary: "Mock summary",
  sections: [],
  sources: [],
  generatedAt: new Date().toISOString(),
  tokenUsage: 0,
}));

const writeFollowUpAnswerMock = vi.fn(async () => "retrieved fact from source");

vi.mock("@deepdelve/agent-core", () => ({
  runAgent: runAgentMock,
  writeFollowUpAnswer: writeFollowUpAnswerMock,
}));

function createTestApp(taskRouter: express.Router) {
  const app = express();
  app.use(express.json());
  app.use("/api/tasks", taskRouter);
  return app;
}

describe("task route", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(tmpdir(), "deepdelve-task-"));
    process.env.DB_PATH = path.join(tempDir, "agent.db");
    vi.resetModules();
    runAgentMock.mockClear();
    writeFollowUpAnswerMock.mockClear();
  });

  afterEach(async () => {
    const dbModule = await import("../db/database.js");
    dbModule.closeDb();
    await rm(tempDir, { recursive: true, force: true });
  });

  it("persists task file mappings when creating a task", async () => {
    const { getDb } = await import("../db/database.js");
    const taskRouter = (await import("./task.js")).default;
    const db = getDb();

    db.prepare(
      `INSERT INTO files (id, filename, original_name, mime_type, size, path, content_text, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run("file-1", "notes.md", "notes.md", "text/markdown", 10, "C:/tmp/notes.md", "file content", new Date().toISOString());

    const app = createTestApp(taskRouter);
    const response = await request(app).post("/api/tasks").send({
      question: "What does the file say?",
      files: ["file-1"],
    });

    expect(response.status).toBe(201);

    const taskFilesRows = db.prepare("SELECT * FROM task_files WHERE task_id = ?").all(response.body.id) as { file_id: string }[];

    expect(taskFilesRows).toHaveLength(1);
    expect(taskFilesRows.map((row) => row.file_id)).toContain("file-1");
  });

  it("uses retrieved task context for chat replies", async () => {
    const { getDb } = await import("../db/database.js");
    const taskRouter = (await import("./task.js")).default;
    const db = getDb();

    db.prepare(
      `INSERT INTO tasks (id, title, question, status, report, sources, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      "task-1",
      "Task title",
      "Original question",
      "done",
      "# Report",
      JSON.stringify([{ title: "notes.md", url: "", snippet: "retrieved fact", sourceType: "file" }]),
      new Date().toISOString(),
      new Date().toISOString(),
    );

    db.prepare(
      `INSERT INTO knowledge_chunks (id, task_id, file_id, source_type, source_title, source_url, chunk_index, content, content_hash, embedding, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      "chunk-1",
      "task-1",
      null,
      "web",
      "Example article",
      "https://example.com",
      0,
      "retrieved fact",
      "hash-1",
      JSON.stringify([1, 0]),
      "{}",
      new Date().toISOString(),
    );

    const app = createTestApp(taskRouter);
    const response = await request(app).post("/api/tasks/task-1/chat").send({ message: "follow-up question" });

    expect(response.status).toBe(201);
    expect(response.body.content).not.toContain("Full conversation refinement will be available soon");
    expect(response.body.content).toContain("retrieved fact");
  });

  it("returns source metadata including sourceType on task detail", async () => {
    const { getDb } = await import("../db/database.js");
    const taskRouter = (await import("./task.js")).default;
    const db = getDb();

    db.prepare(
      `INSERT INTO tasks (id, title, question, status, report, sources, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      "task-1",
      "Task title",
      "Original question",
      "done",
      "# Report",
      JSON.stringify([{ title: "Example article", url: "https://example.com", snippet: "retrieved fact", sourceType: "web" }]),
      new Date().toISOString(),
      new Date().toISOString(),
    );

    const app = createTestApp(taskRouter);
    const response = await request(app).get("/api/tasks/task-1");

    expect(response.status).toBe(200);
    expect(response.body.sources[0]).toEqual(
      expect.objectContaining({
        title: expect.any(String),
        url: expect.any(String),
        sourceType: expect.any(String),
      }),
    );
  });
});
