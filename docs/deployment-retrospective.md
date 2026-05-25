# DeepDelve 部署复盘

## 概述

这次上线采用的是：

- 前端：`Vercel`
- 后端：`Railway`
- 数据库：`SQLite`
- 仓库结构：`pnpm workspace + Turborepo` monorepo

最终部署成功，但中间遇到的难点比较集中，主要不是业务代码本身，而是：

1. monorepo 在 PaaS 平台上的构建方式
2. `pnpm workspace` 与 CI 的兼容性
3. 共享包的生产构建链路
4. SQLite 在云平台上的持久化问题

这份文档按“问题 -> 原因 -> 解决方案 -> 面试可讲点”的方式整理，方便面试时复述。

---

## 项目背景

项目是一个 AI 深度研究助手：

- 前端是 `Next.js`
- 后端是 `Express + TypeScript`
- 数据层使用 `SQLite`
- 后端依赖多个本地 workspace 包：
  - `@deepdelve/agent-core`
  - `@deepdelve/tools`
  - `@deepdelve/memory`
  - `@deepdelve/prompts`

这意味着它不是一个“前后端独立、单包直接部署”的项目，而是一个典型的 **monorepo 部署问题**。

---

## 难点一：Railway 默认按单包思路安装，无法处理 workspace 依赖

### 现象

Railway 初次部署时直接失败，报错大意是：

```txt
Unsupported URL Type "workspace:": workspace:*
```

### 根因

`apps/api` 的 `package.json` 里依赖了很多 `workspace:*` 包。

如果平台把 `apps/api` 当成一个普通 Node 项目，直接在这个子目录里执行 `npm install`，那么：

- `npm` 不认识 `workspace:*`
- 安装会在依赖解析阶段直接失败

本质上，这是 **平台默认构建策略和 monorepo 结构不匹配**。

### 解决方案

调整 Railway 的构建方式：

1. 不再让它只在 `apps/api` 子目录里按 `npm` 思路构建
2. 让它从仓库根目录识别：
   - `pnpm-lock.yaml`
   - `pnpm-workspace.yaml`
   - 根 `package.json`
3. 强制使用 `pnpm`

后续 Railway 日志里出现了：

```txt
Using pnpm package manager
Found workspace with 6 packages
```

这说明 monorepo 识别已经被修正。

### 面试可讲点

- 我没有把问题理解成“依赖坏了”，而是先判断“平台是不是用了错误的包管理策略”
- 这是典型的 **平台构建模型与仓库结构不匹配** 问题
- 我通过日志里的 `npm install`、`workspace:*` 关键字，很快把问题收敛到了“必须从 workspace 根目录构建”

---

## 难点二：API 的生产构建链路实际上没打通

### 现象

即使安装问题解决后，后端仍然无法顺利走到生产启动。

进一步检查发现：

- `apps/api` 的 `build` 脚本是 `tsc`
- 但 `apps/api/tsconfig.json` 里此前配置了 `noEmit: true`

这意味着：

- 看起来执行了 build
- 实际上不会产出 `dist`
- 后续 `node dist/index.js` 无法成为可靠的生产启动路径

### 根因

本地开发用的是 `tsx watch src/index.ts`，因此开发环境一直正常。

但部署环境需要的是：

1. 构建 TypeScript
2. 产出 JS 文件
3. 用 Node 启动产物

开发链路和生产链路之前是脱节的。

### 解决方案

修正 `apps/api/tsconfig.json`，让 API 构建真正产出 `dist`：

- 移除 `noEmit: true`
- 配置 `outDir`
- 配置 `rootDir`
- 关闭后端不必要的声明文件输出，避免额外的类型生成问题

### 面试可讲点

- 我不是只盯着“能不能通过 CI”，而是追到了“生产启动链路是否真实成立”
- 这是一个典型的 **开发环境成功不代表生产环境可部署** 的问题
- 我补的是最小必要改动，没有大改技术栈，也没有引入额外打包器

---

## 难点三：共享 workspace 包在生产环境解析到 `src`，导致后端无法正常引用

### 现象

后端在构建时找不到这些本地包：

```txt
Cannot find module '@deepdelve/agent-core'
Cannot find module '@deepdelve/tools'
Cannot find module '@deepdelve/memory'
```

### 根因

这些共享包原本的 `package.json` 指向的是：

```json
"main": "./src/index.ts",
"types": "./src/index.ts"
```

这在本地开发时问题不明显，但在生产环境里：

- `node` 期待的是构建产物
- API 包期待依赖包已经编译好
- CI 干净环境不会像本地一样“顺便能跑起来”

### 解决方案

把共享包的入口统一切到构建产物：

```json
"main": "./dist/index.js",
"types": "./dist/index.d.ts"
```

同时，Railway 的构建命令不能只编译 API 自身，而要带上它依赖的本地包：

```bash
pnpm --filter @deepdelve/api... build
```

这里的 `...` 很关键，表示：

- 构建 API
- 也构建它依赖的 workspace 包

### 面试可讲点

- monorepo 里“依赖安装成功”不等于“依赖已可运行”
- 本地包在生产环境要明确区分：源码入口 vs 构建产物入口
- 我不仅改了包入口，还修正了构建顺序，这是从“依赖图”视角解决问题

---

## 难点四：Vercel 部署并不是 Next.js 本身失败，而是 pnpm 的依赖构建审批机制失败

### 现象

Vercel 多次在 `pnpm install` 阶段失败，日志核心报错是：

```txt
[ERR_PNPM_IGNORED_BUILDS] Ignored build scripts: better-sqlite3, esbuild, sharp, unrs-resolver
```

### 最初误判

一开始容易怀疑：

- Vercel 的 Root Directory 配错了
- Build Command 配错了
- 应该改成只安装 `apps/web`

这些方向都做过验证，但并没有真正解决问题。

### 真正根因

问题核心不是 Next.js，而是 `pnpm 11` 在 CI 环境下对依赖构建脚本有审批机制。

在这个项目里，某些依赖需要执行构建脚本：

- `better-sqlite3`
- `esbuild`
- `sharp`
- `unrs-resolver`

如果这些包没有被显式批准，`pnpm install` 会失败。

### 排查过程

为了避免被本地缓存误导，我做了一个干净克隆，在临时目录完整复现：

1. 全新 clone 仓库
2. 执行 `pnpm install`
3. 复现同样的 `ERR_PNPM_IGNORED_BUILDS`
4. 再执行 `pnpm approve-builds --all`
5. 观察它到底修改了哪个配置文件

最终发现，真正生效的是：

```yaml
allowBuilds:
  better-sqlite3: true
  esbuild: true
  sharp: true
  unrs-resolver: true
```

位置在 `pnpm-workspace.yaml`。

### 解决方案

在 `pnpm-workspace.yaml` 中明确添加：

```yaml
allowBuilds:
  better-sqlite3: true
  esbuild: true
  sharp: true
  unrs-resolver: true
```

而不是只靠临时命令或者错误位置的配置。

### 面试可讲点

- 我没有停留在“换几个 Vercel 配置试一下”的层面，而是做了 **干净环境复现**
- 通过 `pnpm approve-builds --all` 反推到平台真正需要的配置落点
- 这是一次典型的 **从日志到最小复现，再到配置来源定位** 的工程排障过程

---

## 难点五：SQLite 在 PaaS 平台上的持久化问题

### 现象

项目数据库用的是 `SQLite`，默认写到本地文件。

这在本地完全没问题，但在线上平台要考虑：

- 容器重启后文件是否还在
- 上传文件目录是否持久化

### 根因

Railway 这类平台默认容器文件系统不是长期可靠存储。

如果不挂持久卷：

- `agent.db` 可能在重建后丢失
- `uploads/` 目录也可能丢失

### 解决方案

在 Railway 里创建 `Volume`，挂载到：

```txt
/app/data
```

并配合环境变量：

```env
DB_PATH=/app/data/agent.db
UPLOAD_DIR=/app/data/uploads
```

这样数据库和上传文件都落在持久化目录中。

### 面试可讲点

- 我能区分“能跑起来”和“可持久化运行”是两回事
- 这是很典型的 **本地文件数据库上云后的基础设施约束**
- 如果后续用户量变大，还需要进一步评估迁移到 `PostgreSQL`

---

## 难点六：前后端分开部署后，还要处理跨域和运行时地址

### 现象

前端在 `Vercel`，后端在 `Railway`，必须解决两个问题：

1. 前端请求哪个后端地址
2. 后端是否允许这个前端域名跨域访问

### 解决方案

前端使用：

```env
NEXT_PUBLIC_API_URL=https://deepdelve-production.up.railway.app
```

后端使用：

```env
CORS_ORIGIN=https://deepdelve-web.vercel.app
```

并确认项目原有代码已经支持：

- 前端通过环境变量读取 API 地址
- 后端通过环境变量控制 CORS

### 面试可讲点

- 分离部署后，除了构建本身，运行时联通性也是上线的一部分
- 我会把“配置正确”拆成两层：
  - 构建配置
  - 运行时配置

---

## 最终成功配置

### Vercel

- `Root Directory`: `apps/web`
- `Install Command`: 留空，使用平台默认 `pnpm install`
- `Build Command`: 留空，使用平台默认 Next.js 构建
- 环境变量：

```env
NEXT_PUBLIC_API_URL=https://deepdelve-production.up.railway.app
```

### Railway

- 根目录按 workspace 识别，不按单包 `npm` 方式构建
- Build Command:

```bash
corepack enable && pnpm install --frozen-lockfile && pnpm --filter @deepdelve/api... build
```

- Start Command:

```bash
pnpm --filter @deepdelve/api start
```

- Volume 挂载路径：

```txt
/app/data
```

- 关键环境变量：

```env
DB_PATH=/app/data/agent.db
UPLOAD_DIR=/app/data/uploads
CORS_ORIGIN=https://deepdelve-web.vercel.app
```

---

## 这次部署最值得讲的工程能力

面试时可以重点强调这几个点。

### 1. 不是只会“试错”，而是会收敛问题

这次不是一味改配置，而是根据日志不断缩小范围：

- 包管理器错误
- workspace 构建顺序错误
- 共享包入口错误
- pnpm 构建审批错误

### 2. 会区分开发链路和生产链路

本地能跑不代表上线能跑。

这次就体现为：

- 本地 `tsx` 开发没问题
- 生产 `tsc -> dist -> node` 链路却不完整

### 3. 会做干净环境复现

为了排除本地缓存和已有 `node_modules` 的干扰，我专门做了干净克隆复现问题。

这在面试里是很加分的，因为它说明你不会被“我本地是好的”误导。

### 4. 会从依赖图角度理解 monorepo

我不是只改一个脚本，而是同时处理了：

- 安装入口
- workspace 识别
- 包入口
- 构建顺序
- 运行时启动

这体现的是 **系统性排障能力**。

---

## 面试回答模板

如果面试官问：“你上线这个项目时遇到什么问题？”

可以这样答：

> 这个项目是一个 pnpm workspace 的 monorepo，前端在 Vercel，后端在 Railway。最大的难点不是业务代码，而是部署平台默认按单包 Node 项目处理，跟 monorepo 结构不匹配。
>
> 最开始 Railway 会在子目录里用 npm 安装，直接无法解析 workspace 依赖；后面修正为 pnpm workspace 构建后，又发现 API 的生产构建并不产出 dist，而且共享包入口还指向 src，导致 CI 环境里后端无法找到本地依赖。
>
> 前端这边 Vercel 也踩了 pnpm 11 的坑，安装阶段一直因为 ignored build scripts 失败。我后来做了一个干净克隆复现问题，再用 pnpm approve-builds 反推到真正需要的 allowBuilds 配置，把它写进 pnpm-workspace.yaml，问题才彻底解决。
>
> 整个过程我主要做了三件事：第一，修正平台和 monorepo 的构建方式；第二，补齐生产构建链路；第三，把依赖审批和持久化配置落到正确位置。最后前后端都成功上线。

---

## 后续可优化方向

1. 把 SQLite 升级为 PostgreSQL，减少对本地文件存储的依赖
2. 为 monorepo 增加正式的 CI 配置，避免平台隐式推断构建方式
3. 增加部署自检脚本，自动验证：
   - 健康检查
   - CORS
   - SSE
   - 文件上传
4. 为共享包补更明确的构建约束，减少“开发能跑、生产失效”的风险
