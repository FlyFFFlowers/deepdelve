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

vi.mock("@deepdelve/agent-core", () => ({
  runAgent: runAgentMock,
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
});
