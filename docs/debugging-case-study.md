# 项目调试案例：AI 研究助手 Agent 故障排查

> 面试用技术总结 — 涵盖环境诊断、逐层排查、根因分析和跨层修改

---

## 一、项目背景

基于 TypeScript Monorepo + pnpm + Turborepo 构建的 AI 研究助手，技术栈：

| 层 | 技术 |
|---|---|
| 前端 | Next.js 16 + React 19 + Tailwind CSS |
| 后端 | Express + TypeScript + SQLite (better-sqlite3) |
| Agent | 自研轻量 Agent Loop（Planner → Searcher → Writer） |
| LLM | beeapi 代理（兼容 OpenAI 协议），模型 mimo-v2.5-pro |
| 搜索 | Bing HTML 抓取 + cheerio 解析 |

---

## 二、故障现象

用户提交研究问题后，前端返回：

```json
{
  "title": "鸟为什么会飞",
  "summary": "Analysis failed: Connection error.",
  "sections": [],
  "sources": [],
  "generatedAt": "2026-05-19T14:20:59.638Z",
  "tokenUsage": 0
}
```

**关键线索：**
- `tokenUsage: 0` → LLM 一次都没调成功
- `sources: []` → 搜索也没跑出结果
- 错误信息是 `Connection error` 而非 `401 Unauthorized` 或 `404`

---

## 三、排查过程

### 第一步：确认服务是否存活

```bash
curl http://localhost:3001/api/health
# 返回 200 OK → 进程没挂，路由正常
```

排除进程层面崩溃。

### 第二步：验证 SQLite 原生模块

`better-sqlite3` 是原生 Node 模块，需要 `node-gyp` 编译。之前 `pnpm install` 时提示 `Ignored build scripts`：

```
[ERR_PNPM_IGNORED_BUILDS] Ignored build scripts: better-sqlite3
```

编译验证：

```bash
npx tsx -e "import Database from 'better-sqlite3'; new Database('data/agent.db')"
# 报错：Could not locate the bindings file
```

根因：pnpm workspace 的 `onlyBuiltDependencies` 配置不生效，需要手动 `node-gyp rebuild`。

```bash
cd node_modules/.pnpm/better-sqlite3@*/node_modules/better-sqlite3
npm run build-release
# 编译成功 → SQLite 可用
```

**学到了什么：** Monorepo 中的原生模块需要主动验证编译状态，不应依赖包管理器自动处理。

### 第三步：逐层测试 LLM 调用链

写独立测试脚本替代 curl，直接验证每个环节：

```typescript
// scripts/test-api.ts
const r = await fetch(`${BASE_URL}/chat/completions`, {
  method: "POST",
  headers: { Authorization: `Bearer ${API_KEY}` },
  body: JSON.stringify({ model, messages: [...], max_tokens: 5 }),
});
console.log(`${model}: ${r.status} ${await r.text()}`);
```

结果：
```
gpt-4o-mini: 404 "no enabled channel for model"
gpt-3.5-turbo: 404
gpt-4o: 404
mimo-v2.5-pro: 200 OK ✓
```

**根因发现：** Agent 默认用 `gpt-4o-mini`，但 beeapi 未开通此模型。

### 第四步：验证环境变量加载

配置了 `apps/api/.env`：
```
OPENAI_API_KEY=sk-xxx
LLM_BASE_URL=https://bate.beeapi.ai/v1
LLM_MODEL=mimo-v2.5-pro
```

但 API 进程仍然无法读取 LLM 配置。

排查发现 `tsx watch src/index.ts` 启动的 Node 进程不会自动加载 `.env` 文件。在 `apps/api/src/index.ts` 第一行加：

```typescript
import "dotenv/config";
```

**学到了什么：** `tsx` 和 `next dev` 对 `.env` 的处理不同。Next.js 内置加载机制，但 `tsx` 启动的普通 Node 进程需要显式引入 `dotenv`。

### 第五步：排查 OpenAI SDK 兼容性

配置生效后仍有偶发报错。分析 `mimo-v2.5-pro` 的 API 响应：

```json
{
  "choices": [{
    "message": {
      "role": "assistant",
      "content": "...",
      "reasoning_content": "The user is asking..."
    }
  }]
}
```

`reasoning_content` 是推理模型独有的字段（类似 Claude 的 thinking / OpenAI o1 的 reasoning），OpenAI SDK 在严格校验响应 schema 时会因为不认识这个字段报类型错误。

**解决方案：** 核心模块（planner.ts / writer.ts）改为原生 `fetch()` 调用 LLM API，只解析需要的 `choices[0].message.content` 字段：

```typescript
// 替换前：OpenAI SDK
const client = new OpenAI({ apiKey, baseURL });
const response = await client.chat.completions.create({ ... });
// ❌ 解析 reasoning_content 字段时报错

// 替换后：原生 fetch
const r = await fetch(`${baseURL}/chat/completions`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
  body: JSON.stringify({ model, messages, ... }),
});
const data = await r.json();
return data.choices[0].message.content;
// ✓ 只取需要的字段，不校验额外字段
```

**学到了什么：** 第三方 API 代理返回的字段可能与标准 OpenAI 响应有差异。使用原生 `fetch` + 最小字段提取比 SDK 更健壮，也避免了额外的依赖复杂性。

### 第六步：验证 Bing 搜索

```bash
SEARCH_ENGINE=bing  # 国内可直接访问
```

测试确认 Bing 返回 200，cheerio 解析正常。

---

## 四、根因总结

| 序号 | 根因 | 表现 | 严重程度 |
|---|---|---|---|
| 1 | `better-sqlite3` 未编译 | API 启动即 crash | 致命 |
| 2 | `.env` 未被 tsx 加载 | API Key 为空，LLM 全部失败 | 致命 |
| 3 | 默认模型 `gpt-4o-mini` 未开通 | API 返回 404 | 致命 |
| 4 | `reasoning_content` 字段不兼容 | OpenAI SDK 解析失败 | 中等 |

三个致命问题叠加导致用户看到 `Connection error`，没有任何有效数据返回。

---

## 五、修改清单

| 文件 | 修改内容 | 原因 |
|---|---|---|
| `pnpm-workspace.yaml` | 添加 `onlyBuiltDependencies` | 确保原生模块编译 |
| `apps/api/.env` | 添加 `LLM_MODEL=mimo-v2.5-pro` | 环境变量配置模型 |
| `apps/api/src/index.ts` | 加 `import "dotenv/config"` | 加载 .env 文件 |
| `packages/agent-core/src/config.ts` | 新增 `getModel()` 函数 | 支持从环境变量读取模型名 |
| `packages/agent-core/src/planner.ts` | OpenAI SDK → 原生 fetch | 绕过 SDK 字段校验 |
| `packages/agent-core/src/writer.ts` | OpenAI SDK → 原生 fetch | 同上 |
| `apps/api/scripts/check-db.ts` | 新增启动前检查脚本 | 确保 SQLite 可用 |
| `apps/api/scripts/test-api.ts` | 新增 LLM 测试脚本 | 快速验证 API 连通性 |
| `apps/api/scripts/find-model.ts` | 新增模型批量测试脚本 | 探测可用模型 |
| `apps/api/scripts/test-bing.ts` | 新增搜索测试脚本 | 验证搜索解析 |

---

## 六、改进措施

### 6.1 预防措施

- 启动脚本加入前置检查（`predev` hook），验证 better-sqlite3 和 LLM 连通性
- 统一 `.env` 加载策略，所有入口文件都加 `import "dotenv/config"`
- 模型配置放在 `.env` 中而非硬编码，便于切换

### 6.2 可观测性改进

- 每个 LLM 调用记录 request/response status 和耗时
- 搜索失败时记录具体 URL 和 HTTP 状态码
- Agent 每一步执行都有状态回调，前端实时展示进度

### 6.3 可测试性改进

- 所有第三方依赖（LLM API、搜索 API）接口化，可注入 mock
- 提供独立测试脚本验证每个外部服务连通性
- 测试脚本可独立运行，不依赖完整服务启动

---

## 七、面试可讲要点

> **一句话总结：** 接手一个刚搭建的 AI Agent 项目，用户提交问题后报 "Connection error"。通过逐层排查（进程 → 原生模块 → 环境变量 → API 连通性 → SDK 兼容性），定位了三个致命根因和一个隐性兼容问题，6 次修改后跑通端到端流程。

| 能力维度 | 体现 |
|---|---|
| 问题定位 | 从用户可见的 "Connection error" 反向推导，逐层缩小范围 |
| 工具使用 | 手写测试脚本验证 LLM、搜索、数据库各环节独立性 |
| 架构理解 | 理解 Monorepo 下原生模块编译、环境变量加载机制的差异 |
| 第三方集成 | 识别 OpenAI SDK 与代理 API 的字段不兼容，改为原生 fetch |
| 工程化思维 | 事后加了前置检查、独立测试脚本、防重复启动逻辑 |