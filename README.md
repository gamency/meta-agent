# dsh-meta-agent-min

最小可安装的 DSH 插件包：**侧栏入口 → 项目列表 → 新建表单 → Generate 创建会话和目录 → 项目概览**。

基于本机安装版 DSH（0.2.3-alpha.4）源码核实过的真实契约实现，不是照文档推演：

| 契约点 | 核实结果 | 出处 |
|---|---|---|
| `workspaceFiles.read` 返回 | `{ ok, value: { text, lines, eof, ... } }` 信封，需按 `lines/eof` 分页拼接 | dsh-api-workspace-files/src/index.ts:292 |
| `workspaceFiles.list` 条目 | `{ name, type: 'file'\|'directory'\|'other' }`，无分页，cap 2000 | dsh-api-workspace-files/src/types.ts:97-127 |
| 会话创建（client 侧） | `ctx.sessions.create({ cwd })` → `prompt(sid, text)` | 已安装 @local/meta-agent-shell 实测可用 |
| host 侧创建会话 | `ctx.agents.create({ sessionId, meta: { cwd } })` + `agent.followup(createUserMessage(...))` + `whenIdle()` | dsh-agent/src/index.ts:455, runtime-types.ts:252 |
| client 模块格式 | `window.__ModuleLoader__.load({ id, factory })` 包装，inject/apply 导出 | dsh-client-modules loader |
| main 面板数据注入 | 注册选项 `inject: () => ({...})`（DIFF 机制），非 props | 已安装外壳插件实测 |

## 与原始设计文档的差异（按源码核实修正）

1. **workspaceRoot 不是 `~/workspace`**：本机没有该目录。Generate 表单把会话 cwd 设为 workspace 根（`/mnt/ai-storage/dsh/state/superagent`），agent 在该根下建项目文件夹；列表/概览读会话 workspace 根下的相对路径。
2. **`ctx.server.post` 不存在**：host 侧 RPC 走 TypertRemoteService + `@Remote`（wire 命名空间 `metaAgentMin`），Gateway 自动发现；client 侧经 `ctx.connection.rpc.call('/api', 'metaAgentMin/createProject', { args })` 调用。
3. **state.md 是 markdown 表格**（阶段/状态/断点/证据），解析按表格行做，不是扁平 YAML key。
4. **scaffold-manifest 是 `.md`**（markdown 表格），不是 `.json`——与 meta-agent 项目约定一致（D-015/017）。
5. **client 模块须为 `__ModuleLoader__.load` 工厂包装**：普通 ESM exports 不被 loader 接受；`build.mjs` 把 tsc 的 CJS 产物合并成单文件工厂格式（本地 require 重写为 `__local`，react 等交给模块表 require）。
6. **workspaceFiles.read 返回 `{ ok, value: { text, lines, eof } }` 信封**，需按 lines/eof 分页拼接；list 条目是 `{ name, type }`，type 为 `'directory'`。
7. **main 是 root scope 无会话绑定**：会话 id 经注册选项 `inject: () => ({...})` 注入，取 `ctx.sessions.list.getSnapshot()` 的第一个活会话。

## 构建

```bash
npm install && npm run build   # 生成 lib/index.js、lib/client.js
```

## 安装

```bash
dsh plugin --profile web add /path/to/dsh-meta-agent-min
```

## 功能

1. **侧栏入口 → 项目列表 → 新建表单 → Generate → 项目概览** 三态面板
2. **项目存储目录可选**：表单「项目存储目录」——默认 workspace 根，可「选择目录…」（archify 模式 `uiWorkspace.pickDirectory`，桌面壳优先）指定任意目录
3. **Generate 注册 DSH Web sidebar workspace**：`workspaceRegistry.create(<项目目录>, <项目名>)`——左侧栏 workspaces 出现以项目名命名的 workspace，会话创建在该 workspace 下（`sessionController.create({workspaceId})`，产品级入口；注册失败自动回退 cwd 模式）
4. **项目列表双来源**：workspace 根扫描 + sidebar workspaces 注册项（自定义目录的项目从注册项读，与根扫描去重）
5. **概览按项目路径解析**：读取 scope 自动找 cwd 覆盖项目路径的会话（根下项目用根会话、自定义目录项目用其自身会话）
6. **workspace 根钉住**：面板根 = 活会话中段数最少的 cwd（原始根会话），不随 Generate 项目会话漂移

## 验证步骤

1. 侧栏出现「Meta-Agent」行 → 点进看到项目列表（会话 workspace 根下各子目录的 state.md）。
2. 「新建项目」→ 填名称 → Generate：host RPC（重启后）或 client 直连回退创建 cwd=workspace 根的会话并投 bootstrap 指令，agent 在会话里建项目骨架。
3. 回到列表 → 新项目卡片出现 → 概览显示当前步骤/文件清单/配置。
4. 刷新页面数据仍在（读真实文件）。

## 当前验证状态（2026-12-12 首轮）

| 项 | 状态 |
|---|---|
| TypeScript 双半编译 | ✅ lib/index.js、lib/client.js 生成，语法校验通过 |
| 插件安装 | ✅ plugin_manager install_bundle → applied（profile 已链接） |
| client 模块格式 | ✅ `__ModuleLoader__.load` 工厂包装，本地 require 已重写 |
| host 模块加载 | ✅ node 下可实例化（class + @Remote 装饰器就位） |
| host 服务注册（metaAgentMin） | ⏳ 需重启 DSH——当前进程启动早于安装（00:03 vs 00:36） |
| 侧栏/主面板渲染 | ⏳ 需登录态浏览器验证（本会话浏览器无凭据） |

**第一轮操作**：重启 DSH Web（host 半边加载）→ 刷新页面 → 侧栏点 Meta-Agent。
预期控制台无报错；若 host RPC 端点未认领（重启后仍无 metaAgentMin 服务），Generate 会自动走 client 直连回退，主链路不受阻。
