import { Router, type Request, type Response } from "express";
import { v4 as uuid } from "uuid";
import { getDb } from "../db/database.js";
import { CreateTaskSchema, ChatMessageSchema } from "../schemas.js";
import { runAgent, writeFollowUpAnswer } from "@deepdelve/agent-core";
import { searchWeb, fetchUrlContent, readFileContent } from "@deepdelve/tools";
import { ConversationMemory } from "@deepdelve/memory";
import { indexTaskWebSource, retrieveTaskContext } from "../rag/index.js";

const router = Router();

// In-memory SSE clients
const sseClients = new Map<string, Response[]>();

function sendSSE(taskId: string, event: string, data: unknown): void {
  const clients = sseClients.get(taskId);
  if (!clients) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) {
    res.write(payload);
  }
}

// POST /api/tasks - Create a new research task
router.post("/", async (req: Request, res: Response) => {
  const parsed = CreateTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request", details: parsed.error.flatten() });
    return;
  }

  const { question, files: fileIds } = parsed.data;
  const taskId = uuid();
  const now = new Date().toISOString();

  const db = getDb();
  db.prepare(
    `INSERT INTO tasks (id, title, question, status, created_at, updated_at)
     VALUES (?, ?, ?, 'pending', ?, ?)`,
  ).run(taskId, question.slice(0, 100), question, now, now);

  // Get file metadata if fileIds provided
  let fileMetas: { id: string; filename: string; original_name: string; path: string; content_text: string | null }[] = [];
  if (fileIds && fileIds.length > 0) {
    fileMetas = db
      .prepare(
        `SELECT id, filename, original_name, path, content_text FROM files WHERE id IN (${fileIds.map(() => "?").join(",")})`,
      )
      .all(...fileIds) as typeof fileMetas;

    const insertTaskFile = db.prepare(
      `INSERT INTO task_files (task_id, file_id, created_at)
       VALUES (?, ?, ?)`,
    );

    for (const fileId of fileIds) {
      insertTaskFile.run(taskId, fileId, now);
    }
  }

  res.status(201).json({
    id: taskId,
    status: "pending",
    title: question.slice(0, 100),
    createdAt: now,
  });

  // Run agent in background
  runAgent(
    question,
    {
      webSearch: async (query) => searchWeb(query),
      fetchUrl: async (url) => fetchUrlContent(url),
      readFile: async (p) => readFileContent(p),
      indexSource: async (input) => {
        if (input.taskId && input.sourceType === "web") {
          await indexTaskWebSource(db, input.taskId, {
            title: input.title,
            url: input.sourceUrl || "",
            content: input.content,
          });
        }
      },
      retrieveContext: async (input) => {
        if (!input.taskId) {
          return [];
        }

        return retrieveTaskContext(db, input.taskId, input.query, input.topK);
      },
    },
    fileMetas
      .filter((f) => f.content_text)
      .map((f) => ({
        name: f.original_name,
        path: f.path,
        content: f.content_text || "",
      })),
    (status, message) => {
      db.prepare("UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?").run(
        status,
        new Date().toISOString(),
        taskId,
      );
      sendSSE(taskId, "status", { status, message });
    },
    (step) => {
      sendSSE(taskId, "step", step);
    },
    taskId,
  )
    .then((report) => {
      const db2 = getDb();
      db2
        .prepare("UPDATE tasks SET report = ?, sources = ?, status = 'done', updated_at = ? WHERE id = ?")
        .run(
          report.summary ? `# ${report.title}\n\n${report.summary}\n\n${report.sections.map((s) => `## ${s.heading}\n${s.content}`).join("\n\n")}` : "",
          JSON.stringify(report.sources),
          new Date().toISOString(),
          taskId,
        );
      sendSSE(taskId, "done", { taskId, report });
    })
    .catch((error) => {
      const db2 = getDb();
      db2
        .prepare("UPDATE tasks SET status = 'failed', updated_at = ? WHERE id = ?")
        .run(new Date().toISOString(), taskId);
      sendSSE(taskId, "error", { taskId, error: String(error) });
    });
});

// GET /api/tasks/:id - Get task details
router.get("/:id", (req: Request, res: Response) => {
  const db = getDb();
  const task = db.prepare("SELECT * FROM tasks WHERE id = ?").get(req.params.id) as Record<string, unknown> | undefined;

  if (!task) {
    res.status(404).json({ error: "Task not found" });
    return;
  }

  const messages = db.prepare("SELECT * FROM messages WHERE task_id = ? ORDER BY created_at ASC").all(req.params.id);

  res.json({
    ...task,
    sources: task.sources ? JSON.parse(task.sources as string) : [],
    messages,
  });
});

// GET /api/tasks - List all tasks
router.get("/", (_req: Request, res: Response) => {
  const db = getDb();
  const tasks = db.prepare("SELECT * FROM tasks ORDER BY created_at DESC LIMIT 50").all();
  res.json(tasks);
});

// GET /api/tasks/:id/stream - SSE stream for task progress
router.get("/:id/stream", (req: Request, res: Response) => {
  const taskId = req.params.id;

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  if (!sseClients.has(taskId)) {
    sseClients.set(taskId, []);
  }
  sseClients.get(taskId)!.push(res);

  req.on("close", () => {
    const clients = sseClients.get(taskId);
    if (clients) {
      const idx = clients.indexOf(res);
      if (idx !== -1) clients.splice(idx, 1);
      if (clients.length === 0) sseClients.delete(taskId);
    }
  });
});

// POST /api/tasks/:id/chat - Send a follow-up message
router.post("/:id/chat", async (req: Request, res: Response) => {
  const parsed = ChatMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request", details: parsed.error.flatten() });
    return;
  }

  const taskId = req.params.id;
  const { message } = parsed.data;
  const db = getDb();

  const task = db.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId) as Record<string, unknown> | undefined;
  if (!task) {
    res.status(404).json({ error: "Task not found" });
    return;
  }

  const msgId = uuid();
  const now = new Date().toISOString();
  db.prepare("INSERT INTO messages (id, task_id, role, content, created_at) VALUES (?, ?, 'user', ?, ?)").run(
    msgId,
    taskId,
    message,
    now,
  );

  const recentMessages = db
    .prepare("SELECT role, content FROM messages WHERE task_id = ? ORDER BY created_at DESC LIMIT 6")
    .all(taskId) as { role: string; content: string }[];

  const retrievedContext = await retrieveTaskContext(db, taskId, message, 6);
  const replyContent = await writeFollowUpAnswer({
    question: message,
    report: String(task.report || ""),
    retrievedContext,
    recentMessages: recentMessages.reverse(),
  });

  const replyId = uuid();
  db.prepare("INSERT INTO messages (id, task_id, role, content, created_at) VALUES (?, ?, 'assistant', ?, ?)").run(
    replyId,
    taskId,
    replyContent,
    now,
  );

  res.status(201).json({
    id: replyId,
    role: "assistant",
    content: replyContent,
    createdAt: now,
  });
});

// DELETE /api/tasks/:id
router.delete("/:id", (req: Request, res: Response) => {
  const db = getDb();
  db.prepare("DELETE FROM messages WHERE task_id = ?").run(req.params.id);
  db.prepare("DELETE FROM steps WHERE task_id = ?").run(req.params.id);
  db.prepare("DELETE FROM tasks WHERE id = ?").run(req.params.id);
  res.json({ success: true });
});

export default router;
