# DeepDelve — AI 深度研究助手

输入一个问题，自动搜索网页、分析信息，生成带引用来源的结构化报告。

## 功能

- 输入研究问题，自动拆解为子问题并搜索
- 支持多搜索引擎（Bing / DuckDuckGo / Tavily / SerpAPI / Brave）
- 上传参考文件（PDF / Markdown / TXT）
- 实时 SSE 进度推送（规划 → 搜索 → 分析 → 撰写）
- 结构化报告输出，附带来源引用
- 追问功能
- 中英文切换

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | Next.js 16 + React 19 + Tailwind CSS v4 |
| 后端 | Express + TypeScript |
| 数据库 | SQLite (better-sqlite3) |
| Agent | 自研轻量 Agent Loop (Planner → Search → Analyze → Writer) |
| LLM | OpenAI 兼容接口（支持任意中转站） |
| Monorepo | pnpm + Turborepo |

## 快速启动

```bash
# 1. 安装依赖
pnpm install

# 2. 配置环境变量
cp apps/api/.env.example apps/api/.env
# 编辑 apps/api/.env，填入你的 LLM 配置

# 3. 一键启动
pnpm start
```

浏览器打开 http://localhost:3000

## 环境变量

编辑 `apps/api/.env`：

```env
PORT=3001
OPENAI_API_KEY=sk-your-key-here
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini
SEARCH_ENGINE=auto      # auto | tavily | serpapi | brave | bing | duckduckgo
TAVILY_API_KEY=          # tavily 需要
BRAVE_API_KEY=           # brave 需要
SERPAPI_API_KEY=         # serpapi 需要
```

| 变量 | 说明 | 默认值 |
|---|---|---|
| `OPENAI_API_KEY` | LLM API Key | 必填 |
| `LLM_BASE_URL` | API 地址（支持中转站） | `https://api.openai.com/v1` |
| `LLM_MODEL` | 模型名 | `gpt-4o-mini` |
| `SEARCH_ENGINE` | 搜索引擎 | `auto` |
| `TAVILY_API_KEY` | Tavily 搜索 Key | Tavily 需要 |
| `BRAVE_API_KEY` | Brave 搜索 Key | Brave 需要 |
| `SERPAPI_API_KEY` | SerpAPI 搜索 Key | SerpAPI 需要 |
| `PORT` | 后端端口 | `3001` |

## 项目结构

```
deepdelve/
├── apps/
│   ├── api/                # 后端 Express API (端口 3001)
│   │   ├── src/
│   │   │   ├── index.ts        # 入口
│   │   │   ├── routes/         # 路由（task / file / health）
│   │   │   ├── db/             # SQLite 数据库
│   │   │   └── schemas.ts      # 请求校验
│   │   └── scripts/
│   │       ├── check-db.ts     # 启动前数据库检查
│   │       └── test-api.ts     # API 连通性测试
│   │
│   └── web/                # 前端 Next.js (端口 3000)
│       └── src/
│           ├── app/            # 页面（首页 / 任务详情 / 历史）
│           ├── components/     # 组件（Chat / Report / File）
│           ├── lib/            # API 调用层
│           ├── i18n/           # 中英文语言包
│           └── types/          # 类型定义
│
├── packages/
│   ├── agent-core/         # Agent 核心（主循环 / Planner / Writer）
│   ├── tools/              # 工具系统（搜索 / 网页抓取 / 文件读取）
│   ├── memory/             # 对话记忆 + 向量存储
│   └── prompts/            # Prompt 模板
│
├── data/                   # 数据库 + 上传文件
├── pnpm-workspace.yaml
├── turbo.json
└── package.json
```

## 架构

```
用户输入问题
  │
  ▼
 Planner → 拆解为 3-5 个子问题 + 搜索关键词
  │
  ▼
 Tool Router → web_search → fetch_url → read_file
  │
  ▼
 Memory → 收集网页内容 + 文件内容
  │
  ▼
 Analyzer → 对每个子问题生成分析段落
  │
  ▼
 Writer → 生成结构化 Markdown 报告（含来源引用）
```

## 常用命令

```bash
pnpm start          # 一键启动前后端
pnpm dev            # 启动所有包
pnpm build          # 构建所有包
pnpm typecheck      # 类型检查
pnpm test           # 运行测试
pnpm start:api      # 仅启动后端
pnpm start:web      # 仅启动前端
```

## Windows 一键启动

```bash
start.bat           # 双击运行（已按标准 dev 命令启动前后端）
# 或
.\start.ps1         # 已装依赖时直接启动
.\start.ps1 -Install # 首次运行可显式安装依赖后再启动
```

说明：

- `pnpm start` 是项目默认的一键启动方式
- `start.bat` / `start.ps1` 是 Windows 便捷启动入口，内部同样会调用标准的 `pnpm --filter @deepdelve/api dev` 和 `pnpm --filter web dev`
- 这样会保留 API 启动前的 `check-db.ts` 检查，避免直接运行 `tsx src/index.ts` 时跳过数据库健康检查
- 首次启动如果缺少 `node_modules`，脚本会先安装依赖；`better-sqlite3` 这类原生模块第一次启动可能需要本机具备可用的编译环境

## API 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/tasks` | 创建研究任务 |
| GET | `/api/tasks` | 任务列表 |
| GET | `/api/tasks/:id` | 任务详情（含报告） |
| GET | `/api/tasks/:id/stream` | SSE 实时进度 |
| POST | `/api/tasks/:id/chat` | 追问 |
| POST | `/api/files/upload` | 上传文件 |
| DELETE | `/api/tasks/:id` | 删除任务 |
| GET | `/api/health` | 健康检查 |
