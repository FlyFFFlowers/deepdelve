# Web + 文件统一 RAG 开发复盘

> 面试用技术总结：围绕一次从规划到落地的统一 RAG 改造，整理真实遇到的工程困难、判断过程、取舍和可讲述亮点。

---

## 一、项目背景

DeepDelve 是一个 AI 深度研究助手，用户可以上传本地文件，也可以让系统联网搜索并抓取网页。原始实现里，文件内容和网页内容走的是两条相对分散的链路：

- 上传文件会保存到 `files` 表，但没有统一的 chunk 索引。
- Agent 抓取网页后，会把网页正文直接拼进分析上下文。
- 追问接口还是占位实现，只会返回固定文案。
- 报告生成主要依赖原始全文注入，而不是基于任务范围内的检索召回。

这次开发目标是做一条最小但可信的统一 RAG 链路：把上传文件和网页抓取内容都标准化为 chunk，存入同一张 `knowledge_chunks` 表，并让报告生成和追问对话都基于同一套任务级检索结果。

技术栈是：

| 层 | 技术 |
|---|---|
| Monorepo | pnpm workspaces + Turborepo |
| 后端 | Express + TypeScript |
| 前端 | Next.js |
| 数据库 | SQLite + better-sqlite3 |
| Agent | 自研 planner -> search/fetch/read -> analyze -> write 流程 |
| Embedding | 兼容 OpenAI 的 embedding API，测试中使用确定性 fallback |

---

## 二、这次改造的核心变化

从架构上看，这次不是简单加一个接口，而是在现有系统里补齐一个跨层数据通路：

| 改造点 | 改造前 | 改造后 |
|---|---|---|
| 文件内容 | 保存原文，任务创建时读取 | 上传时切块、embedding、写入统一知识库 |
| 网页内容 | 抓取后直接塞进分析上下文 | 抓取后立即索引为 web chunk |
| 任务与文件关系 | 请求里传 file ids，但不持久化映射 | 新增 `task_files` 表持久化映射 |
| 报告生成 | 使用整段原文或网页正文 | 使用任务范围内召回的 chunk |
| 追问接口 | 固定占位回复 | 检索任务上下文后生成有依据回复 |
| 来源元数据 | 主要是 title/url/snippet | 增加 `sourceType`，区分 file/web |

最终新增了三层能力：

1. 存储层：`task_files`、`knowledge_chunks`
2. 共享包层：chunking、knowledge store、rag retrieval
3. API/Agent 层：上传索引、网页索引、任务级检索、追问生成

---

## 三、困难一：Monorepo 下 workspace 包新增导出后，下游测试拿到的是旧 dist

### 现象

开发过程中，已经在 `packages/memory/src/index.ts` 和 `packages/tools/src/index.ts` 新增了导出：

```ts
export { buildKnowledgeChunks, retrieveRelevantChunks } from "./rag.js";
export * from "./extract-file-text.js";
```

但在 `apps/api` 路由中按包名导入时，测试仍然报错：

```txt
@deepdelve/memory does not provide an export named 'buildKnowledgeChunks'
extractFileText is not a function
```

### 根因

这个 monorepo 里 workspace 包的 `package.json` 入口指向的是构建产物：

```json
"main": "./dist/index.js",
"types": "./dist/index.d.ts"
```

也就是说，下游 `apps/api` 在测试或运行时不一定直接读取上游包最新的 `src`，而可能解析到旧的 `dist`。如果上游包还没有重新 build，那么新增导出在下游看来就是不存在。

### 解决方式

短期开发阶段采用最小修正：在 API 层需要立刻使用新增能力的地方，直接从源码路径导入：

```ts
import { buildKnowledgeChunks } from "../../../../packages/memory/src/rag.js";
import { extractFileText } from "../../../../packages/tools/src/extract-file-text.js";
```

同时把这个约束写入 `AGENTS.md`，避免后续继续踩坑。

### 面试可讲点

- 我没有把它当成普通的 TypeScript 导出错误，而是追到 package entry 与 workspace 解析方式。
- 这是典型的 monorepo 问题：源码改了不代表下游运行时一定读到源码。
- 我做了短期与长期两层处理：短期源码路径绕过旧产物，长期把规则沉淀到项目开发约束里。

---

## 四、困难二：RAG 存储放在 memory 包，但数据库连接生命周期属于 API 包

### 现象

统一 RAG 的逻辑天然涉及数据库写入和查询，但仓库里已经有明确职责边界：

- `apps/api` 负责创建 SQLite 连接和维护 schema。
- `packages/memory` 应该提供 chunking、indexing、retrieval 辅助能力。
- 共享包不应该自己创建数据库连接，否则会让连接生命周期和测试隔离变复杂。

### 设计取舍

最终采用的边界是：

```ts
insertKnowledgeChunks(db, chunks)
listKnowledgeChunksByTask(db, taskId)
retrieveRelevantChunks({ db, taskId, query, topK, embed })
```

也就是 memory 包只接收 `better-sqlite3` 的 db 实例，不关心这个连接从哪里来、什么时候关闭。

### 解决方式

在 `packages/memory` 中新增：

- `chunking.ts`：文本归一化和确定性切块
- `knowledge-store.ts`：SQLite chunk 插入、查询、删除
- `rag.ts`：embedding 编排、cosine similarity 排序、召回结果整形

API 层再新增适配器：

- `indexTaskWebSource(...)`
- `retrieveTaskContext(...)`

这个适配器负责把 API 的 `getDb()`、任务 id、文件映射关系和 memory 包能力连接起来。

### 面试可讲点

- 我没有把所有逻辑都堆进路由，也没有让共享包反向拥有数据库连接。
- 通过“API 管连接，memory 管纯能力”的边界，让测试可以直接用 `new Database(":memory:")`。
- 这让 RAG 能力后续可以被别的 API 路由复用，而不会绑定到某个 Express handler。

---

## 五、困难三：文件 chunk 与网页 chunk 的任务范围不同

### 现象

统一 RAG 表里同时存两类内容：

- 上传文件 chunk
- 抓取网页 chunk

但两者的任务归属模型不一样。

文件是在上传时索引的，当时还没有任务 id，所以它的 `task_id` 应该是 `NULL`。网页是在 Agent 执行任务期间抓取的，所以它天然属于某个任务，应直接带 `task_id`。

### 难点

检索时必须限定在任务范围内，但不能简单写：

```sql
WHERE task_id = ?
```

因为这样会漏掉文件 chunk。文件 chunk 需要通过 `task_files` 表关联：

```txt
task_id -> task_files -> file_id -> knowledge_chunks.file_id
```

### 解决方式

新增 `task_files` 表，创建任务时持久化任务与文件的映射关系。检索时采用混合策略：

- web chunk：读取 `knowledge_chunks.task_id = ? AND source_type = 'web'`
- file chunk：读取 `task_files` 对应的 file ids，再筛选 `knowledge_chunks.source_type = 'file'`
- 两类结果统一计算相似度，按 score 降序合并

### 中间踩坑

一开始为了复用 `retrieveRelevantChunks`，曾尝试把 file chunks 临时写回 SQLite，伪造成某个任务的 chunk。但这样会触发主键唯一冲突：

```txt
UNIQUE constraint failed: knowledge_chunks.id
```

最终改成纯内存合并排序，不再写临时数据。

### 面试可讲点

- RAG 检索不是只做向量相似度，还要先把权限和任务范围建模清楚。
- 文件和网页的生命周期不同，所以不能强行用同一个 `task_id` 规则处理。
- 我在实现中及时发现“为了复用函数而污染持久化表”的问题，并改成无副作用的内存排序。

---

## 六、困难四：PDF 支持不能继续伪装成可用

### 现象

上传路由原来允许 `.pdf`、`.md`、`.txt`、`.markdown`，但读取内容时直接：

```ts
fs.readFileSync(req.file.path, "utf-8")
```

这对 Markdown 和纯文本可以工作，但对 PDF 会得到无意义的二进制乱码。更糟的是，它不会明显失败，可能会把垃圾内容索引进知识库。

### 解决方式

新增 `packages/tools/src/extract-file-text.ts`，把文件文本提取收敛成一个明确入口：

- `.txt`、`.md`、`.markdown`：按 UTF-8 文本读取
- `.pdf`：明确返回错误，提示当前还不支持可靠解析
- 其他类型：明确拒绝

上传路由中如果提取失败，直接返回 `400`，不再继续写入错误索引。

### 面试可讲点

- 我没有为了“看起来支持更多格式”而默默接受 PDF。
- 在 RAG 系统里，脏数据进入索引比请求失败更危险。
- 这里体现的是 AI 应用里的数据质量意识：宁可早失败，也不要把不可解释的内容写进检索层。

---

## 七、困难五：Embedding 测试不能依赖真实外部 API

### 现象

RAG 检索需要 embedding，但自动化测试不能依赖真实 OpenAI 兼容 API：

- CI 或本地可能没有 API key
- 网络调用会让测试慢且不稳定
- 真实 embedding 返回值不适合做精确断言

### 解决方式

核心函数都支持注入 `embed`：

```ts
retrieveRelevantChunks({ db, taskId, query, topK, embed })
indexTaskWebSource(db, taskId, source, embed)
```

测试中传入固定函数：

```ts
async () => [1, 0]
```

对于运行时没有 API key 的情况，提供确定性 fallback embedding，保证本地开发和测试仍然可跑。

### 后续修正

API 适配层一开始复用了 memory 包里的默认 embedding，而 memory 默认 embedding 会去读取 `@deepdelve/agent-core` 的配置。路由测试里 mock 了 `@deepdelve/agent-core`，导致报错：

```txt
No "getApiKey" export is defined on the "@deepdelve/agent-core" mock
```

最终在 API 适配层也增加本地 fallback embed，避免测试隐式依赖 agent-core 的真实导出。

### 面试可讲点

- 对 AI 系统做测试时，外部模型调用必须可注入、可替换、可确定。
- 我没有让测试依赖真实 embedding，而是把 embedding 抽成依赖参数。
- 这让相似度排序、任务范围过滤、混合来源召回都能做稳定单元测试。

---

## 八、困难六：Agent 主循环要改为检索上下文，但不能破坏现有搜索和来源行为

### 现象

原来的 Agent 流程里，抓取到网页后会直接：

```ts
ctx.collectedContent.push(`Source: ${title}\n${content.slice(0, 3000)}`)
```

上传文件也会被整段读取后塞进 `ctx.collectedContent`。

这会带来几个问题：

- 长文档容易挤占上下文窗口
- 不相关内容会进入分析阶段
- 文件和网页没有统一检索机制
- 后续追问无法复用同一条链路

### 解决方式

在 `AgentDependencies` 中加入两个可选 hook：

```ts
indexSource?: (...) => Promise<void>
retrieveContext?: (...) => Promise<RetrievedContextChunk[]>
```

然后调整 `runAgent(...)`：

- 网页抓取成功后立即调用 `indexSource(...)`
- 不再把网页全文直接加入 `collectedContent`
- 不再把上传文件全文直接加入 `collectedContent`
- 分析前调用 `retrieveContext({ taskId, query: goal, topK: 8 })`
- 用召回 chunk 构建分析输入

### 为什么要保留 sources 行为

虽然分析输入改成了 retrieved chunks，但 `ctx.sources` 仍然保留现有网页和文件来源。这样可以减少前端和报告展示层的破坏性变化。

### 面试可讲点

- 我没有重写整个 Agent，而是在依赖层增加 hook，让主流程逐步接入统一 RAG。
- 这是对既有系统做演进式改造，而不是推倒重来。
- 同时通过测试验证：`analyze(...)` 收到的是 retrieved chunk，而不是完整 source dump。

---

## 九、困难七：追问接口从占位回复变成 grounded answer

### 现象

追问接口原来只是写入用户消息，然后返回固定文案：

```txt
I understand your follow-up question. Full conversation refinement will be available soon.
```

这和统一 RAG 的目标不一致，因为追问也应该基于同一套任务范围检索结果。

### 解决方式

新增 `writeFollowUpAnswer(...)`：

输入包括：

- 用户追问
- 当前任务报告
- 最近任务消息
- 检索召回的 chunk

prompt 规则是：

- 只能根据任务报告、召回上下文和最近消息回答
- 不确定时明确说明
- 尽量在回答中内联引用来源标题
- 回答保持简洁

路由层改为：

1. 保存用户消息
2. 调用 `retrieveTaskContext(...)`
3. 调用 `writeFollowUpAnswer(...)`
4. 保存助手消息
5. 返回助手回复

### 面试可讲点

- 我把报告生成和追问对话统一到同一条检索链路，而不是给 chat 单独做一套逻辑。
- 这降低了系统行为分叉，也更容易解释回答依据。
- 追问接口从“形式上可用”变成了“基于任务上下文有依据地回答”。

---

## 十、困难八：测试从零补齐，需要覆盖跨层行为而不是只测函数

### 现状

仓库原本几乎没有已提交的 `*.test.ts` 文件。这次改造涉及数据库 schema、共享包函数、上传路由、任务路由和 Agent 主流程，如果只靠手测，很容易漏掉跨层问题。

### 补的测试类型

| 测试文件 | 覆盖点 |
|---|---|
| `apps/api/src/db/database.test.ts` | schema 是否创建 `task_files` 和 `knowledge_chunks` |
| `packages/memory/src/chunking.test.ts` | 切块、overlap、空内容、确定性 |
| `packages/memory/src/knowledge-store.test.ts` | 插入、查询、去重、删除 |
| `packages/memory/src/rag.test.ts` | cosine similarity 排序、任务范围检索 |
| `packages/tools/src/extract-file-text.test.ts` | 文本提取与 PDF 拒绝 |
| `apps/api/src/routes/file.test.ts` | 上传文件后自动写入 knowledge chunks |
| `apps/api/src/routes/task.test.ts` | task_files、chat RAG、source metadata |
| `apps/api/src/rag/index.test.ts` | API RAG 适配层的混合检索 |
| `packages/agent-core/src/loop.test.ts` | 网页索引 hook、分析输入使用 retrieved chunks |

### 测试中遇到的问题

1. `better-sqlite3` 在 `packages/memory` 中没有声明依赖，测试无法加载。
2. Express 路由测试需要补 `supertest`。
3. 测试隔离需要每个用例使用临时目录和独立 `DB_PATH`。
4. ESM mock 下，需要注意 `vi.resetModules()` 和 mock 导出完整性。
5. chat 路由改成异步后，必须确保 handler 本身是 `async`。

### 面试可讲点

- 我不是只测纯函数，而是补了路由级和 Agent 流程级测试。
- 这次测试先红后绿，能证明每个行为确实是这次实现引入的。
- 通过测试暴露了真实工程问题，比如包依赖缺失、mock 破坏默认 embedding、SQLite 唯一键冲突。

---

## 十一、一次比较完整的问题处理链路

这次开发里有一个典型的处理链路，可以在面试中重点讲：

1. 先按计划写失败测试，确认当前行为确实缺失。
2. 实现最小能力，让测试从红变绿。
3. 遇到 workspace 导出问题后，没有盲目改业务逻辑，而是定位到包入口和 dist 产物。
4. 遇到 SQLite 唯一键冲突后，没有放宽约束，而是意识到“临时数据不该写入持久表”，改成内存合并排序。
5. 遇到 embedding 外部依赖后，把模型调用抽象成可注入函数，用 deterministic fallback 保证测试稳定。
6. 最后把经验沉淀到 `AGENTS.md`，让后续开发不重复踩坑。

这体现了一个比较完整的工程闭环：

```txt
需求拆解 -> 失败测试 -> 最小实现 -> 发现系统约束 -> 修正边界 -> 验证通过 -> 文档沉淀
```

---

## 十二、面试可讲的一句话版本

这次我做的是一个 AI 研究助手的统一 RAG 改造。原来上传文件和网页抓取是两套分散链路，报告生成会直接注入整段原文，追问接口还是占位回复。我在不引入外部向量数据库的前提下，用 SQLite 新增统一 chunk 存储，给文件和网页都建立 embedding 索引，并把 Agent 报告生成和追问对话都接到同一套任务级检索链路上。过程中主要难点不是单个算法，而是 monorepo 包解析、SQLite 数据建模、任务范围检索、embedding 可测试性、以及在不重写 Agent 的情况下演进式接入 RAG。

---

## 十三、面试展开版回答

如果面试官问“这个项目里你遇到过什么比较复杂的问题”，可以这样回答：

> 我最近做过一次统一 RAG 改造。这个项目是 pnpm workspace 的 monorepo，后端是 Express + SQLite，Agent 会同时处理上传文件和网页搜索结果。原来的问题是文件、网页、追问三条链路没有统一起来：文件只保存原文，网页抓取后直接塞进 prompt，追问接口只是固定回复。
>
> 我先补了数据模型，新建 `task_files` 和 `knowledge_chunks`，把文件 chunk 和网页 chunk 放进同一张表。但这里有个细节：文件是在上传时索引的，还没有任务 id；网页是在任务执行时抓取的，有明确 task id。所以检索时不能只按 `task_id` 查，而要通过 `task_files` 把当前任务关联的文件 chunk 合进来，再和网页 chunk 一起按 cosine similarity 排序。
>
> 开发过程中还遇到 monorepo 的包解析问题。共享包新增导出后，下游 API 测试并没有读到最新源码，而是解析到了旧的 `dist`。我定位到是 package entry 指向构建产物导致的，短期用源码路径导入绕过，长期把这个约束写进 `AGENTS.md`。
>
> 另一个比较关键的点是测试。RAG 依赖 embedding，但测试不能依赖真实外部 API，所以我把 embedding 做成可注入函数，测试中用固定向量，同时提供本地 fallback。这样我可以稳定测试 chunk 排序、任务范围过滤、文件和网页混合召回。
>
> 最后我没有重写整个 Agent，而是在 `AgentDependencies` 里加了 `indexSource` 和 `retrieveContext` 两个 hook。网页抓取成功后立即索引，分析前统一检索 top-k chunk，再把这些 chunk 格式化后交给 writer。追问接口也复用同一条检索链路，从占位回复变成基于任务报告和召回上下文生成答案。

---

## 十四、可以强调的能力点

| 能力维度 | 体现 |
|---|---|
| 架构演进 | 在不推翻现有 Agent 流程的情况下，通过 hook 接入统一 RAG |
| 数据建模 | 区分文件 chunk 和网页 chunk 的生命周期，用 `task_files` 建模任务范围 |
| 工程边界 | API 管数据库连接，memory 包只提供纯能力函数 |
| 测试设计 | 使用失败测试驱动，覆盖 schema、共享包、路由、Agent 主流程 |
| AI 工程意识 | 避免整段原文注入，改用检索 chunk 降低噪声和上下文浪费 |
| 质量意识 | PDF 不可靠时明确拒绝，避免垃圾内容进入索引 |
| Monorepo 经验 | 识别 workspace 包源码和 dist 产物解析不一致的问题 |
| 调试能力 | 从导出错误、唯一键冲突、mock 失效、测试超时中逐层定位根因 |

---

## 十五、后续还可以继续优化的点

这次实现是 v1，目标是最小但可用。后续可以继续优化：

1. 增加真正的 PDF 文本解析，替代当前的明确拒绝策略。
2. 对文件上传时的 embedding 做批处理，减少 API 调用延迟。
3. 给 SQLite 中的 embedding 检索增加更高效的索引或迁移到向量数据库。
4. 增加 reranker，降低网页噪声对最终回答的影响。
5. 把源码路径导入逐步替换为稳定的 workspace build 流程。
6. 增加来源引用在最终报告中的结构化展示。

---

## 十六、最终总结

这次开发的难点不在“写一个 chunk 函数”或者“调一个 embedding API”，而在于把 RAG 作为一条跨层工程链路落进已有系统：

- 数据库 schema 要能表达任务、文件、网页和 chunk 的关系。
- 共享包要提供可复用能力，但不能越界管理数据库连接。
- Agent 流程要改为检索驱动，但不能破坏原来的搜索和来源展示。
- 追问对话要复用同一套检索链路，而不是另起炉灶。
- 测试必须可确定，不能依赖真实模型服务。
- Monorepo 的构建产物和源码解析差异必须被识别和沉淀。

这是一类比较典型的 AI 应用工程问题：表面上是 RAG，实际上考验的是数据建模、系统边界、可测试性和渐进式重构能力。
