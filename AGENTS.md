# AGENTS.md

## 技术栈与目录
- 这是一个 `pnpm` workspaces + Turborepo 的 monorepo，顶层工作区是 `apps/*` 和 `packages/*`。
- 面向用户的应用在 `apps/api` 和 `apps/web`。
- 共享代码在 `packages/agent-core`、`packages/tools`、`packages/memory`、`packages/prompts`。
- API 真实入口是 `apps/api/src/index.ts`。
- Web 端调用后端的入口是 `apps/web/src/lib/api.ts`。
- Agent 主执行流程从 `packages/agent-core/src/loop.ts` 开始，顺序是 planner -> search/fetch/read -> analyze -> write。

## 运行命令
- 在仓库根目录用 `pnpm install` 安装依赖。
- 在仓库根目录用 `pnpm start` 同时启动前后端。
- 只启动 API 用 `pnpm --filter @deepdelve/api dev`。
- 只启动 Web 用 `pnpm --filter web dev`。
- 根目录的 `pnpm dev`、`pnpm build`、`pnpm lint`、`pnpm typecheck`、`pnpm test` 都通过 Turbo 分发执行。

## 关键开发约束
- 验证后端改动时，优先用 `pnpm start` 或 `pnpm --filter @deepdelve/api dev`，不要优先依赖 `start.bat` / `start.ps1`。包脚本会先跑 `apps/api/scripts/check-db.ts`，而 Windows 启动脚本直接执行 `tsx src/index.ts`，会跳过这个数据库健康检查。
- 当前 workspace 包在下游应用测试或运行时，可能不会自动读取上游包最新的 `src` 改动，而仍然解析到包入口指向的 `dist` 产物。若 `packages/*` 新增或修改导出后，`apps/*` 出现“导出不存在”或运行时函数为 `undefined`，优先检查是否需要先构建上游包，或在开发/测试阶段临时直接从源码路径导入。
- API 环境变量文件在 `apps/api/.env`，Web 环境变量文件在 `apps/web/.env.local`。
- 如果没有设置 `NEXT_PUBLIC_API_URL`，前端默认回退到 `http://localhost:3001`；启动脚本也会自动写入 `apps/web/.env.local`。
- SQLite 默认数据库路径是 `data/agent.db`，除非显式设置 `DB_PATH`。启动时会开启 WAL，并在 `apps/api/src/db/database.ts` 里直接建表。
- `data/*.db`、`data/*.db-shm`、`data/*.db-wal` 是本地运行产物，应该保持忽略，不要提交进仓库。
- 上传文件保存在 `data/uploads/`；API 只接受 `.pdf`、`.md`、`.txt`、`.markdown`，大小上限 10 MB。

## 验证方式
- 只改后端时，优先跑 `pnpm --filter @deepdelve/api typecheck`，再跑 `pnpm --filter @deepdelve/api test`。
- 只改前端时，优先跑 `pnpm --filter web typecheck` 和 `pnpm --filter web lint`。
- 改共享包时，用定向检查，例如 `pnpm --filter @deepdelve/agent-core typecheck` 或对应包名。
- `turbo.json` 里 `lint`、`typecheck`、`test` 都依赖 `^build`，所以根目录校验可能会先构建上游包。
- 当前仓库已有 11 个 `*.test.ts` 文件，覆盖 schema、切块、存储、检索、上传、任务路由、Agent 主流程等场景，但仍需保持测试先行的习惯。

## 提交约束
- commit 信息必须使用中文。
- 编写 commit 信息时，先写一条总的概述；如果需要补充细节，在后面按要点逐条陈列，不要只写零散要点。

## 重要架构事实
- 任务进度推送走的是 `GET /api/tasks/:id/stream` 的 SSE，不是 WebSocket。
- 任务状态、聊天记录、文件元数据、报告内容都持久化在 SQLite，表结构是在 `apps/api/src/db/database.ts` 里直接创建的。
- 追问接口在 `apps/api/src/routes/task.ts` 里已接入统一 RAG 检索链路：会通过 `retrieveTaskContext` 召回任务上下文，再调用 `writeFollowUpAnswer` 生成有依据的回复。
- API 在返回 `201` 之后会在进程内直接启动 `runAgent(...)`，当前没有独立 worker 或外部任务队列。

## 需要谨慎对待的文档
- `docs/plans/agents-project-plan.md` 是规划文档，不是当前实现事实。里面仍然提到一些过时或尚未落地的内容，比如 Next.js 14、React 18、WebSocket、Drizzle schema、Playwright、shadcn/ui。
- 当文档与代码冲突时，以 package scripts、`turbo.json`、`apps/*/src`、`packages/*/src` 里的实际实现为准。
