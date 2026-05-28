# Web + 文件统一 RAG 实施计划

> **给 Claude：** 必须使用子技能 `superpowers:executing-plans`，按任务逐项执行本计划。

**目标：** 构建一条统一的 RAG 流水线，把上传文件和抓取网页都索引到同一个检索层中，并在报告生成与追问对话时使用召回出的内容分块。

**架构：** 保持当前 monorepo 结构和 SQLite 持久化方案不变，在 `@deepdelve/memory` 中新增一个以分块为粒度的索引与检索层。上传文件和抓取到的网页都会被标准化为带 embedding 的 chunk 记录。Agent 主循环和追问路由会先从这套共享索引中检索 top-k 分块，再基于这些上下文生成回答。

**技术栈：** TypeScript、Express、Next.js、SQLite（`better-sqlite3`）、兼容 OpenAI 的 embeddings API、现有 `@deepdelve/agent-core`、`@deepdelve/memory`、`@deepdelve/tools`、Vitest。

---

## 范围

本计划覆盖当前代码库中最小但具备生产可信度的统一 RAG 实现。

本次迭代范围内：
- 将上传的本地文件索引为带 embedding 的 chunk 记录。
- 将抓取到的网页内容索引为带 embedding 的 chunk 记录。
- 在初始任务报告生成时召回相关 chunk。
- 在追问对话时召回相关 chunk。
- 存储足够的元数据，以便最终输出中可以引用文件和网页来源。
- 为 chunking、indexing、retrieval 和路由行为补充聚焦测试。

本次迭代范围外：
- 独立向量数据库。
- 超出当前任务/文件归属模型的多租户权限控制。
- 重排模型。
- 扫描版 PDF 的 OCR。
- 前端重设计。

## 实施原则

- 优先采用 SQLite 持久化，而不是引入额外基础设施。
- 复用当前兼容 OpenAI 的配置和 embedding client 模式。
- 不要立刻尝试向量化所有历史内容。
- 第一阶段只索引与当前任务相关的内容。
- 保持现有网页搜索流程，但把抓取结果存为可检索的 chunk。
- 让追问对话复用与报告生成相同的检索路径。

## 目标状态

本计划完成后：
- 上传文件会生成 chunk 记录和 embedding。
- 研究任务会抓取网页、存储标准化的网页 chunk、混合召回文件与网页 chunk，并基于召回上下文而不是原始整篇文档生成报告。
- 追问消息会从同一个任务范围内的混合语料中检索，并生成有依据的回复。
- 报告中展示的来源可以追溯到上传文件或抓取 URL。

## 数据模型变更

在 `apps/api/src/db/database.ts` 中新增以下表。

### 新表：`task_files`

用途：显式维护上传文件与任务之间的映射关系。当前代码会把 file id 传入 `POST /api/tasks`，但并没有持久化这层关联。

建议 schema：

```sql
CREATE TABLE IF NOT EXISTS task_files (
  task_id        TEXT NOT NULL REFERENCES tasks(id),
  file_id        TEXT NOT NULL REFERENCES files(id),
  created_at     TEXT NOT NULL,
  PRIMARY KEY (task_id, file_id)
);
```

### 新表：`knowledge_chunks`

用途：把上传文件的 chunk 和抓取网页的 chunk 统一存入同一个检索存储。

建议 schema：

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

说明：
- `source_type` 的取值为：`file`、`web`。
- `task_id` 对网页 chunk 是必填，对可复用的文件 chunk 是可选。v1 中，上传文件的 chunk 在上传时应保持 `task_id = NULL`，并在检索阶段通过 `task_files` 限定任务范围；抓取到的网页 chunk 则应直接带上对应的 `task_id` 存储。
- `embedding` 暂时以 JSON 文本形式存入 SQLite。
- `content_hash` 用于跳过相同内容的重复写入。

### 可选新增索引

建议索引：

```sql
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_task_id ON knowledge_chunks(task_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_file_id ON knowledge_chunks(file_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_source_type ON knowledge_chunks(source_type);
CREATE UNIQUE INDEX IF NOT EXISTS idx_knowledge_chunks_hash_per_task_chunk
  ON knowledge_chunks(task_id, content_hash, chunk_index);
```

## 新包职责划分

### `packages/memory`

这个包应成为 chunking、embedding、indexing、retrieval 相关辅助能力的唯一归属位置。

新增模块：
- `packages/memory/src/chunking.ts`
- `packages/memory/src/knowledge-store.ts`
- `packages/memory/src/rag.ts`

职责拆分：
- `chunking.ts`：文本标准化和切块。
- `knowledge-store.ts`：面向 SQLite 的 chunk 插入、查询、删除辅助函数。
- `rag.ts`：检索编排、相似度计算、引用结果整形。

不要把报告写作逻辑迁移到这里。生成逻辑仍保留在 `@deepdelve/agent-core`。

## 任务拆解

### Task 1：在仓库中加入仅用于规划的架构说明文档

**文件：**
- 创建：`docs/plans/2026-05-29-web-and-file-unified-rag-plan.md`

**Step 1：确认计划文件路径位于受跟踪的 docs 目录下**

运行：`Test-Path -LiteralPath "D:\wl\idle\DocumentCollection\ProgramFiles\DeepDelve\docs\plans"`
期望：`True`

**Step 2：保存本实施计划**

期望：文件存在，且在仓库中可正常读取。

**Step 3：如果用户后续要求提交，再提交计划文档**

运行：`git status`
期望：显示该计划文件为未跟踪或已修改状态。

### Task 2：为任务与文件映射及统一 chunk 存储补齐 schema 支持

**文件：**
- 修改：`apps/api/src/db/database.ts`
- 测试：`apps/api/src/db/database.test.ts`

**Step 1：先写失败测试**

创建 `apps/api/src/db/database.test.ts`，校验 `getDb()` 会创建 `task_files` 和 `knowledge_chunks` 两张表。

建议测试骨架：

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

**Step 2：运行测试，确认其先失败**

运行：`pnpm --filter @deepdelve/api test`
期望：FAIL，因为新表尚不存在。

**Step 3：编写最小实现**

在 `apps/api/src/db/database.ts` 中加入 `task_files`、`knowledge_chunks` 两张表以及相关索引。

**Step 4：再次运行测试，确认通过**

运行：`pnpm --filter @deepdelve/api test`
期望：schema 测试 PASS。

**Step 5：提交**

```bash
git add apps/api/src/db/database.ts apps/api/src/db/database.test.ts
git commit -m "新增统一RAG存储表结构\n\n- 增加任务与文件映射表\n- 增加统一知识分块表\n- 为检索场景补充必要索引"
```

### Task 3：新增确定性的文本切块工具

**文件：**
- 创建：`packages/memory/src/chunking.ts`
- 修改：`packages/memory/src/index.ts`
- 测试：`packages/memory/src/chunking.test.ts`

**Step 1：先写失败测试**

为以下行为创建测试：
- 长文本能被切成多个 chunk
- 保留 overlap
- 去掉空 chunk
- 同一输入始终产生确定性输出

建议测试骨架：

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

**Step 2：运行测试，确认其先失败**

运行：`pnpm --filter @deepdelve/memory test`
期望：FAIL，因为 `chunkText` 尚不存在。

**Step 3：编写最小实现**

实现：
- `normalizeText(text: string): string`
- `chunkText(text: string, options?: { chunkSize: number; overlap: number }): { index: number; content: string }[]`

实现规则：
- 默认 `chunkSize = 1000`
- 默认 `overlap = 200`
- 切块前先标准化空白字符
- 丢弃空结果
- 保证 chunk index 有序

**Step 4：再次运行测试，确认通过**

运行：`pnpm --filter @deepdelve/memory test`
期望：chunking 测试 PASS。

**Step 5：提交**

```bash
git add packages/memory/src/chunking.ts packages/memory/src/chunking.test.ts packages/memory/src/index.ts
git commit -m "新增RAG文本切块工具\n\n- 增加统一文本归一化逻辑\n- 支持固定窗口与重叠切块\n- 为后续文件和网页索引提供稳定输入"
```

### Task 4：增加基于 SQLite 的持久化知识块存储抽象

**文件：**
- 创建：`packages/memory/src/knowledge-store.ts`
- 修改：`packages/memory/src/index.ts`
- 测试：`packages/memory/src/knowledge-store.test.ts`

**Step 1：先写失败测试**

为以下行为创建测试：
- 插入 chunk 行
- 按 task id 取回数据
- 对同一任务下完全相同的内容 hash 忽略重复写入

建议测试骨架：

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

**Step 2：运行测试，确认其先失败**

运行：`pnpm --filter @deepdelve/memory test`
期望：FAIL，因为这些存储辅助函数尚不存在。

**Step 3：编写最小实现**

实现以下类型与函数：
- `KnowledgeChunkRecord`
- `insertKnowledgeChunks(db, chunks)`
- `listKnowledgeChunksByTask(db, taskId)`
- `deleteKnowledgeChunksByTask(db, taskId)`

实现说明：
- 由 API 层传入 `better-sqlite3` 的数据库实例
- 不要在这个包里自行创建数据库连接
- SQL 语句集中管理，保持显式清晰

**Step 4：再次运行测试，确认通过**

运行：`pnpm --filter @deepdelve/memory test`
期望：PASS。

**Step 5：提交**

```bash
git add packages/memory/src/knowledge-store.ts packages/memory/src/knowledge-store.test.ts packages/memory/src/index.ts
git commit -m "新增SQLite知识分块存储抽象\n\n- 封装知识块批量写入与查询接口\n- 为统一RAG检索准备持久化访问层\n- 加入重复内容去重约束"
```

### Task 5：增加 embedding 与检索编排辅助能力

**文件：**
- 创建：`packages/memory/src/rag.ts`
- 修改：`packages/memory/src/index.ts`
- 测试：`packages/memory/src/rag.test.ts`

**Step 1：先写失败测试**

为以下行为创建测试：
- 按 cosine similarity 对 chunk 排序
- 返回混合文件/网页来源的 top-k chunk
- 只过滤并检索某一个 task id 的内容

建议测试骨架：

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

**Step 2：运行测试，确认其先失败**

运行：`pnpm --filter @deepdelve/memory test`
期望：FAIL，因为 `rankKnowledgeChunks` 尚不存在。

**Step 3：编写最小实现**

实现：
- `buildKnowledgeChunks(...)`
- `rankKnowledgeChunks(queryEmbedding, chunks)`
- `retrieveRelevantChunks({ db, taskId, query, topK, embed })`

实现规则：
- 复用 `getEmbedding(...)`
- 从 SQLite 行中解析 `embedding` JSON
- 返回标准化后的检索结果，包含 `sourceType`、`sourceTitle`、`sourceUrl`、`content`、`score`

**Step 4：再次运行测试，确认通过**

运行：`pnpm --filter @deepdelve/memory test`
期望：PASS。

**Step 5：提交**

```bash
git add packages/memory/src/rag.ts packages/memory/src/rag.test.ts packages/memory/src/index.ts
git commit -m "新增统一RAG检索编排逻辑\n\n- 实现知识块相似度排序\n- 支持按任务范围召回文件与网页内容\n- 统一输出可用于引用的检索结果结构"
```

### Task 6：为上传文件新增可靠的文本提取接缝

**文件：**
- 创建：`packages/tools/src/extract-file-text.ts`
- 修改：`packages/tools/src/index.ts`
- 修改：`apps/api/src/routes/file.ts`
- 测试：`packages/tools/src/extract-file-text.test.ts`

**Step 1：先写失败测试**

为以下行为创建测试：
- 从 `.txt` 中提取纯文本
- 从 `.md` 中提取 Markdown 文本
- 拒绝不支持的二进制输入

建议测试骨架：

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

**Step 2：运行测试，确认其先失败**

运行：`pnpm --filter @deepdelve/tools test`
期望：FAIL，因为 `extractFileText` 尚不存在。

**Step 3：编写最小实现**

实现 `extractFileText(path: string): Promise<string>`。

实现说明：
- 第一阶段先支持 `.txt`、`.md`、`.markdown`
- 为 PDF 支持保留清晰接缝，这样后续可以直接接入 PDF 解析器而不需要改动路由
- 本次迭代里，如果 `.pdf` 不能被可靠解析，应返回描述性错误并在上传时尽早失败，而不是悄悄索引垃圾内容

**Step 4：更新上传路由，接入该提取函数**

在 `apps/api/src/routes/file.ts` 中：
- 替换直接使用的 `fs.readFileSync(..., "utf-8")`
- 如果提取失败，返回 `400` 和清晰错误信息
- 保持原有文件元数据写入路径不变

**Step 5：运行测试，确认通过**

运行：`pnpm --filter @deepdelve/tools test`
期望：PASS。

**Step 6：提交**

```bash
git add packages/tools/src/extract-file-text.ts packages/tools/src/extract-file-text.test.ts packages/tools/src/index.ts apps/api/src/routes/file.ts
git commit -m "收敛上传文件文本提取入口\n\n- 抽离独立文本提取工具\n- 避免直接按UTF-8误读二进制内容\n- 为后续PDF解析扩展保留稳定接口"
```

### Task 7：把上传文件索引进统一知识块存储

**文件：**
- 修改：`apps/api/src/routes/file.ts`
- 创建：`apps/api/src/routes/file.test.ts`
- 使用：`packages/memory/src/chunking.ts`
- 使用：`packages/memory/src/rag.ts`

**Step 1：先写失败测试**

创建一个路由级测试：上传一个受支持的文本文件后，验证：
- `files` 表里存在一条记录
- 对应 file id 在 `knowledge_chunks` 中存在一条或多条记录

建议断言：

```ts
expect(fileRow.original_name).toBe("notes.md");
expect(chunkRows.length).toBeGreaterThan(0);
expect(chunkRows.every((row) => row.source_type === "file")).toBe(true);
```

**Step 2：运行测试，确认其先失败**

运行：`pnpm --filter @deepdelve/api test`
期望：FAIL，因为当前上传流程不会创建 chunk 记录。

**Step 3：编写最小实现**

在 `apps/api/src/routes/file.ts` 中，文件元数据写入后：
- 对 `contentText` 执行切块
- 为每个 chunk 生成 embedding
- 将这些记录写入 `knowledge_chunks`

实现细节：
- 使用已保存的 file id 作为 `file_id`
- 如果还没有任务映射，上传时将 `task_id` 设为 `NULL`
- 设置 `source_type = 'file'`
- `source_title = req.file.originalname`
- `source_url = ''`

**Step 4：再次运行测试，确认通过**

运行：`pnpm --filter @deepdelve/api test`
期望：PASS。

**Step 5：提交**

```bash
git add apps/api/src/routes/file.ts apps/api/src/routes/file.test.ts
git commit -m "接入上传文件知识块索引\n\n- 上传后自动切块并生成向量\n- 将文件内容写入统一知识库表\n- 为任务级检索准备文件侧上下文"
```

### Task 8：在创建任务时持久化任务与文件的关联关系

**文件：**
- 修改：`apps/api/src/routes/task.ts`
- 测试：`apps/api/src/routes/task.test.ts`

**Step 1：先写失败测试**

创建一个测试：调用 `POST /api/tasks` 并带上 file ids，验证 `task_files` 中写入了对应关系。

建议断言：

```ts
expect(taskFilesRows).toHaveLength(2);
expect(taskFilesRows.map((r) => r.file_id)).toContain(fileId);
```

**Step 2：运行测试，确认其先失败**

运行：`pnpm --filter @deepdelve/api test`
期望：FAIL，因为当前不会写入映射关系。

**Step 3：编写最小实现**

在 `apps/api/src/routes/task.ts` 中，任务插入完成后：
- 对每个 file id 插入一条 `task_files` 记录
- 如果你决定在 v1 中接受按任务复制 chunk，也可以把这些 file id 现有的 `knowledge_chunks` 更新为 `task_id = taskId`

更推荐的 v1 做法：
- 只对网页内容按任务复制 chunk
- 文件 chunk 保持可复用，在检索阶段通过 `task_files` 关联

这意味着本任务只应持久化映射表，不要重写已有文件 chunk。

**Step 4：再次运行测试，确认通过**

运行：`pnpm --filter @deepdelve/api test`
期望：PASS。

**Step 5：提交**

```bash
git add apps/api/src/routes/task.ts apps/api/src/routes/task.test.ts
git commit -m "补齐任务与上传文件映射关系\n\n- 创建任务时持久化关联文件ID\n- 为后续按任务检索文件知识块提供依据\n- 保持文件索引与任务创建职责解耦"
```

### Task 9：在 Agent 执行期间把抓取网页索引进统一知识块存储

**文件：**
- 修改：`packages/agent-core/src/loop.ts`
- 修改：`packages/agent-core/src/types.ts`
- 测试：`packages/agent-core/src/loop.test.ts`

**Step 1：先写失败测试**

为 `runAgent(...)` 创建测试，并 stub 掉：
- `webSearch`
- `fetchUrl`
- retrieval/indexing 相关依赖回调

验证抓取到的网页内容会在分析前传给索引 hook。

建议断言形态：

```ts
expect(indexWebContent).toHaveBeenCalledWith(
  expect.objectContaining({
    sourceType: "web",
    sourceUrl: "https://example.com",
  }),
);
```

**Step 2：运行测试，确认其先失败**

运行：`pnpm --filter @deepdelve/agent-core test`
期望：FAIL，因为当前 `runAgent` 没有网页索引接缝。

**Step 3：编写最小实现**

在 `packages/agent-core/src/loop.ts` 中扩展 `AgentDependencies`，加入类似这样的 hook：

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

然后：
- 在 `fetchUrl(result.url)` 成功后调用 `indexSource(...)`
- 保持现有 `ctx.sources` 的引用行为不变

**Step 4：再次运行测试，确认通过**

运行：`pnpm --filter @deepdelve/agent-core test`
期望：PASS。

**Step 5：提交**

```bash
git add packages/agent-core/src/loop.ts packages/agent-core/src/types.ts packages/agent-core/src/loop.test.ts
git commit -m "为Agent主流程增加网页索引接入点\n\n- 在抓取网页后写入统一知识层\n- 为统一RAG检索增加依赖扩展位\n- 保持现有搜索与引用流程兼容"
```

### Task 10：分析阶段改为使用混合召回的文件与网页 chunk，而不是直接使用原始整篇文档

**文件：**
- 修改：`packages/agent-core/src/loop.ts`
- 修改：`packages/agent-core/src/writer.ts`
- 测试：`packages/agent-core/src/loop.test.ts`

**Step 1：先写失败测试**

创建一个测试，验证 `analyze(...)` 接收到的是基于检索召回的上下文，而不是完整原始文件内容。

建议断言：

```ts
expect(analyzeInput).toContain("retrieved chunk one");
expect(analyzeInput).not.toContain("full 5000-char source dump");
```

**Step 2：运行测试，确认其先失败**

运行：`pnpm --filter @deepdelve/agent-core test`
期望：FAIL，因为当前代码会直接把抓取/文件的完整内容追加到 `ctx.collectedContent`。

**Step 3：编写最小实现**

重构 `runAgent(...)`，使其满足：
- 抓取的网页会被索引
- 上传文件不再盲目整篇注入
- 在索引/搜索收集完成后，针对任务目标调用一次 `retrieveContext(...)`，并可选地对每个子问题再调用一次
- 使用召回到的 chunk 构建 `ctx.collectedContent`

推荐的 v1 行为：
- 主目标检索：`topK = 8`
- 每个子问题检索：`topK = 3`
- 通过 `sourceUrl + content` 或 `sourceTitle + content` 去重

**Step 4：再次运行测试，确认通过**

运行：`pnpm --filter @deepdelve/agent-core test`
期望：PASS。

**Step 5：提交**

```bash
git add packages/agent-core/src/loop.ts packages/agent-core/src/writer.ts packages/agent-core/src/loop.test.ts
git commit -m "改为基于统一检索上下文生成分析报告\n\n- 使用召回知识块替代整段原文注入\n- 合并文件与网页的任务上下文\n- 降低无关内容进入分析阶段的比例"
```

### Task 11：增加 API 层的检索与索引适配器

**文件：**
- 创建：`apps/api/src/rag/index.ts`
- 创建：`apps/api/src/rag/index.test.ts`
- 修改：`apps/api/src/routes/task.ts`

**Step 1：先写失败测试**

为以下行为创建测试：
- 把网页内容索引进 `knowledge_chunks`
- 按 task id 混合检索文件和网页 chunk
- 返回按 score 降序排列的结果

建议测试形态：

```ts
expect(results[0]).toEqual(
  expect.objectContaining({
    sourceType: expect.stringMatching(/file|web/),
    content: expect.any(String),
  }),
);
```

**Step 2：运行测试，确认其先失败**

运行：`pnpm --filter @deepdelve/api test`
期望：FAIL，因为当前不存在 API 侧适配层。

**Step 3：编写最小实现**

创建 `apps/api/src/rag/index.ts`，暴露如下辅助函数：
- `indexTaskWebSource(db, taskId, source)`
- `retrieveTaskContext(db, taskId, query, topK)`

实现说明：
- 该模块应负责把 `getDb()` 与 `@deepdelve/memory` 连接起来
- 文件 chunk 的检索应通过 `task_files` 关联到文件型 `knowledge_chunks`
- 网页 chunk 的检索应读取 `knowledge_chunks` 中满足 `task_id = ? and source_type = 'web'` 的记录
- 两类来源在内存中合并并统一排序

**Step 4：把任务路由接入 `runAgent(...)`**

在 `apps/api/src/routes/task.ts` 中：
- 把 `taskId` 传入 agent 依赖层
- 提供 `indexSource` 和 `retrieveContext` 两个适配器

**Step 5：运行测试，确认通过**

运行：`pnpm --filter @deepdelve/api test`
期望：PASS。

**Step 6：提交**

```bash
git add apps/api/src/rag/index.ts apps/api/src/rag/index.test.ts apps/api/src/routes/task.ts
git commit -m "补齐API侧统一RAG适配层\n\n- 连接SQLite与内存包检索逻辑\n- 统一合并任务范围内文件与网页知识块\n- 向Agent流程注入索引与召回能力"
```

### Task 12：让追问对话复用同一条统一 RAG 检索链路

**文件：**
- 修改：`apps/api/src/routes/task.ts`
- 修改：`packages/agent-core/src/writer.ts`
- 测试：`apps/api/src/routes/task.test.ts`

**Step 1：先写失败测试**

创建一个测试：调用 `POST /api/tasks/:id/chat`，并验证：
- 助手回复不再是当前固定占位文案
- 会对该任务执行检索
- 当存在 chunk 时，响应中包含有依据的内容

建议断言：

```ts
expect(response.body.content).not.toContain("Full conversation refinement will be available soon");
expect(response.body.content).toContain("retrieved fact");
```

**Step 2：运行测试，确认其先失败**

运行：`pnpm --filter @deepdelve/api test`
期望：FAIL，因为当前 chat 仍是占位实现。

**Step 3：编写最小实现**

实现思路：
- 在 `packages/agent-core/src/writer.ts` 中新增辅助函数，例如 `writeFollowUpAnswer(...)`
- 从 `apps/api/src/rag/index.ts` 中检索任务上下文
- 把最近的任务消息和召回到的 chunk 一起放入 prompt
- 用户消息和助手消息仍按当前方式持久化

追问回答的 prompt 规则：
- 只能根据召回上下文和现有任务报告作答
- 当答案不确定时要明确说明
- 回答保持简洁，并尽可能在行文中内联引用来源标题

**Step 4：再次运行测试，确认通过**

运行：`pnpm --filter @deepdelve/api test`
期望：PASS。

**Step 5：提交**

```bash
git add apps/api/src/routes/task.ts packages/agent-core/src/writer.ts apps/api/src/routes/task.test.ts
git commit -m "让追问接口接入统一RAG检索链路\n\n- 用任务范围召回内容生成追问回复\n- 替换固定占位文案\n- 复用现有消息持久化流程"
```

### Task 13：在最终任务详情响应中暴露基于检索的来源溯源信息

**文件：**
- 修改：`apps/api/src/routes/task.ts`
- 修改：`apps/web/src/types/index.ts`
- 测试：`apps/api/src/routes/task.test.ts`

**Step 1：先写失败测试**

创建任务详情测试，验证任务响应中包含足够的来源元数据，可同时支撑文件和网页引用。

建议断言：

```ts
expect(taskDetail.sources[0]).toEqual(
  expect.objectContaining({
    title: expect.any(String),
    url: expect.any(String),
  }),
);
```

**Step 2：运行测试，确认其先失败**

运行：`pnpm --filter @deepdelve/api test`
期望：如果新的来源字段结构没有正确透传，则 FAIL。

**Step 3：编写最小实现**

确保任务响应和来源序列化结果保留：
- 文件标题
- 网页标题
- URL（如果存在）
- 从召回内容中截取的 snippet

如果需要，扩展前端共享 `Source` 类型，加入 `sourceType`。

**Step 4：再次运行测试，确认通过**

运行：`pnpm --filter @deepdelve/api test`
期望：PASS。

**Step 5：提交**

```bash
git add apps/api/src/routes/task.ts apps/web/src/types/index.ts apps/api/src/routes/task.test.ts
git commit -m "补全统一RAG来源元数据透传\n\n- 支持文件与网页来源统一展示\n- 为前端引用和排错保留来源类型信息\n- 保持任务详情接口结构清晰可追踪"
```

### Task 14：补齐 typecheck 与聚焦测试的验证覆盖

**文件：**
- 如需额外测试配置，则修改：`apps/api/package.json`
- 如需额外测试配置，则修改：`packages/memory/package.json`
- 如需额外测试配置，则修改：`packages/agent-core/package.json`
- 如需额外测试配置，则修改：`packages/tools/package.json`

**Step 1：运行 memory 包测试**

运行：`pnpm --filter @deepdelve/memory test`
期望：PASS。

**Step 2：运行 agent-core 测试**

运行：`pnpm --filter @deepdelve/agent-core test`
期望：PASS。

**Step 3：运行 tools 测试**

运行：`pnpm --filter @deepdelve/tools test`
期望：PASS。

**Step 4：运行 API 测试**

运行：`pnpm --filter @deepdelve/api test`
期望：PASS。

**Step 5：对变更涉及的包运行 typecheck**

运行：`pnpm --filter @deepdelve/memory typecheck`
期望：PASS。

运行：`pnpm --filter @deepdelve/agent-core typecheck`
期望：PASS。

运行：`pnpm --filter @deepdelve/tools typecheck`
期望：PASS。

运行：`pnpm --filter @deepdelve/api typecheck`
期望：PASS。

**Step 6：提交**

```bash
git add .
git commit -m "补齐统一RAG实现验证覆盖\n\n- 为核心包增加聚焦测试与类型检查保障\n- 确认检索链路在文件与网页场景均可运行\n- 收敛本轮实现的基础回归风险"
```

## 详细设计说明

### 检索范围

v1 中，检索必须限定在任务范围内。

这意味着：
- 文件 chunk 只有在其对应文件通过 `task_files` 映射到该任务时才会参与检索
- 网页 chunk 只有在同一个任务执行过程中抓取并以该 `task_id` 存储时才会参与检索

暂时不要跨所有历史任务做全局检索。这会显著增加质量、权限和排错复杂度。

### 排序策略

v1 中只使用 cosine similarity。

建议默认值：
- 主目标检索：`topK = 8`
- 每个子问题检索：`topK = 3`
- 追问对话检索：`topK = 6`

只有在实际测试表明噪声过高时，才考虑增加最小分数阈值。不要在没有观察结果前预设阈值。

### 来源结果整形

每一个召回结果都应包含：
- `sourceType`
- `sourceTitle`
- `sourceUrl`
- `content`
- `score`

这样可以避免在报告生成和追问 prompt 中做额外特判。

### Prompt 调整

当前 `packages/agent-core/src/writer.ts` 中的 prompt 假设输入是一个通用的收集语料。保留这个总体形态，但要确保现在的收集语料明确来自检索召回结果。

建议的召回 chunk 前导格式：

```text
[Retrieved Source 1]
Type: web
Title: Example article
URL: https://example.com
Score: 0.92
Content:
...
```

这样可以在不大幅改动 writer 接口的前提下提升 groundedness。

### 网页索引时机

网页内容应在 `fetchUrl(...)` 成功后立即索引，而不是等所有搜索都完成后再统一处理。

好处：
- 即使后续步骤失败，也不会丢失已完成的部分进度
- 可以在同一任务中逐步引入检索能力
- 更易于排查问题

### 文件索引时机

上传文件应在上传时索引，而不是在创建任务时索引。

好处：
- 重复上传的处理只做一次
- 任务创建保持轻量
- 任务与文件的关系只保留为薄薄一层关系映射

### PDF 处理建议

不要让 `.pdf` 继续维持当前这种具有误导性的支持状态。

v1 可以二选一：
- 最稳妥：在实现解析之前，明确拒绝 PDF 上传并返回清晰提示
- 可接受：引入 PDF 解析依赖，并用一个已知可机器读取的 PDF 样本进行测试

建议的 v1 选择：明确拒绝无法可靠解析的 PDF，后续在单独任务中补上解析能力。

## 风险与缓解

### 风险：随着 chunk 数量增长，SQLite 检索变慢

缓解方式：
- 检索保持任务范围内
- 限制单任务 chunk 数量
- v1 中 embedding 继续以 JSON 存储
- 后续再评估 pgvector 或独立向量数据库

### 风险：噪声网页污染检索结果

缓解方式：
- 保持 `packages/tools/src/fetch-url.ts` 中现有的内容清洗逻辑
- 切块前先标准化内容
- 插入前按 hash 去重

### 风险：追问对话超出召回上下文发生幻觉

缓解方式：
- 在 prompt 中明确禁止无依据断言
- 只提供召回上下文和最近任务消息
- 在 prompt 指令中明确要求表达不确定性

### 风险：包边界上对数据库访问职责产生混淆

缓解方式：
- 数据库连接的创建仍留在 API 包中
- memory 包只接收 db 实例，并保持对连接生命周期的纯函数式使用方式

## 测试策略

本次迭代最低要求的测试：
- `packages/memory`：chunking、重复处理、排序
- `packages/tools`：文件文本提取行为
- `packages/agent-core`：索引 hook 调用、基于检索的分析输入
- `apps/api`：schema 创建、文件上传索引、任务文件映射、任务级检索、追问生成

不要只依赖手动浏览器测试。

## 手动验证清单

自动化测试通过后，再做以下人工检查。

### 验证 API 可启动

运行：`pnpm --filter @deepdelve/api dev`
期望：API 在数据库健康检查通过后成功启动，并监听配置端口。

### 验证文件上传索引

1. 通过 UI 上传一个 `.md` 文件。
2. 使用这个文件创建一个任务。
3. 确认界面没有出现上传解析错误。
4. 确认最终报告引用了来自文件的事实。

### 验证统一检索

1. 创建一个任务，问题答案需要同时依赖上传文件中的事实和抓取网页中的事实。
2. 确认生成的报告同时包含两类来源。
3. 确认来源列表中同时出现上传文件标题和抓取 URL 标题。

### 验证追问有据可依

1. 打开已完成任务的详情页。
2. 提一个需要同时依赖“上传文件事实”和“抓取网页事实”的追问。
3. 确认回复不再是占位文案。
4. 如果语料不足，确认回复会明确表达不确定性。

## 发布说明

- 保持实现收敛在现有路由之下；v1 不需要新增前端工作流。
- 如果 embedding API 延迟成为问题，可在可行位置对文件 chunk embedding 做批处理。
- 如果网页索引导致额外延迟过高，可在后续迭代先存原始抓取文本，再异步生成 embedding。

## 最终交付清单

- `task_files` 和 `knowledge_chunks` 两张表已存在。
- 上传的文本文件会被切块并建立索引。
- 抓取的网页会在任务执行期间被切块并建立索引。
- 报告生成基于召回上下文。
- 追问对话基于召回上下文。
- 任务详情输出中仍可看到来源元数据。
- 变更涉及包的聚焦测试和 typecheck 均通过。
