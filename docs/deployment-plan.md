# DeepDelve 部署上线计划

> 本文档已根据一次真实部署过程更新。
> 当前已验证可行的方案是：前端部署到 `Vercel`，后端部署到 `Railway`，SQLite 通过 `Railway Volume` 持久化。

## 一、部署方案概述

### 推荐架构

```
┌─────────────────────────────────────────────────────────────┐
│                        用户浏览器                            │
└─────────────────────────┬───────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│              Vercel (前端 Next.js)                           │
│              https://deepdelve-web.vercel.app                │
└─────────────────────────┬───────────────────────────────────┘
                          │ API 请求
                          ▼
┌─────────────────────────────────────────────────────────────┐
│              Railway (后端 Express)                          │
│              https://deepdelve-production.up.railway.app     │
│                                                             │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐         │
│  │   Express   │  │    SQLite   │  │  Agent Core │         │
│  │   Server    │──│   Database  │  │   (LLM)     │         │
│  └─────────────┘  └─────────────┘  └─────────────┘         │
│                          │                                  │
│                   持久化磁盘挂载                              │
│                   /app/data                                  │
└─────────────────────────────────────────────────────────────┘
```

### 平台选择理由

| 平台 | 用途 | 选择理由 |
|---|---|---|
| Vercel | 前端部署 | Next.js 原生支持、免费额度充足、自动 HTTPS |
| Railway | 后端部署 | 支持 Volume 持久化，适合当前 `Express + SQLite` 方案 |

---

## 二、已完成的代码改造

### 2.1 后端改造（apps/api）

#### 1. 文件上传路径环境变量化

**文件**: `apps/api/src/routes/file.ts`（第10行）

```typescript
// 改造前
const uploadDir = path.join(process.cwd(), "..", "..", "data", "uploads");

// 改造后
const uploadDir = process.env.UPLOAD_DIR || path.join(process.cwd(), "..", "..", "data", "uploads");
```

#### 2. CORS 配置

**文件**: `apps/api/src/index.ts`（第11行）

```typescript
// 改造前
app.use(cors());

// 改造后
app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  credentials: true
}));
```

#### 3. 部署时额外确认的部分

- **DB_PATH**: `apps/api/src/db/database.ts` 已支持 `DB_PATH` 环境变量
- **健康检查**: `apps/api/src/routes/health.ts` 已存在 `/api/health` 端点
- **API 生产构建**: `apps/api` 现在通过 `tsc` 真实产出 `dist`，启动方式是 `node dist/index.js`
- **共享包入口**: `packages/agent-core`、`packages/tools`、`packages/memory`、`packages/prompts` 已切换到 `dist` 入口，避免生产环境继续引用 `src`

### 2.2 前端改造（apps/web）

**无需代码改造**，前端已正确使用环境变量：

- `apps/web/src/lib/api.ts` 第3行已读取 `NEXT_PUBLIC_API_URL`
- SSE 连接也已使用该变量

部署时只需在 Vercel 设置环境变量即可。

### 2.3 Monorepo 部署配套配置

这部分是本次部署真正踩坑后补齐的关键配置。

#### 1. `pnpm` 依赖构建审批

**文件**: `pnpm-workspace.yaml`

```yaml
allowBuilds:
  better-sqlite3: true
  esbuild: true
  sharp: true
  unrs-resolver: true

onlyBuiltDependencies:
  - better-sqlite3
  - esbuild
  - sharp
  - unrs-resolver
```

如果没有这段配置，Vercel / Railway 的干净环境安装阶段可能会报：

```txt
ERR_PNPM_IGNORED_BUILDS
```

#### 2. Railway 需要按 workspace 构建，而不是只构建 `apps/api`

项目是 `pnpm workspace + Turborepo` monorepo。

如果平台只在 `apps/api` 子目录里按普通 Node 项目安装，会因为 `workspace:*` 依赖直接失败。实际成功方案是让 Railway 从仓库根目录识别整个 workspace，再通过 `--filter` 只构建 API 及其依赖。

---

## 三、前端部署到 Vercel

### 3.1 准备工作

1. 注册 [Vercel](https://vercel.com) 账号（可用 GitHub 登录）
2. 将代码推送到 GitHub 仓库

### 3.2 部署步骤

1. **登录 Vercel** → 点击 "Add New Project"
2. **导入 GitHub 仓库** → 选择 `deepdelve` 仓库
3. **配置项目**：
   - Framework Preset: `Next.js`
   - Root Directory: `apps/web`
   - Install Command: 留空，使用平台默认安装流程
   - Build Command: 留空，使用平台默认 Next.js 构建流程
   - Output Directory: 留空

   这次实际部署验证下来，`apps/web` 作为 `Root Directory` 即可，不需要手动写 `cd ../.. && pnpm install` 这类命令。

4. **设置环境变量**：
   ```
   NEXT_PUBLIC_API_URL = https://deepdelve-production.up.railway.app
   ```

5. **点击 Deploy** → 等待部署完成

### 3.3 常见问题

如果 Vercel 在安装阶段失败，并出现类似下面的日志：

```txt
[ERR_PNPM_IGNORED_BUILDS] Ignored build scripts: better-sqlite3, esbuild, sharp, unrs-resolver
```

优先检查根目录 `pnpm-workspace.yaml` 中是否已经写入 `allowBuilds` / `onlyBuiltDependencies`，而不是先怀疑 `Root Directory` 配错。

### 3.4 部署后验证

- 访问 `https://deepdelve-web.vercel.app`
- 检查页面是否正常加载
- 检查是否能正常调用后端 API

---

## 四、后端部署到 Railway

### 4.1 准备工作

1. 注册 [Railway](https://railway.app) 账号（可用 GitHub 登录）
2. Railway 免费额度：每月 $5，足够小型项目使用

### 4.2 部署步骤

1. **登录 Railway** → 点击 "New Project"
2. **选择 "Deploy from GitHub repo"** → 选择 `deepdelve` 仓库
3. **配置项目识别方式**：
   - 不要按“只部署 `apps/api` 子目录”的思路处理
   - 要让 Railway 从仓库根目录识别整个 workspace
   - 目标不是让它执行子目录 `npm install`，而是让它正确使用 `pnpm` 和 `pnpm-workspace.yaml`

4. **设置环境变量**：
   ```
PORT=3001
OPENAI_API_KEY=your-api-key
LLM_BASE_URL=https://your-llm-base-url
LLM_MODEL=your-model-name
SEARCH_ENGINE=bing
DB_PATH=/app/data/agent.db
UPLOAD_DIR=/app/data/uploads
CORS_ORIGIN=https://deepdelve-web.vercel.app
   ```

5. **添加持久化磁盘**：
   - 在 Railway 项目中点击后端服务
   - 进入 "Settings" → "Volumes"
   - 添加 Volume，挂载路径：`/app/data`
   - 这样 SQLite 数据库和上传文件不会因重启丢失

6. **配置构建和启动命令**：
   - Build Command: `corepack enable && pnpm install --frozen-lockfile && pnpm --filter @deepdelve/api... build`
   - Start Command: `pnpm --filter @deepdelve/api start`

   注意：
   - 不要默认用 `npm install`
   - 不要用 `npx tsx src/index.ts` 直接跑源码作为生产启动方式
   - `pnpm --filter @deepdelve/api... build` 里的 `...` 很关键，表示同时构建 API 依赖的 workspace 包

7. **生成域名**：
   - 在 "Settings" → "Networking" 中点击 "Generate Domain"
   - 获得类似 `deepdelve-production.up.railway.app` 的域名

### 4.3 部署后验证

- 访问 `https://deepdelve-production.up.railway.app/api/health`
- 确认返回 `{"status":"ok",...}`

### 4.4 常见问题

#### 1. `Unsupported URL Type "workspace:"`

这通常说明 Railway 把项目当成普通单包 Node 项目了，并且在错误的位置用了 `npm install`。

排查方向：

- 是否从仓库根目录识别 workspace
- 是否实际使用了 `pnpm`
- Railway 日志里是否出现：

```txt
Using pnpm package manager
Found workspace with 6 packages
```

#### 2. `Cannot find module '@deepdelve/agent-core'`

这通常说明共享包没有被正确构建，或者 API 只构建了自己，没有连带构建依赖包。

优先检查：

- 共享包入口是否指向 `dist`
- Build Command 是否使用了 `pnpm --filter @deepdelve/api... build`

---

## 五、完整环境变量清单

### Vercel（前端）

| 变量名 | 值 | 说明 |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `https://deepdelve-production.up.railway.app` | 后端 API 地址 |

### Railway（后端）

| 变量名 | 示例值 | 说明 |
|---|---|---|
| `PORT` | `3001` | 服务端口 |
| `OPENAI_API_KEY` | `your-api-key` | LLM API Key（必填） |
| `LLM_BASE_URL` | `https://your-llm-base-url` | LLM 接口地址 |
| `LLM_MODEL` | `your-model-name` | 模型名称 |
| `SEARCH_ENGINE` | `bing` | 搜索引擎 |
| `DB_PATH` | `/app/data/agent.db` | SQLite 数据库路径 |
| `UPLOAD_DIR` | `/app/data/uploads` | 上传文件目录 |
| `CORS_ORIGIN` | `https://deepdelve-web.vercel.app` | 允许的前端域名 |

---

## 六、注意事项与限制

### 6.1 免费额度限制

| 平台 | 免费额度 | 超出后 |
|---|---|---|
| Vercel | 100GB 带宽/月 | 暂停服务 |
| Railway | $5 信用额度/月 | 按量计费 |

### 6.2 SQLite 限制

- **并发写入**：SQLite 不支持高并发写入，适合个人/小团队使用
- **数据持久化**：必须挂载 Railway Volume，否则重启丢数据
- **扩展性**：用户量大时需迁移到 PostgreSQL

### 6.3 构建链路注意事项

- `apps/api` 的启动应走 `build -> dist -> node dist/index.js`，不要把开发态 `tsx` 启动方式直接搬到生产
- 共享 workspace 包要提供构建产物入口，不能只暴露 `src/index.ts`
- `pnpm` 构建审批配置需要跟随仓库提交，不能只依赖本地执行过 `pnpm approve-builds`

### 6.4 冷启动问题

- Railway 在低流量情况下可能存在冷启动，首个请求会更慢
- 如果后续对响应时间敏感，可以考虑付费保活或迁移方案

### 6.5 LLM API 费用

- 部署后 LLM API 调用会产生费用
- 建议设置 API 用量限制，避免意外高额账单

---

## 七、部署后检查清单

- [x] 前端页面正常加载
- [x] 前端能调用后端 API（无 CORS 错误）
- [x] 后端 `/api/health` 返回正常
- [ ] 创建研究任务正常工作
- [ ] SSE 进度推送正常
- [ ] 文件上传功能正常
- [ ] SQLite 数据重启后不丢失

前 3 项已经在本次部署中验证通过；后 4 项建议继续按真实业务流程补充验收记录。

---

## 八、后续优化建议

1. **自定义域名**：购买域名绑定到 Vercel/Railway
2. **监控告警**：设置 Railway 的监控和告警
3. **数据备份**：定期备份 SQLite 数据库
4. **性能优化**：添加 Redis 缓存，减少 LLM 调用
5. **用户系统**：添加登录/鉴权，支持多用户
6. **数据库升级**：用户量增长后迁移到 PostgreSQL

---

## 九、回滚方案

如果部署出现问题：

1. **Vercel**：在 Dashboard 中点击 "Redeploy" 回滚到之前版本
2. **Railway**：同样支持一键回滚到之前的部署版本
3. **本地回滚**：保持本地开发环境不变，随时可以继续本地开发

---

## 十、费用估算

### 最低成本方案（个人使用）

| 项目 | 月费用 |
|---|---|
| Vercel (前端) | $0 |
| Railway (后端) | $0-5 |
| LLM API (GPT-4o-mini) | $1-10 (取决于使用量) |
| 域名 (可选) | $0-1 |
| **总计** | **$1-16/月** |

### 中等使用方案（小团队）

| 项目 | 月费用 |
|---|---|
| Vercel Pro | $20 |
| Railway Pro | $5-20 |
| LLM API | $10-50 |
| 域名 | $1 |
| **总计** | **$36-91/月** |

---

*文档创建时间：2025年*
*最后更新：已根据实际部署结果修订，请继续以平台最新控制台行为和仓库脚本为准*
