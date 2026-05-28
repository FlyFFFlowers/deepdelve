# Web + File Unified RAG Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a unified RAG pipeline that indexes uploaded files and fetched web pages into a shared retrieval layer, then uses retrieved chunks for report generation and follow-up chat.

**Architecture:** Keep the current monorepo structure and SQLite persistence, but add a new chunk-level indexing and retrieval layer in `@deepdelve/memory`. File uploads and fetched web pages will both be normalized into chunk records with embeddings. The agent loop and follow-up chat route will retrieve top-k chunks from this shared index before generating answers.

**Tech Stack:** TypeScript, Express, Next.js, SQLite (`better-sqlite3`), OpenAI-compatible embeddings API, existing `@deepdelve/agent-core`, `@deepdelve/memory`, `@deepdelve/tools`, Vitest.

---

## Scope

This plan covers the smallest production-credible implementation of unified RAG for the current codebase.

In scope:
- Index uploaded local files into chunk records with embeddings.
- Index fetched web page content into chunk records with embeddings.
- Retrieve relevant chunks for initial task report generation.
- Retrieve relevant chunks for follow-up chat answers.
- Store enough metadata to cite files and web pages in the final output.
- Add focused tests for chunking, indexing, retrieval, and route behavior.

Out of scope for this iteration:
- Dedicated vector database.
- Multi-tenant permissions beyond current task/file ownership model.
- Re-ranking model.
- OCR for scanned PDFs.
- Frontend redesign.

## Implementation Principles

- Prefer SQLite-first persistence over adding external infrastructure.
- Reuse current OpenAI-compatible config and embedding client patterns.
- Do not try to vectorize all historical content immediately.
- Index only content associated with the current task on first pass.
- Keep the current web search flow, but store fetch results as retrievable chunks.
- Make follow-up chat use the same retrieval path as report generation.

## Target End State

After this plan is implemented:
- A file upload creates chunk records and embeddings.
- A research task fetches web pages, stores normalized page chunks, retrieves mixed file/web chunks, and generates a report from retrieved context instead of raw full documents.
- A follow-up chat message retrieves from the same task-scoped mixed corpus and generates a grounded reply.
- Sources shown in the report can be traced back to either uploaded files or fetched URLs.

## Data Model Changes

Add the following tables in `apps/api/src/db/database.ts`.

### New table: `task_files`

Purpose: explicitly map uploaded files to tasks. Current code passes file ids into `POST /api/tasks`, but does not persist that relationship.

Recommended schema:

```sql
CREATE TABLE IF NOT EXISTS task_files (
  task_id        TEXT NOT NULL REFERENCES tasks(id),
  file_id        TEXT NOT NULL REFERENCES files(id),
  created_at     TEXT NOT NULL,
  PRIMARY KEY (task_id, file_id)
);
```

### New table: `knowledge_chunks`

Purpose: unify uploaded file chunks and fetched web page chunks in one retrieval store.

Recommended schema:

```sql
CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id              TEXT PRIMARY KEY,
  task_id          TEXT REFERENCES tasks(id),
  file_id          TEXT REFERENCES files(id),
  source_type      TEXT NOT NULL,
  source_title     TEXT NOT NULL,
  source_url       TEXT,
  chunk_index      INTEGER NOT NULL,
  content          TEXT NOT NULL,
  content_hash     TEXT NOT NULL,
  embedding        TEXT NOT NULL,
  metadata_json    TEXT NOT NULL,
  created_at       TEXT NOT NULL
);
```

Notes:
- `source_type` values: `file`, `web`.
- `task_id` is required for web chunks and optional for reusable file chunks, but for this iteration you should write it for both to keep retrieval task-scoped and simple.
- `embedding` stays as JSON text in SQLite for now.
- `content_hash` allows skipping duplicate inserts for identical content.

### Optional new indexes

Recommended indexes:

```sql
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_task_id ON knowledge_chunks(task_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_file_id ON knowledge_chunks(file_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_source_type ON knowledge_chunks(source_type);
CREATE UNIQUE INDEX IF NOT EXISTS idx_knowledge_chunks_hash_per_task_chunk
  ON knowledge_chunks(task_id, content_hash, chunk_index);
```

## New Package Responsibilities

### `packages/memory`

This package should become the single home for chunking, embedding, indexing, and retrieval helpers.

Add new modules:
- `packages/memory/src/chunking.ts`
- `packages/memory/src/knowledge-store.ts`
- `packages/memory/src/rag.ts`

Responsibility split:
- `chunking.ts`: text normalization and chunk splitting.
- `knowledge-store.ts`: SQLite-facing helpers for insert/query/delete of chunks.
- `rag.ts`: retrieval orchestration, similarity scoring, citation shaping.

Do not move report-writing logic here. Keep generation inside `@deepdelve/agent-core`.

## Task Breakdown

### Task 1: Add a plan-only architecture note inside the repo

**Files:**
- Create: `docs/plans/2026-05-29-web-and-file-unified-rag-plan.md`

**Step 1: Verify the plan file path is under tracked docs**

Run: `Test-Path -LiteralPath "D:\wl\idle\DocumentCollection\ProgramFiles\DeepDelve\docs\plans"`
Expected: `True`

**Step 2: Save this implementation plan**

Expected: File exists and is readable in the repository.

**Step 3: Commit the plan if the user requests commits later**

Run: `git status`
Expected: shows the new plan file as untracked or modified.

### Task 2: Add schema support for task-to-file mapping and unified chunk storage

**Files:**
- Modify: `apps/api/src/db/database.ts`
- Test: `apps/api/src/db/database.test.ts`

**Step 1: Write the failing test**

Create `apps/api/src/db/database.test.ts` with checks that `getDb()` creates tables `task_files` and `knowledge_chunks`.

Suggested test skeleton:

```ts
import { describe, expect, it } from "vitest";
import { getDb } from "./database.js";

describe("database schema", () => {
  it("creates task_files and knowledge_chunks tables", () => {
    const db = getDb();
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
    expect(tables.some((t) => t.name === "task_files")).toBe(true);
    expect(tables.some((t) => t.name === "knowledge_chunks")).toBe(true);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @deepdelve/api test`
Expected: FAIL because the new tables do not exist.

**Step 3: Write minimal implementation**

Add the `task_files` and `knowledge_chunks` tables plus indexes in `apps/api/src/db/database.ts`.

**Step 4: Run test to verify it passes**

Run: `pnpm --filter @deepdelve/api test`
Expected: PASS for the schema test.

**Step 5: Commit**

```bash
git add apps/api/src/db/database.ts apps/api/src/db/database.test.ts
git commit -m "新增统一RAG存储表结构\n\n- 增加任务与文件映射表\n- 增加统一知识分块表\n- 为检索场景补充必要索引"
```

### Task 3: Add deterministic text chunking utilities

**Files:**
- Create: `packages/memory/src/chunking.ts`
- Modify: `packages/memory/src/index.ts`
- Test: `packages/memory/src/chunking.test.ts`

**Step 1: Write the failing test**

Create tests for:
- splitting long text into multiple chunks
- preserving overlap
- trimming empty chunks
- deterministic output for the same input

Suggested test skeleton:

```ts
import { describe, expect, it } from "vitest";
import { chunkText } from "./chunking.js";

describe("chunkText", () => {
  it("splits text with overlap", () => {
    const chunks = chunkText("a".repeat(2500), { chunkSize: 1000, overlap: 200 });
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks[1]?.content.length).toBeGreaterThan(0);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @deepdelve/memory test`
Expected: FAIL because `chunkText` does not exist.

**Step 3: Write minimal implementation**

Implement:
- `normalizeText(text: string): string`
- `chunkText(text: string, options?: { chunkSize: number; overlap: number }): { index: number; content: string }[]`

Implementation rules:
- default `chunkSize = 1000`
- default `overlap = 200`
- normalize whitespace before chunking
- drop empty results
- guarantee chunk index ordering

**Step 4: Run test to verify it passes**

Run: `pnpm --filter @deepdelve/memory test`
Expected: PASS for the chunking tests.

**Step 5: Commit**

```bash
git add packages/memory/src/chunking.ts packages/memory/src/chunking.test.ts packages/memory/src/index.ts
git commit -m "新增RAG文本切块工具\n\n- 增加统一文本归一化逻辑\n- 支持固定窗口与重叠切块\n- 为后续文件和网页索引提供稳定输入"
```

### Task 4: Add a persistent knowledge store abstraction for SQLite-backed chunks

**Files:**
- Create: `packages/memory/src/knowledge-store.ts`
- Modify: `packages/memory/src/index.ts`
- Test: `packages/memory/src/knowledge-store.test.ts`

**Step 1: Write the failing test**

Create tests for:
- inserting chunk rows
- retrieving rows by task id
- ignoring exact duplicate content hashes for the same task

Suggested test skeleton:

```ts
import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { insertKnowledgeChunks, listKnowledgeChunksByTask } from "./knowledge-store.js";

describe("knowledge store", () => {
  it("stores and lists task chunks", () => {
    const db = new Database(":memory:");
    // initialize schema in test
    insertKnowledgeChunks(db, []);
    expect(listKnowledgeChunksByTask(db, "task-1")).toEqual([]);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @deepdelve/memory test`
Expected: FAIL because the store helpers do not exist.

**Step 3: Write minimal implementation**

Implement helper types and functions:
- `KnowledgeChunkRecord`
- `insertKnowledgeChunks(db, chunks)`
- `listKnowledgeChunksByTask(db, taskId)`
- `deleteKnowledgeChunksByTask(db, taskId)`

Implementation notes:
- pass a `better-sqlite3` database instance from the API layer
- do not create database connections inside this package
- keep SQL statements grouped and explicit

**Step 4: Run test to verify it passes**

Run: `pnpm --filter @deepdelve/memory test`
Expected: PASS.

**Step 5: Commit**

```bash
git add packages/memory/src/knowledge-store.ts packages/memory/src/knowledge-store.test.ts packages/memory/src/index.ts
git commit -m "新增SQLite知识分块存储抽象\n\n- 封装知识块批量写入与查询接口\n- 为统一RAG检索准备持久化访问层\n- 加入重复内容去重约束"
```

### Task 5: Add embedding and retrieval orchestration helpers

**Files:**
- Create: `packages/memory/src/rag.ts`
- Modify: `packages/memory/src/index.ts`
- Test: `packages/memory/src/rag.test.ts`

**Step 1: Write the failing test**

Create tests for:
- ranking chunks by cosine similarity
- returning top-k mixed file/web chunks
- filtering to a single task id

Suggested test skeleton:

```ts
import { describe, expect, it } from "vitest";
import { rankKnowledgeChunks } from "./rag.js";

describe("rankKnowledgeChunks", () => {
  it("sorts chunks by descending similarity", () => {
    const ranked = rankKnowledgeChunks([1, 0], [
      { id: "a", embedding: [1, 0] },
      { id: "b", embedding: [0, 1] },
    ] as any);
    expect(ranked[0]?.id).toBe("a");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @deepdelve/memory test`
Expected: FAIL because `rankKnowledgeChunks` does not exist.

**Step 3: Write minimal implementation**

Implement:
- `buildKnowledgeChunks(...)`
- `rankKnowledgeChunks(queryEmbedding, chunks)`
- `retrieveRelevantChunks({ db, taskId, query, topK, embed })`

Implementation rules:
- reuse `getEmbedding(...)`
- parse `embedding` JSON from SQLite rows
- return normalized retrieval results including `sourceType`, `sourceTitle`, `sourceUrl`, `content`, `score`

**Step 4: Run test to verify it passes**

Run: `pnpm --filter @deepdelve/memory test`
Expected: PASS.

**Step 5: Commit**

```bash
git add packages/memory/src/rag.ts packages/memory/src/rag.test.ts packages/memory/src/index.ts
git commit -m "新增统一RAG检索编排逻辑\n\n- 实现知识块相似度排序\n- 支持按任务范围召回文件与网页内容\n- 统一输出可用于引用的检索结果结构"
```

### Task 6: Add a reliable content extraction seam for uploaded files

**Files:**
- Create: `packages/tools/src/extract-file-text.ts`
- Modify: `packages/tools/src/index.ts`
- Modify: `apps/api/src/routes/file.ts`
- Test: `packages/tools/src/extract-file-text.test.ts`

**Step 1: Write the failing test**

Create tests for:
- plain text extraction from `.txt`
- markdown extraction from `.md`
- unsupported binary input rejection

Suggested test skeleton:

```ts
import { describe, expect, it } from "vitest";
import { extractFileText } from "./extract-file-text.js";

describe("extractFileText", () => {
  it("reads markdown as text", async () => {
    const text = await extractFileText("test.md");
    expect(text.length).toBeGreaterThan(0);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @deepdelve/tools test`
Expected: FAIL because `extractFileText` does not exist.

**Step 3: Write minimal implementation**

Implement `extractFileText(path: string): Promise<string>`.

Implementation notes:
- first support `.txt`, `.md`, `.markdown`
- keep PDF support behind a clear seam so later you can drop in a PDF parser without changing routes
- in this iteration, if `.pdf` cannot be parsed reliably, return a descriptive error and fail upload early instead of silently indexing garbage

**Step 4: Update upload route to use the extraction helper**

In `apps/api/src/routes/file.ts`:
- replace direct `fs.readFileSync(..., "utf-8")`
- if extraction fails, return `400` with a clear message
- keep the original file metadata insert path

**Step 5: Run tests to verify they pass**

Run: `pnpm --filter @deepdelve/tools test`
Expected: PASS.

**Step 6: Commit**

```bash
git add packages/tools/src/extract-file-text.ts packages/tools/src/extract-file-text.test.ts packages/tools/src/index.ts apps/api/src/routes/file.ts
git commit -m "收敛上传文件文本提取入口\n\n- 抽离独立文本提取工具\n- 避免直接按UTF-8误读二进制内容\n- 为后续PDF解析扩展保留稳定接口"
```

### Task 7: Index uploaded files into unified knowledge chunks

**Files:**
- Modify: `apps/api/src/routes/file.ts`
- Create: `apps/api/src/routes/file.test.ts`
- Use: `packages/memory/src/chunking.ts`
- Use: `packages/memory/src/rag.ts`

**Step 1: Write the failing test**

Create a route-level test that uploads a supported text file, then verifies:
- a `files` row exists
- one or more `knowledge_chunks` rows exist for that file id

Suggested assertions:

```ts
expect(fileRow.original_name).toBe("notes.md");
expect(chunkRows.length).toBeGreaterThan(0);
expect(chunkRows.every((row) => row.source_type === "file")).toBe(true);
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @deepdelve/api test`
Expected: FAIL because uploads do not create chunk rows.

**Step 3: Write minimal implementation**

In `apps/api/src/routes/file.ts` after file metadata insert:
- chunk `contentText`
- embed each chunk
- insert rows into `knowledge_chunks`

Implementation details:
- use the stored file id as `file_id`
- set `task_id` to `NULL` at upload time if no task mapping exists yet
- set `source_type = 'file'`
- `source_title = req.file.originalname`
- `source_url = ''`

**Step 4: Run test to verify it passes**

Run: `pnpm --filter @deepdelve/api test`
Expected: PASS.

**Step 5: Commit**

```bash
git add apps/api/src/routes/file.ts apps/api/src/routes/file.test.ts
git commit -m "接入上传文件知识块索引\n\n- 上传后自动切块并生成向量\n- 将文件内容写入统一知识库表\n- 为任务级检索准备文件侧上下文"
```

### Task 8: Persist task-to-file relationships when tasks are created

**Files:**
- Modify: `apps/api/src/routes/task.ts`
- Test: `apps/api/src/routes/task.test.ts`

**Step 1: Write the failing test**

Create a test that posts to `POST /api/tasks` with file ids and verifies `task_files` receives rows.

Suggested assertions:

```ts
expect(taskFilesRows).toHaveLength(2);
expect(taskFilesRows.map((r) => r.file_id)).toContain(fileId);
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @deepdelve/api test`
Expected: FAIL because no mapping rows are written.

**Step 3: Write minimal implementation**

In `apps/api/src/routes/task.ts` after inserting the task:
- insert one `task_files` row per file id
- update existing `knowledge_chunks` rows for those file ids to set `task_id = taskId` for this task if you decide task-scoped duplication is acceptable in v1

Preferred v1 approach:
- duplicate chunk rows per task only for web content
- keep file chunk rows reusable and join through `task_files` during retrieval

That means this task should only persist the mapping table, not rewrite existing file chunk rows.

**Step 4: Run test to verify it passes**

Run: `pnpm --filter @deepdelve/api test`
Expected: PASS.

**Step 5: Commit**

```bash
git add apps/api/src/routes/task.ts apps/api/src/routes/task.test.ts
git commit -m "补齐任务与上传文件映射关系\n\n- 创建任务时持久化关联文件ID\n- 为后续按任务检索文件知识块提供依据\n- 保持文件索引与任务创建职责解耦"
```

### Task 9: Index fetched web pages into unified knowledge chunks during agent execution

**Files:**
- Modify: `packages/agent-core/src/loop.ts`
- Modify: `packages/agent-core/src/types.ts`
- Test: `packages/agent-core/src/loop.test.ts`

**Step 1: Write the failing test**

Create a test for `runAgent(...)` that stubs:
- `webSearch`
- `fetchUrl`
- retrieval/indexing dependency callbacks

Verify that fetched web page content gets passed to an indexing hook before analysis.

Suggested shape:

```ts
expect(indexWebContent).toHaveBeenCalledWith(
  expect.objectContaining({
    sourceType: "web",
    sourceUrl: "https://example.com",
  }),
);
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @deepdelve/agent-core test`
Expected: FAIL because `runAgent` has no web indexing seam.

**Step 3: Write minimal implementation**

Extend `AgentDependencies` in `packages/agent-core/src/loop.ts` with hooks such as:

```ts
indexSource?: (input: {
  taskId: string;
  sourceType: "web" | "file";
  title: string;
  url?: string;
  content: string;
}) => Promise<void>;

retrieveContext?: (input: {
  taskId: string;
  query: string;
  topK?: number;
}) => Promise<{ title: string; url: string; content: string; score: number; sourceType: "web" | "file" }[]>;
```

Then:
- after `fetchUrl(result.url)` succeeds, call `indexSource(...)`
- keep existing `ctx.sources` behavior for citations

**Step 4: Run test to verify it passes**

Run: `pnpm --filter @deepdelve/agent-core test`
Expected: PASS.

**Step 5: Commit**

```bash
git add packages/agent-core/src/loop.ts packages/agent-core/src/types.ts packages/agent-core/src/loop.test.ts
git commit -m "为Agent主流程增加网页索引接入点\n\n- 在抓取网页后写入统一知识层\n- 为统一RAG检索增加依赖扩展位\n- 保持现有搜索与引用流程兼容"
```

### Task 10: Retrieve mixed file and web chunks for analysis instead of using raw full documents

**Files:**
- Modify: `packages/agent-core/src/loop.ts`
- Modify: `packages/agent-core/src/writer.ts`
- Test: `packages/agent-core/src/loop.test.ts`

**Step 1: Write the failing test**

Create a test that verifies `analyze(...)` receives retrieval-backed context, not the full raw file contents.

Suggested assertion:

```ts
expect(analyzeInput).toContain("retrieved chunk one");
expect(analyzeInput).not.toContain("full 5000-char source dump");
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @deepdelve/agent-core test`
Expected: FAIL because current code always pushes raw fetched/file content directly to `ctx.collectedContent`.

**Step 3: Write minimal implementation**

Refactor `runAgent(...)` so that:
- fetched pages are indexed
- uploaded files are not blindly appended in full
- after indexing/search collection, call `retrieveContext(...)` once for the task goal and optionally once per sub-question
- build `ctx.collectedContent` from retrieved chunks

Recommended v1 behavior:
- retrieve `topK = 8` for the main goal
- retrieve `topK = 3` for each sub-question
- dedupe by `sourceUrl + content` or `sourceTitle + content`

**Step 4: Run test to verify it passes**

Run: `pnpm --filter @deepdelve/agent-core test`
Expected: PASS.

**Step 5: Commit**

```bash
git add packages/agent-core/src/loop.ts packages/agent-core/src/writer.ts packages/agent-core/src/loop.test.ts
git commit -m "改为基于统一检索上下文生成分析报告\n\n- 使用召回知识块替代整段原文注入\n- 合并文件与网页的任务上下文\n- 降低无关内容进入分析阶段的比例"
```

### Task 11: Add API-layer retrieval and indexing adapters

**Files:**
- Create: `apps/api/src/rag/index.ts`
- Create: `apps/api/src/rag/index.test.ts`
- Modify: `apps/api/src/routes/task.ts`

**Step 1: Write the failing test**

Create tests for:
- indexing web content into `knowledge_chunks`
- retrieving file + web chunks by task id
- returning ranked results in descending score order

Suggested test shape:

```ts
expect(results[0]).toEqual(
  expect.objectContaining({
    sourceType: expect.stringMatching(/file|web/),
    content: expect.any(String),
  }),
);
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @deepdelve/api test`
Expected: FAIL because no API-side adapters exist.

**Step 3: Write minimal implementation**

Create `apps/api/src/rag/index.ts` to expose helpers such as:
- `indexTaskWebSource(db, taskId, source)`
- `retrieveTaskContext(db, taskId, query, topK)`

Implementation notes:
- this module should bridge `getDb()` to `@deepdelve/memory`
- file chunk retrieval should join `task_files` to file-backed `knowledge_chunks`
- web chunk retrieval should read `knowledge_chunks` where `task_id = ? and source_type = 'web'`
- merge both sources and rank together in memory

**Step 4: Wire task route into `runAgent(...)`**

In `apps/api/src/routes/task.ts`:
- pass `taskId` into the agent dependency layer
- provide `indexSource` and `retrieveContext` adapters

**Step 5: Run tests to verify they pass**

Run: `pnpm --filter @deepdelve/api test`
Expected: PASS.

**Step 6: Commit**

```bash
git add apps/api/src/rag/index.ts apps/api/src/rag/index.test.ts apps/api/src/routes/task.ts
git commit -m "补齐API侧统一RAG适配层\n\n- 连接SQLite与内存包检索逻辑\n- 统一合并任务范围内文件与网页知识块\n- 向Agent流程注入索引与召回能力"
```

### Task 12: Make follow-up chat use the same unified RAG retrieval path

**Files:**
- Modify: `apps/api/src/routes/task.ts`
- Modify: `packages/agent-core/src/writer.ts`
- Test: `apps/api/src/routes/task.test.ts`

**Step 1: Write the failing test**

Create a test that posts to `POST /api/tasks/:id/chat` and verifies:
- the assistant reply is not the current fixed placeholder
- retrieval is performed for that task
- the response includes grounded content when chunks exist

Suggested assertion:

```ts
expect(response.body.content).not.toContain("Full conversation refinement will be available soon");
expect(response.body.content).toContain("retrieved fact");
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @deepdelve/api test`
Expected: FAIL because chat is placeholder-only.

**Step 3: Write minimal implementation**

Implementation approach:
- add a new helper in `packages/agent-core/src/writer.ts` such as `writeFollowUpAnswer(...)`
- retrieve task context from `apps/api/src/rag/index.ts`
- include recent task messages and retrieved chunks in the prompt
- store both user and assistant messages as today

Prompt rules for follow-up answer:
- answer only from retrieved context and existing task report
- explicitly say when the answer is uncertain
- keep the answer concise and cite source titles inline when possible

**Step 4: Run test to verify it passes**

Run: `pnpm --filter @deepdelve/api test`
Expected: PASS.

**Step 5: Commit**

```bash
git add apps/api/src/routes/task.ts packages/agent-core/src/writer.ts apps/api/src/routes/task.test.ts
git commit -m "让追问接口接入统一RAG检索链路\n\n- 用任务范围召回内容生成追问回复\n- 替换固定占位文案\n- 复用现有消息持久化流程"
```

### Task 13: Expose retrieval-backed provenance in final task detail responses

**Files:**
- Modify: `apps/api/src/routes/task.ts`
- Modify: `apps/web/src/types/index.ts`
- Test: `apps/api/src/routes/task.test.ts`

**Step 1: Write the failing test**

Create a task detail test that verifies task responses can include enough source metadata for file and web citations.

Suggested assertion:

```ts
expect(taskDetail.sources[0]).toEqual(
  expect.objectContaining({
    title: expect.any(String),
    url: expect.any(String),
  }),
);
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @deepdelve/api test`
Expected: FAIL if new source metadata shape is not wired through.

**Step 3: Write minimal implementation**

Ensure the task response and source serialization preserve:
- file title
- web title
- URL when present
- snippet from retrieved content

If needed, expand the front-end shared `Source` type to include `sourceType`.

**Step 4: Run tests to verify they pass**

Run: `pnpm --filter @deepdelve/api test`
Expected: PASS.

**Step 5: Commit**

```bash
git add apps/api/src/routes/task.ts apps/web/src/types/index.ts apps/api/src/routes/task.test.ts
git commit -m "补全统一RAG来源元数据透传\n\n- 支持文件与网页来源统一展示\n- 为前端引用和排错保留来源类型信息\n- 保持任务详情接口结构清晰可追踪"
```

### Task 14: Add verification coverage for typecheck and focused tests

**Files:**
- Modify: `apps/api/package.json` if extra test setup is required
- Modify: `packages/memory/package.json` if extra test setup is required
- Modify: `packages/agent-core/package.json` if extra test setup is required
- Modify: `packages/tools/package.json` if extra test setup is required

**Step 1: Run focused package tests**

Run: `pnpm --filter @deepdelve/memory test`
Expected: PASS.

**Step 2: Run agent-core tests**

Run: `pnpm --filter @deepdelve/agent-core test`
Expected: PASS.

**Step 3: Run tools tests**

Run: `pnpm --filter @deepdelve/tools test`
Expected: PASS.

**Step 4: Run API tests**

Run: `pnpm --filter @deepdelve/api test`
Expected: PASS.

**Step 5: Run typechecks for touched packages**

Run: `pnpm --filter @deepdelve/memory typecheck`
Expected: PASS.

Run: `pnpm --filter @deepdelve/agent-core typecheck`
Expected: PASS.

Run: `pnpm --filter @deepdelve/tools typecheck`
Expected: PASS.

Run: `pnpm --filter @deepdelve/api typecheck`
Expected: PASS.

**Step 6: Commit**

```bash
git add .
git commit -m "补齐统一RAG实现验证覆盖\n\n- 为核心包增加聚焦测试与类型检查保障\n- 确认检索链路在文件与网页场景均可运行\n- 收敛本轮实现的基础回归风险"
```

## Detailed Design Notes

### Retrieval scope

For v1, retrieval should stay task-scoped.

That means:
- file chunks are included if the file is mapped through `task_files`
- web chunks are included if they were fetched during the same task and stored with that `task_id`

Do not retrieve across all historical tasks yet. It will make quality, permissions, and debugging much harder.

### Ranking strategy

Use cosine similarity only in v1.

Recommended defaults:
- main goal retrieval: `topK = 8`
- per sub-question retrieval: `topK = 3`
- follow-up chat retrieval: `topK = 6`

Apply a minimum score threshold only if empirical testing shows too much noise. Do not guess a threshold before observing results.

### Source shaping

Every retrieved result should carry:
- `sourceType`
- `sourceTitle`
- `sourceUrl`
- `content`
- `score`

This avoids special casing in report generation and follow-up prompts.

### Prompting changes

Current prompts in `packages/agent-core/src/writer.ts` assume a generic collected corpus. Keep that shape, but ensure the collected corpus is now explicitly retrieval-backed.

Recommended preamble format for retrieved chunks:

```text
[Retrieved Source 1]
Type: web
Title: Example article
URL: https://example.com
Score: 0.92
Content:
...
```

This improves groundedness without changing the writer interface too much.

### Web indexing timing

Index web content immediately after `fetchUrl(...)` succeeds, not after all search completes.

Benefits:
- partial progress is not lost if later steps fail
- retrieval can be phased in during the same task
- debugging is simpler

### File indexing timing

Index uploaded files at upload time, not task creation time.

Benefits:
- repeated uploads are processed once
- task creation stays lightweight
- task-to-file mapping remains a thin relational concern

### PDF handling recommendation

Do not leave `.pdf` support in the misleading current state.

Pick one of these for v1:
- safest: reject PDF upload with a clear message until parsing is implemented
- acceptable: add a PDF parser dependency and test it with a known machine-readable sample PDF

Recommended v1 choice: reject unreadable PDFs clearly, then add parsing in a separate task.

## Risks and Mitigations

### Risk: SQLite retrieval slows down as chunk count grows

Mitigation:
- keep retrieval task-scoped
- limit chunk count per task
- store embeddings as JSON only for v1
- revisit pgvector or a dedicated vector DB later

### Risk: noisy web pages pollute retrieval results

Mitigation:
- keep current content extraction cleanup in `packages/tools/src/fetch-url.ts`
- normalize content before chunking
- dedupe by hash before insert

### Risk: follow-up chat hallucinates beyond retrieved context

Mitigation:
- prompt explicitly forbids unsupported claims
- include only retrieved context plus recent task messages
- make uncertainty explicit in prompt instructions

### Risk: package boundary confusion around database access

Mitigation:
- database connection creation stays in API package
- memory package receives a db instance and stays pure with respect to connection lifecycle

## Test Strategy

Minimum required tests in this iteration:
- `packages/memory`: chunking, duplicate handling, ranking
- `packages/tools`: file text extraction behavior
- `packages/agent-core`: indexing hook invocation, retrieval-backed analysis input
- `apps/api`: schema creation, file upload indexing, task-file mapping, task-level retrieval, follow-up chat generation

Do not rely on manual browser testing alone.

## Manual Verification Checklist

After automated tests pass, run these checks manually.

### Verify API boots

Run: `pnpm --filter @deepdelve/api dev`
Expected: API starts after DB health check and listens on configured port.

### Verify file upload indexing

1. Upload a `.md` file through the UI.
2. Create a task using that file.
3. Confirm no upload parsing error is shown.
4. Confirm the final report references file-derived facts.

### Verify unified retrieval

1. Create a task whose answer requires both uploaded file facts and a fetched web page fact.
2. Confirm the generated report includes both source types.
3. Confirm the source list contains uploaded file title and fetched URL title.

### Verify follow-up grounding

1. Open the completed task page.
2. Ask a follow-up question that depends on one uploaded fact and one fetched fact.
3. Confirm the reply is not placeholder text.
4. Confirm the reply acknowledges uncertainty if the corpus is insufficient.

## Rollout Notes

- Keep the implementation behind current routes; no new frontend workflow is required for v1.
- If embedding API latency becomes a problem, batch file chunk embedding where practical.
- If web indexing causes excessive delay, store raw fetched text first and embed asynchronously in a later iteration.

## Final Delivery Checklist

- `task_files` and `knowledge_chunks` tables exist.
- Uploaded text files are chunked and indexed.
- Fetched web pages are chunked and indexed during task execution.
- Report generation uses retrieved context.
- Follow-up chat uses retrieved context.
- Source metadata remains visible in task detail output.
- Focused tests and typechecks pass for touched packages.

Plan complete and saved to `docs/plans/2026-05-29-web-and-file-unified-rag-plan.md`. Two execution options:

**1. Subagent-Driven (this session)** - I dispatch fresh subagent per task, review between tasks, fast iteration

**2. Parallel Session (separate)** - Open new session with executing-plans, batch execution with checkpoints

Which approach?
