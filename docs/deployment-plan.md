# DeepDelve 部署上线计划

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
│              https://deepdelve.vercel.app                    │
└─────────────────────────┬───────────────────────────────────┘
                          │ API 请求
                          ▼
┌─────────────────────────────────────────────────────────────┐
│              Railway (后端 Express)                          │
│              https://deepdelve-api.up.railway.app            │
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
| Railway | 后端部署 | 支持持久化磁盘（SQLite 需要）、免费额度 $5/月 |

---

## 二、代码改造清单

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

#### 3. 无需改造的部分

- **DB_PATH**: `apps/api/src/db/database.ts` 已支持 `DB_PATH` 环境变量
- **健康检查**: `apps/api/src/routes/health.ts` 已存在 `/api/health` 端点

### 2.2 前端改造（apps/web）

**无需代码改造**，前端已正确使用环境变量：

- `apps/web/src/lib/api.ts` 第3行已读取 `NEXT_PUBLIC_API_URL`
- SSE 连接也已使用该变量

部署时只需在 Vercel 设置环境变量即可。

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
   - Install Command: `cd ../.. && pnpm install`（monorepo 需从根目录安装 workspace 依赖）
   - Build Command: 留空（自动检测）
   - Output Directory: 留空（自动检测）

4. **设置环境变量**：
   ```
   NEXT_PUBLIC_API_URL = https://deepdelve-api.up.railway.app
   ```

5. **点击 Deploy** → 等待部署完成

### 3.3 部署后验证

- 访问 `https://deepdelve.vercel.app`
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
3. **配置 Root Directory**：`apps/api`

4. **设置环境变量**：
   ```
   PORT=3001
   OPENAI_API_KEY=sk-xxxxx
   LLM_BASE_URL=https://api.openai.com/v1
   LLM_MODEL=gpt-4o-mini
   SEARCH_ENGINE=bing
   SEARCH_API_KEY=（如需要）
   DB_PATH=/app/data/agent.db
   UPLOAD_DIR=/app/data/uploads
   CORS_ORIGIN=https://deepdelve.vercel.app
   ```

5. **添加持久化磁盘**：
   - 在 Railway 项目中点击后端服务
   - 进入 "Settings" → "Volumes"
   - 添加 Volume，挂载路径：`/app/data`
   - 这样 SQLite 数据库和上传文件不会因重启丢失

6. **配置启动命令**：
   - Install Command: `cd ../.. && pnpm install`（monorepo 需从根目录安装）
   - Start Command: `npx tsx src/index.ts`
   - 注意：项目没有构建步骤，必须用 tsx 直接运行 TypeScript

7. **生成域名**：
   - 在 "Settings" → "Networking" 中点击 "Generate Domain"
   - 获得类似 `deepdelve-api.up.railway.app` 的域名

### 4.3 部署后验证

- 访问 `https://deepdelve-api.up.railway.app/api/health`
- 确认返回 `{"status":"ok",...}`

---

## 五、完整环境变量清单

### Vercel（前端）

| 变量名 | 值 | 说明 |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `https://deepdelve-api.up.railway.app` | 后端 API 地址 |

### Railway（后端）

| 变量名 | 示例值 | 说明 |
|---|---|---|
| `PORT` | `3001` | 服务端口 |
| `OPENAI_API_KEY` | `sk-xxxxx` | LLM API Key（必填） |
| `LLM_BASE_URL` | `https://api.openai.com/v1` | LLM 接口地址 |
| `LLM_MODEL` | `gpt-4o-mini` | 模型名称 |
| `SEARCH_ENGINE` | `bing` | 搜索引擎 |
| `SEARCH_API_KEY` | （可选） | 付费搜索引擎 Key |
| `DB_PATH` | `/app/data/agent.db` | SQLite 数据库路径 |
| `UPLOAD_DIR` | `/app/data/uploads` | 上传文件目录 |
| `CORS_ORIGIN` | `https://deepdelve.vercel.app` | 允许的前端域名 |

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

### 6.3 冷启动问题

- Railway 免费层在无请求时会休眠，首次请求可能需要 10-30 秒
- 解决方案：设置定时 ping 或升级付费计划

### 6.4 LLM API 费用

- 部署后 LLM API 调用会产生费用
- 建议设置 API 用量限制，避免意外高额账单

---

## 七、部署后检查清单

- [ ] 前端页面正常加载
- [ ] 前端能调用后端 API（无 CORS 错误）
- [ ] 后端 `/api/health` 返回正常
- [ ] 创建研究任务正常工作
- [ ] SSE 进度推送正常
- [ ] 文件上传功能正常
- [ ] SQLite 数据重启后不丢失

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
*最后更新：部署前请确认各平台最新定价*
