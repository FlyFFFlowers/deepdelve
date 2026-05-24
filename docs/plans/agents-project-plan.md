# Agents 项目计划书

---

## 1. 项目定位

### 1.1 一句话描述

**本地文件 + 网页资料的研究型 Agent**——用户输入研究问题，Agent 自动搜索、整理、生成带来源引用的结构化报告。

### 1.2 目标用户

- 需要快速调研某个主题的开发者
- 需要整理资料、写周报的知识工作者
- 想体验 AI Agent 能力的早期用户

### 1.3 核心价值

```
传统方式：打开搜索引擎 → 看 10 个网页 → 手动整理笔记 → 写报告（30-60 分钟）
Agent 方式：输入问题 → 5 分钟后拿到结构化报告（带来源）
```

---

## 2. 产品功能

### 2.1 MVP 功能清单

| 编号 | 功能 | 优先级 | 说明 |
|------|------|--------|------|
| F1 | 文本对话交互 | P0 | 用户输入问题，Agent 输出回答 |
| F2 | 网页搜索 | P0 | 根据用户问题搜索相关网页 |
| F3 | 网页内容抓取 | P0 | 自动抓取搜索结果中的网页内容 |
| F4 | 文件上传与解析 | P0 | 支持 PDF、Markdown、TXT 上传 |
| F5 | 报告生成 | P0 | 将分析结果输出为结构化 Markdown 报告 |
| F6 | 来源引用 | P0 | 报告中附带所有信息来源的 URL |
| F7 | 追问与对话记忆 | P1 | 支持在同一个任务中继续追问 |
| F8 | 报告导出 | P1 | 导出为 Markdown 文件或 PDF |
| F9 | 任务历史 | P1 | 查看过往的任务和报告 |
| F10 | 用量统计 | P2 | 显示 token 消耗、调用次数 |

### 2.2 典型用户流程

```
用户打开页面
  │
  ├─→ 新建任务：输入研究问题（如"分析 AI coding agent 市场机会"）
  │     │
  │     ├─→ [可选] 上传参考文件（PDF / Markdown）
  │     │
  │     ├─→ Agent 开始执行：
  │     │     1. 拆解任务为子问题
  │     │     2. 搜索网页
  │     │     3. 抓取网页内容
  │     │     4. 读取上传文件
  │     │     5. 综合分析
  │     │     6. 生成报告
  │     │
  │     └─→ 展示报告（Markdown 渲染 + 来源链接）
  │
  ├─→ 追问：在报告下方继续提问
  │
  └─→ 导出 / 分享报告
```

---

## 3. 系统架构

### 3.1 架构图

```
┌─────────────────────────────────────────────────────────┐
│                      前端 (Web UI)                        │
│           Next.js + React + Tailwind CSS                  │
│                                                           │
│  ┌─────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  │
│  │ 任务输入 │  │ 实时进度 │  │ 报告展示 │  │ 追问面板 │  │
│  └─────────┘  └──────────┘  └──────────┘  └──────────┘  │
└──────────────────────┬──────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────┐
│                    后端 API (Node.js)                      │
│                                                           │
│  ┌─────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  │
│  │ 路由层   │  │ 认证层   │  │ 限流层   │  │ 日志层   │  │
│  └─────────┘  └──────────┘  └──────────┘  └──────────┘  │
└──────────────────────┬──────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────┐
│                   Agent 核心                              │
│                                                           │
│  ┌─────────────────────────────────────────────────┐    │
│  │                  Agent Loop                       │    │
│  │                                                   │    │
│  │   User Goal                                       │    │
│  │      │                                            │    │
│  │      ▼                                            │    │
│  │   Planner ───→ 拆解任务为子步骤                    │    │
│  │      │                                            │    │
│  │      ▼                                            │    │
│  │   ┌─────────────────────────────┐                │    │
│  │   │       Tool Router           │                │    │
│  │   │                             │                │    │
│  │   │  ┌───────┐ ┌───────┐ ┌────┐│                │    │
│  │   │  │Search │ │Fetch  │ │Read││ ...            │    │
│  │   │  │Tool   │ │URL    │ │File││                │    │
│  │   │  └───────┘ └───────┘ └────┘│                │    │
│  │   └─────────────────────────────┘                │    │
│  │      │                                            │    │
│  │      ▼                                            │    │
│  │   Writer ───→ 基于收集的信息生成最终报告           │    │
│  │                                                   │    │
│  └─────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────┐
│                   基础设施                                │
│                                                           │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐   │
│  │ LLM API  │ │ 向量存储  │ │ 数据库   │ │ 文件存储  │   │
│  │ OpenAI/  │ │ SQLite   │ │ SQLite   │ │ 本地磁盘  │   │
│  │ Anthropic│ │ +embed   │ │          │ │          │   │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘   │
└─────────────────────────────────────────────────────────┘
```

### 3.2 核心模块说明

| 模块 | 职责 | 技术选型 |
|------|------|----------|
| Web UI | 用户交互界面 | Next.js 14 + React 18 + Tailwind CSS |
| API Server | REST API 和 WebSocket | Node.js + Express / Hono |
| Agent Core | Agent 推理循环 | TypeScript，自研轻量 loop |
| Planner | 任务拆解 | LLM prompt + JSON 输出 |
| Tool Router | 工具选择与执行 | 函数调用 + 白名单 |
| Tools | 具体工具实现 | TypeScript 模块 |
| Memory | 对话记忆和知识检索 | 短期：对话历史；长期：向量检索 |
| Writer | 报告生成 | LLM prompt + Markdown 模板 |

---

## 4. 技术栈详情

### 4.1 前端

```yaml
框架: Next.js 14 (App Router)
语言: TypeScript
样式: Tailwind CSS + shadcn/ui
状态管理: React Context + useReducer
Markdown 渲染: react-markdown + remark-gfm
代码高亮: rehype-highlight
HTTP 客户端: fetch + Server Actions
实时通信: Server-Sent Events (SSE)
```

### 4.2 后端

```yaml
运行时: Node.js 20+
框架: Express.js（初期）/ Hono（轻量）
语言: TypeScript
验证: Zod
ORM: Drizzle（轻量 SQL ORM）
数据库: SQLite（初期）/ Postgres + pgvector（后期）
文件上传: multer
日志: pino
```

### 4.3 Agent 层

```yaml
LLM 接口: OpenAI SDK（兼容多 provider）
模型选择:
  - 推理/规划: Claude 3.5 Sonnet / GPT-4o
  - 摘要: Claude 3 Haiku / GPT-4o-mini
Embedding: text-embedding-3-small
向量存储: SQLite + 本地向量（初期）
搜索 API: Tavily / SerpAPI / Brave Search
```

### 4.4 开发工具

```yaml
包管理: pnpm
Monorepo: Turborepo
代码规范: ESLint + Prettier
类型检查: TypeScript strict mode
测试: Vitest（单元）+ Playwright（E2E）
版本控制: Git
```

---

## 5. 项目目录结构

```
deepdelve/
├── apps/
│   ├── web/                          # 前端 Next.js 应用
│   │   ├── src/
│   │   │   ├── app/                  # App Router 页面
│   │   │   │   ├── layout.tsx        # 根布局
│   │   │   │   ├── page.tsx          # 首页（新建任务）
│   │   │   │   ├── task/
│   │   │   │   │   └── [id]/
│   │   │   │   │       └── page.tsx  # 任务详情页（报告展示）
│   │   │   │   └── history/
│   │   │   │       └── page.tsx      # 历史任务列表
│   │   │   ├── components/
│   │   │   │   ├── ui/               # shadcn/ui 组件
│   │   │   │   ├── chat/             # 对话相关组件
│   │   │   │   │   ├── ChatInput.tsx
│   │   │   │   │   ├── ChatMessage.tsx
│   │   │   │   │   └── ProgressBar.tsx
│   │   │   │   ├── report/           # 报告相关组件
│   │   │   │   │   ├── ReportView.tsx
│   │   │   │   │   ├── SourceList.tsx
│   │   │   │   │   └── ExportButton.tsx
│   │   │   │   └── file/             # 文件上传组件
│   │   │   │       └── FileUpload.tsx
│   │   │   ├── hooks/                # 自定义 Hooks
│   │   │   ├── lib/                  # 工具函数
│   │   │   └── types/                # 类型定义
│   │   ├── public/
│   │   ├── next.config.js
│   │   ├── tailwind.config.ts
│   │   ├── tsconfig.json
│   │   └── package.json
│   │
│   └── api/                          # 后端 API 应用
│       ├── src/
│       │   ├── index.ts              # 入口
│       │   ├── routes/               # API 路由
│       │   │   ├── task.ts           # 任务相关接口
│       │   │   ├── file.ts           # 文件上传接口
│       │   │   └── health.ts         # 健康检查
│       │   ├── middleware/           # 中间件
│       │   │   ├── auth.ts
│       │   │   ├── rateLimiter.ts
│       │   │   └── errorHandler.ts
│       │   ├── db/                   # 数据库
│       │   │   ├── schema.ts         # Drizzle schema
│       │   │   └── migrations/
│       │   └── services/             # 业务服务
│       │       └── taskService.ts
│       ├── tsconfig.json
│       └── package.json
│
├── packages/
│   ├── agent-core/                   # Agent 核心逻辑
│   │   ├── src/
│   │   │   ├── index.ts              # 导出入口
│   │   │   ├── loop.ts               # Agent 主循环
│   │   │   ├── planner.ts            # 任务规划器
│   │   │   ├── tool-router.ts        # 工具路由器
│   │   │   ├── writer.ts             # 报告生成器
│   │   │   ├── types.ts              # 核心类型定义
│   │   │   └── config.ts             # Agent 配置
│   │   ├── tsconfig.json
│   │   └── package.json
│   │
│   ├── tools/                        # 工具实现
│   │   ├── src/
│   │   │   ├── index.ts              # 工具注册与导出
│   │   │   ├── base-tool.ts          # 工具基类
│   │   │   ├── web-search.ts         # 网页搜索
│   │   │   ├── fetch-url.ts          # 网页抓取
│   │   │   ├── read-file.ts          # 文件读取
│   │   │   └── types.ts
│   │   ├── tsconfig.json
│   │   └── package.json
│   │
│   ├── memory/                       # 记忆与检索
│   │   ├── src/
│   │   │   ├── index.ts
│   │   │   ├── conversation.ts       # 对话历史管理
│   │   │   ├── embeddings.ts         # 向量嵌入
│   │   │   ├── vector-store.ts       # 向量存储
│   │   │   └── types.ts
│   │   ├── tsconfig.json
│   │   └── package.json
│   │
│   └── prompts/                      # Prompt 模板
│       ├── src/
│       │   ├── index.ts
│       │   ├── planner.ts            # 规划 prompt
│       │   ├── writer.ts             # 写作 prompt
│       │   └── summarizer.ts         # 摘要 prompt
│       ├── tsconfig.json
│       └── package.json
│
├── data/
│   └── uploads/                      # 用户上传文件
│
├── docs/
│   ├── architecture.md               # 架构文档
│   ├── api.md                        # API 文档
│   └── plans/                        # 迭代计划
│
├── turbo.json                        # Turborepo 配置
├── pnpm-workspace.yaml               # pnpm workspace
├── package.json                      # 根 package.json
├── tsconfig.base.json                # 基础 TS 配置
├── .eslintrc.js
├── .prettierrc
└── .gitignore
```

---

## 6. 数据模型

### 6.1 数据库表设计

```sql
-- 任务表
CREATE TABLE tasks (
  id            TEXT PRIMARY KEY,       -- UUID
  title         TEXT NOT NULL,          -- 任务标题（从问题中提取）
  question      TEXT NOT NULL,          -- 用户原始问题
  status        TEXT NOT NULL DEFAULT 'pending',
                -- pending | planning | searching | analyzing | writing | done | failed
  report        TEXT,                   -- 最终报告 Markdown
  sources       TEXT,                   -- JSON: 来源列表
  token_usage   INTEGER DEFAULT 0,      -- Token 消耗
  tool_calls    INTEGER DEFAULT 0,      -- 工具调用次数
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

-- 执行步骤表（Agent 每一步的详细记录）
CREATE TABLE steps (
  id            TEXT PRIMARY KEY,
  task_id       TEXT NOT NULL REFERENCES tasks(id),
  step_index    INTEGER NOT NULL,       -- 步骤序号
  type          TEXT NOT NULL,          -- plan | tool_call | write | error
  input         TEXT,                   -- 步骤输入（JSON）
  output        TEXT,                   -- 步骤输出（JSON）
  tool_name     TEXT,                   -- 工具名称（如果是 tool_call）
  tool_args     TEXT,                   -- 工具参数（JSON）
  tool_result   TEXT,                   -- 工具返回结果
  tokens        INTEGER DEFAULT 0,      -- 本步骤消耗 token
  duration_ms   INTEGER,                -- 本步骤耗时（毫秒）
  created_at    TEXT NOT NULL
);

-- 对话消息表（追问）
CREATE TABLE messages (
  id            TEXT PRIMARY KEY,
  task_id       TEXT NOT NULL REFERENCES tasks(id),
  role          TEXT NOT NULL,          -- user | assistant
  content       TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

-- 上传文件表
CREATE TABLE files (
  id            TEXT PRIMARY KEY,
  task_id       TEXT REFERENCES tasks(id),
  filename      TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type     TEXT NOT NULL,
  size          INTEGER NOT NULL,
  path          TEXT NOT NULL,
  content_text  TEXT,                   -- 解析后的文本内容
  chunks        TEXT,                   -- JSON: chunk 列表（用于 RAG）
  created_at    TEXT NOT NULL
);
```

### 6.2 核心类型定义

```typescript
// packages/agent-core/src/types.ts

// 任务状态
type TaskStatus =
  | "pending"
  | "planning"
  | "searching"
  | "analyzing"
  | "writing"
  | "done"
  | "failed";

// Agent 步骤
interface AgentStep {
  type: "plan" | "tool_call" | "write" | "error";
  thought?: string;        // 模型推理内容
  toolCall?: {
    name: string;
    args: Record<string, unknown>;
  };
  toolResult?: string;
  content?: string;        // 写作输出或错误信息
}

// 来源引用
interface Source {
  title: string;
  url: string;
  snippet?: string;
  relevance?: number;
}

// 研究报告
interface ResearchReport {
  title: string;
  summary: string;
  sections: ReportSection[];
  sources: Source[];
  generatedAt: string;
  tokenUsage: number;
}

interface ReportSection {
  heading: string;
  content: string;
  sources: Source[];  // 本节引用的来源
}

// 工具定义
interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;  // JSON Schema
  execute: (args: Record<string, unknown>) => Promise<ToolResult>;
}

interface ToolResult {
  success: boolean;
  data: string;
  error?: string;
}
```

---

## 7. Agent 核心流程

### 7.1 主循环伪代码

```typescript
// packages/agent-core/src/loop.ts

async function runAgent(goal: string, files?: UploadedFile[]): Promise<ResearchReport> {
  // 初始化
  const memory = new ConversationMemory();
  const sources: Source[] = [];
  let stepCount = 0;
  const MAX_STEPS = 15;

  // Step 1: 规划
  const { subQuestions, searchQueries } = await planner.plan(goal, files);
  memory.addPlan(subQuestions);

  // Step 2: 搜索与收集
  for (const query of searchQueries) {
    if (stepCount >= MAX_STEPS) break;

    // 搜索网页
    const searchResults = await tools.webSearch(query);

    // 抓取前 3 个结果
    for (const result of searchResults.slice(0, 3)) {
      if (stepCount >= MAX_STEPS) break;
      const content = await tools.fetchUrl(result.url);
      memory.addSource({ title: result.title, url: result.url, content });
      sources.push({ title: result.title, url: result.url, snippet: content.slice(0, 200) });
      stepCount++;
    }
  }

  // Step 3: 读取上传文件
  if (files) {
    for (const file of files) {
      const content = await tools.readFile(file.path);
      memory.addSource({ title: file.originalName, url: "", content });
      sources.push({ title: file.originalName, url: "", snippet: "" });
    }
  }

  // Step 4: 分析（如果需要）
  // 对收集到的信息进行分问题分析
  const analyzedSections = await writer.analyze(goal, subQuestions, memory.getContext());

  // Step 5: 生成报告
  const report = await writer.writeReport(goal, analyzedSections, sources);

  return report;
}
```

### 7.2 关键约束

```typescript
// Agent 安全约束
const CONSTRAINTS = {
  maxSteps: 15,              // 最大执行步数
  maxTokensPerStep: 8000,    // 每步最大 token
  maxTotalTokens: 100000,    // 总 token 上限
  maxSearchResults: 5,       // 每次搜索最多抓取网页数
  maxFileSizeMB: 10,         // 单文件最大大小
  maxConcurrentRequests: 3,  // 最大并发请求
  timeoutPerStep: 30000,     // 每步超时（毫秒）
  retryCount: 2,             // 失败重试次数
};
```

---

## 8. 四周实施路线图

### 第 1 周：基础搭建 + 聊天对话

**目标**：跑通前后端，实现基础对话功能。

| 天数 | 任务 | 产出 |
|------|------|------|
| Day 1 | 初始化 Monorepo，配置 Turborepo + pnpm | 项目骨架 |
| Day 2 | 搭建前端框架（Next.js + Tailwind + shadcn/ui） | 基础 UI |
| Day 3 | 实现聊天界面（ChatInput + ChatMessage） | 可对话 |
| Day 4 | 搭建后端 API（Express + TypeScript） | API 可用 |
| Day 5 | 接 LLM API，实现基础对话 | 能聊天 |
| Day 6 | 实现 SSE 流式输出 | 打字机效果 |
| Day 7 | 联调前后端，写基础测试 | 可演示 |

**验证标准**：用户在网页输入问题，Agent 返回回答，有流式输出效果。

---

### 第 2 周：工具系统 + 搜索能力

**目标**：Agent 能搜索网页并基于搜索结果回答。

| 天数 | 任务 | 产出 |
|------|------|------|
| Day 1 | 实现 Tool 基类和 Tool Router | 工具框架 |
| Day 2 | 实现 web_search 工具（接搜索 API） | 能搜索 |
| Day 3 | 实现 fetch_url 工具（抓取网页内容） | 能抓取 |
| Day 4 | 实现文件上传 + read_file 工具 | 能读文件 |
| Day 5 | 实现 Agent Loop 主循环 | 核心 loop |
| Day 6 | 实现 Planner 任务规划器 | 能拆解任务 |
| Day 7 | 联调测试端到端流程 | 完整 demo |

**验证标准**：输入研究问题 → Agent 自动搜索网页 → 抓取内容 → 整理回答。

---

### 第 3 周：报告生成 + 来源引用

**目标**：Agent 能生成结构化报告，附带来源引用。

| 天数 | 任务 | 产出 |
|------|------|------|
| Day 1 | 实现报告模板和 Writer 模块 | 报告框架 |
| Day 2 | 实现结构化报告生成（分章节） | 章节化输出 |
| Day 3 | 实现来源引用追踪 | 来源链接 |
| Day 4 | 实现 Markdown 渲染展示 | 好看的报告 |
| Day 5 | 实现追问功能 + 对话记忆 | 可追问 |
| Day 6 | 实现任务详情页和历史页 | 完整页面 |
| Day 7 | UI 打磨 + 整体测试 | 可用的产品 |

**验证标准**：输入问题 → 拿到完整报告（含来源）→ 可追问 → 可查看历史。

---

### 第 4 周：产品化

**目标**：变成一个可以给别人试用的小产品。

| 天数 | 任务 | 产出 |
|------|------|------|
| Day 1 | 报告导出 Markdown | 导出功能 |
| Day 2 | 错误处理与降级策略 | 稳定性 |
| Day 3 | Token 用量统计展示 | 成本可见 |
| Day 4 | 简单登录（可选） | 多用户 |
| Day 5 | 集成测试 + E2E 测试 | 质量保障 |
| Day 6 | 部署到 Vercel / Railway | 线上可用 |
| Day 7 | 写 README + 录 demo | 可以分享 |

---

## 9. API 设计

### 9.1 接口列表

```
POST   /api/tasks             创建研究任务
GET    /api/tasks/:id          获取任务详情（含报告）
GET    /api/tasks             获取任务列表（历史）
GET    /api/tasks/:id/stream  SSE 流式获取执行进度
POST   /api/tasks/:id/chat    发送追问消息
POST   /api/files/upload      上传文件
GET    /api/files/:id          获取文件信息
DELETE /api/tasks/:id          删除任务
GET    /api/health            健康检查
```

### 9.2 关键接口示例

**创建任务**

```http
POST /api/tasks
Content-Type: application/json

{
  "question": "分析 AI coding agent 的市场机会",
  "files": ["file_id_1", "file_id_2"]  // 可选
}
```

**响应**

```json
{
  "id": "task_abc123",
  "status": "planning",
  "title": "AI Coding Agent 市场机会分析",
  "createdAt": "2026-05-18T10:00:00Z"
}
```

**SSE 进度推送**

```http
GET /api/tasks/task_abc123/stream
```

```
event: status
data: {"status": "searching", "message": "正在搜索相关信息..."}

event: step
data: {"type": "tool_call", "tool": "web_search", "args": {"query": "AI coding agent market 2025"}}

event: step
data: {"type": "tool_call", "tool": "fetch_url", "args": {"url": "https://..."}}

event: status
data: {"status": "writing", "message": "正在生成报告..."}

event: done
data: {"taskId": "task_abc123", "report": "..."}
```

---

## 10. Agent Loop 详细设计

### 10.1 状态机

```
                    ┌──────────────┐
                    │   pending    │ ← 用户创建任务
                    └──────┬───────┘
                           │
                           ▼
                    ┌──────────────┐
                    │  planning    │ ← Planner 拆解任务
                    └──────┬───────┘
                           │
                           ▼
                    ┌──────────────┐
              ┌─────│  searching   │ ← 执行搜索工具
              │     └──────┬───────┘
              │            │
              │            ▼
              │     ┌──────────────┐
              └─────│  analyzing   │ ← 分析收集的信息
                    └──────┬───────┘
                           │
                           ▼
                    ┌──────────────┐
                    │   writing    │ ← Writer 生成报告
                    └──────┬───────┘
                           │
                    ┌──────┴───────┐
                    │              │
                    ▼              ▼
             ┌──────────┐   ┌──────────┐
             │   done   │   │  failed  │
             └──────────┘   └──────────┘
```

### 10.2 错误处理策略

| 错误类型 | 处理方式 |
|----------|----------|
| 搜索 API 超时 | 重试 1 次，失败则跳过，继续下一个查询 |
| 网页抓取失败 | 跳过该网页，记录日志 |
| 单个工具执行失败 | 不中断流程，标记该步骤失败 |
| LLM API 限流 | 指数退避重试，最多 3 次 |
| Token 超预算 | 截断上下文，用简洁模式完成 |
| 整体任务失败 | 返回部分结果 + 失败说明 |

---

## 11. Prompt 设计原则

### 11.1 Planner Prompt 结构

```
System: 你是一个研究任务规划器。你的任务是：
1. 理解用户的研究问题
2. 将大问题拆解为 3-5 个子问题
3. 为每个子问题生成 1-2 个搜索查询

输出格式（严格 JSON）：
{
  "subQuestions": [
    { "question": "...", "searchQueries": ["..."] }
  ],
  "overallApproach": "一句话说明分析思路"
}
```

### 11.2 Writer Prompt 结构

```
System: 你是一个研究报告撰写者。基于收集到的信息，
生成结构化的分析报告。

报告结构：
1. 概述（2-3 句）
2. 分章节分析（每个子问题一个章节）
3. 总结与建议
4. 信息来源

要求：
- 每个观点必须有来源支撑
- 使用 Markdown 格式
- 语言简洁、专业
- 不确定的地方标注「[信息不足]」
```

### 11.3 关键 Prompt 原则

1. **输入结构化**：用 XML/Markdown 标签分隔不同内容块
2. **输出 JSON**：工具调用结果强制 JSON 格式
3. **明确约束**：在 prompt 中写明「不确定就说不知道」
4. **防幻觉**：要求引用时标注页码或 URL
5. **低成本先行**：用 Haiku/GPT-4o-mini 做摘要，Sonnet/GPT-4o 做核心推理

---

## 12. 风险与应对

| 风险 | 影响 | 应对 |
|------|------|------|
| LLM 幻觉 | 报告不可信 | 强制来源引用，标注不确定性 |
| 搜索质量差 | 信息不足 | 多关键词搜索，聚合多个搜索源 |
| API 成本高 | 难规模化 | 用小模型做摘要，限制步数和 token |
| 流程不稳定 | 体验差 | 错误降级，返回部分结果 |
| 网页解析失败 | 缺信息 | 多种解析策略 fallback |
| 用户期望过高 | 差评 | 明确告知 Agent 的能力边界 |

---

## 13. 后续迭代方向

### 13.1 Phase 2（第 5-8 周）

- 接入更多搜索源（学术论文、新闻、社交媒体）
- 支持 PDF/图片中的表格和图表解析
- 多语言支持（中文搜索优化）
- 报告模板自定义

### 13.2 Phase 3（第 9-12 周）

- 定时任务（每周自动生成行业周报）
- 多人协作（团队知识库）
- 报告对比（不同观点对比）
- 数据可视化（自动生成图表）

### 13.3 长期方向

- 代码仓库 Agent（读代码、写代码、修 bug）
- 工作流自动化 Agent（连接飞书/Slack/邮件）
- Agent 调试平台（观测 agent 每一步推理）

---

## 14. 立即开始的 3 件事

1. **初始化项目骨架**
   ```bash
   mkdir agents-project && cd agents-project
   pnpm init
   # 配置 pnpm-workspace.yaml 和 turbo.json
   ```

2. **搭建前端脚手架**
   ```bash
   cd apps && npx create-next-app@latest web --typescript --tailwind --eslint --app --src-dir
   ```

3. **验证 LLM API 连通性**
   写一个最简单的 `test-llm.ts`，确认能调用 OpenAI/Anthropic API。

---

> 最后更新：2026-05-18
