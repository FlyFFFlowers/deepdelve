import express from "express";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ResearchReport } from "@deepdelve/agent-core";

const runAgentMock = vi.fn(async (): Promise<ResearchReport> => ({
  title: "Mock report",
  summary: "Mock summary",
  sections: [],
  sources: [],
  generatedAt: new Date().toISOString(),
  tokenUsage: 0,
}));

const writeFollowUpAnswerMock = vi.fn(async () => "retrieved fact from source");
const renderReportMarkdownMock = vi.fn((report: ResearchReport) => report.summary || "");

vi.mock("@deepdelve/agent-core", () => ({
  runAgent: runAgentMock,
  writeFollowUpAnswer: writeFollowUpAnswerMock,
  renderReportMarkdown: renderReportMarkdownMock,
}));

function createTestApp(taskRouter: express.Router) {
  const app = express();
  app.use(express.json());
  app.use("/api/tasks", taskRouter);
  return app;
}

describe("task route", () => {
  let tempDir: string;
  const fetchMock = vi.fn();

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(tmpdir(), "deepdelve-task-"));
    process.env.DB_PATH = path.join(tempDir, "agent.db");
    process.env.LLAMAINDEX_STORE_DIR = path.join(tempDir, "llamaindex");
    vi.resetModules();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ embedding: [0.1, 0.2, 0.3] }),
    });
    runAgentMock.mockClear();
    writeFollowUpAnswerMock.mockClear();
    renderReportMarkdownMock.mockClear();
  });

  afterEach(async () => {
    const dbModule = await import("../db/database.js");
    dbModule.closeDb();
    await rm(tempDir, { recursive: true, force: true });
    delete process.env.LLAMAINDEX_STORE_DIR;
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
    const { indexTaskFileSource } = await import("../rag/index.js");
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

    db.prepare("INSERT INTO task_files (task_id, file_id, created_at) VALUES (?, ?, ?)").run(
      "task-1",
      "file-1",
      new Date().toISOString(),
    );

    await indexTaskFileSource(db, "file-1", {
      title: "notes.md",
      url: "",
      content: "retrieved fact",
    });

    const app = createTestApp(taskRouter);
    const response = await request(app).post("/api/tasks/task-1/chat").send({ message: "follow-up question" });

    expect(response.status).toBe(201);
    expect(response.body.content).not.toContain("Full conversation refinement will be available soon");
    expect(response.body.content).toContain("retrieved fact");
  });

  it("returns a user-friendly Chinese error when follow-up retrieval cannot reach Ollama", async () => {
    const { getDb } = await import("../db/database.js");
    const { indexTaskFileSource } = await import("../rag/index.js");
    const taskRouter = (await import("./task.js")).default;
    const db = getDb();

    db.prepare(
      `INSERT INTO tasks (id, title, question, status, report, sources, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      "task-2",
      "Task title",
      "Original question",
      "done",
      "# Report",
      "[]",
      new Date().toISOString(),
      new Date().toISOString(),
    );

    db.prepare("INSERT INTO task_files (task_id, file_id, created_at) VALUES (?, ?, ?)").run(
      "task-2",
      "file-2",
      new Date().toISOString(),
    );

    await indexTaskFileSource(db, "file-2", {
      title: "notes.md",
      url: "",
      content: "retrieved fact",
    });

    fetchMock.mockRejectedValueOnce(new Error("connect ECONNREFUSED 127.0.0.1:11434"));

    const app = createTestApp(taskRouter);
    const response = await request(app).post("/api/tasks/task-2/chat").send({ message: "follow-up question" });

    expect(response.status).toBe(503);
    expect(response.body.error).toContain("追问检索失败。");
    expect(response.body.error).toContain("未连接到 Ollama embedding 服务");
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

  it("returns persisted execution steps on task detail", async () => {
    const { getDb } = await import("../db/database.js");
    const taskRouter = (await import("./task.js")).default;
    const db = getDb();

    db.prepare(
      `INSERT INTO tasks (id, title, question, status, report, sources, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      "task-steps",
      "Task title",
      "Original question",
      "done",
      "# Report",
      "[]",
      new Date().toISOString(),
      new Date().toISOString(),
    );

    db.prepare(
      `INSERT INTO steps (id, task_id, step_index, type, input, output, tool_name, tool_args, tool_result, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      "step-1",
      "task-steps",
      0,
      "write",
      null,
      "Searching web for query: test",
      null,
      null,
      null,
      new Date().toISOString(),
    );

    const app = createTestApp(taskRouter);
    const response = await request(app).get("/api/tasks/task-steps");

    expect(response.status).toBe(200);
    expect(response.body.steps).toEqual([
      expect.objectContaining({
        type: "write",
        content: "Searching web for query: test",
      }),
    ]);
  });

  it("persists report sections even when summary is empty", async () => {
    const { getDb } = await import("../db/database.js");
    const taskRouter = (await import("./task.js")).default;
    const db = getDb();
    const app = createTestApp(taskRouter);

    runAgentMock.mockResolvedValueOnce({
      title: "Mock report",
      summary: "",
      sections: [{ heading: "Findings", content: "Important output" }],
      sources: [],
      generatedAt: new Date().toISOString(),
      tokenUsage: 0,
    } satisfies ResearchReport);
    renderReportMarkdownMock.mockImplementationOnce(() => "# Mock report\n\n## Findings\nImportant output");

    const response = await request(app).post("/api/tasks").send({
      question: "What happened?",
    });

    expect(response.status).toBe(201);

    await new Promise((resolve) => setTimeout(resolve, 0));

    const task = db.prepare("SELECT report, status FROM tasks WHERE id = ?").get(response.body.id) as {
      report: string;
      status: string;
    };

    expect(task.status).toBe("done");
    expect(task.report).toContain("## Findings");
    expect(task.report).toContain("Important output");
  });

  it("persists final markdown when sections are empty but writer produced a report", async () => {
    const { getDb } = await import("../db/database.js");
    const taskRouter = (await import("./task.js")).default;
    const db = getDb();
    const app = createTestApp(taskRouter);

    runAgentMock.mockResolvedValueOnce({
      title: "Mock report",
      summary: "",
      sections: [],
      sources: [],
      markdown: "# Final Report\n\nActually generated content",
      generatedAt: new Date().toISOString(),
      tokenUsage: 0,
    } satisfies ResearchReport);

    const response = await request(app).post("/api/tasks").send({
      question: "What happened?",
    });

    expect(response.status).toBe(201);

    await new Promise((resolve) => setTimeout(resolve, 0));

    const task = db.prepare("SELECT report, status FROM tasks WHERE id = ?").get(response.body.id) as {
      report: string;
      status: string;
    };

    expect(task.status).toBe("done");
    expect(task.report).toBe("# Final Report\n\nActually generated content");
  });
});
