# Meta-Agent 技术设计文档 v0.2（全文）

> 定位：承载 PRD 与 UI 之外的所有**技术实现**——插件结构、写盘通道、解析口径、slot 共存、机制事实核实。PRD v0.10 §9/§10 引用本文。
> 状态：F-05-07 已作废（`ctx.fs` 可写）；§6 写盘通道按 alpha.4 重写；`Session.create` 弃用适配已列入。
> 基座：**DSH 0.2.3-alpha.4**（版本策略锁定，不降级）。

## 1. 文档职责与边界

- 本文件回答"**怎么实现**"；PRD 回答"**是什么、用户可见什么**"；UI 文档回答"**怎么布局**"；PIPELINE 回答"**怎么编排**"。
- 三层权威链：产品口径以 PRD v0.10 为准 > 步骤细节以各步骤定义文档为准 > 编排与纪律以 PIPELINE 为准。**本文件在技术实现层为准据，但不得与 PRD 的产品原则冲突**（外壳三原则：不改资产、决策走会话、可写自身配置）。

## 2. 待重核事项

### 2.1 F-05-07 结论：作废，`ctx.fs` 可写

**原断言（SPEC-05 F-05-07）**："host 插件侧不存在 `ctx.http`/`ctx.fs.writeText` 等写盘 API；`workspaceFiles` 明确只读。推论：一切写盘必须由会话内 agent 完成。"

**结论：该断言不成立，作废。**

**证据**：

1. **`ctx.fs` 是真实的 host 侧文件系统 seam，含写能力**。`FileSystem` 抽象类明确定义了 `writeText`（原子创建或替换 UTF-8 文本）与 `editText`（原子字面编辑），均支持可选的版本守卫。这是平台的一等服务定义，不是第三方扩展。
2. **`workspaceFiles` 的"只读"指的是 Remote 只读接口**（`readBytes`/`list`/`stat`/`changes`），官方 `@deepseek-ai/dsh-api-workspace-files` 确实"exposes no mutation operation"。但**写路径走 `ctx.fs.writeText`，不经过 `workspaceFiles` Remote**。一个第三方编辑器的实现文档明确写了："writeWorkspaceFile() ← 唯一走 ctx.fs 的一条……`ctx.fs.writeText(target, content, intent, signal, policy)`"。
3. **F-05-07 的 spike 大概率只探了 Remote 层**，把"Remote 无 mutation"误判为"host 插件无写盘 API"。这是探测范围不足，不是平台限制。

**对产品口径的影响**：**无。** PRD v0.10 §9 的三条业务原则不变：
- 外壳不改资产库（防双写）——仍然成立，这是**产品决策**，不是技术限制；
- 决策走会话——仍然成立，这是**交互设计**，与写盘能力无关；
- 可写自身配置——现在**技术路径更直接**：bootstrap-config、注册表可直接走 `ctx.fs.writeText`，不需要起会话让 agent 代写。

**对技术实现的影响**：
- 资产写入（`docs/` 下设计文档、状态、审计）**仍建议走会话内 agent**，因为那是 agent 的职责，且需要方法论纪律（增量 diff、白名单、评审单）。但这是**选择**，不是**被迫**。
- 自身配置写入（`docs/bootstrap-config.json`、`workspaces.jsonl`）**可直接走 `ctx.fs.writeText`**，由 bootstrap 阶段的外壳/主会话完成，无需额外起 agent 会话。

### 2.2 alpha.4 其他待决（PRD §12 技术项）

模型策略选型、计费与 Token 经济、CI/CD 适配器清单、自动化 L0–L4 判定标准、审计 action 枚举、执行地图状态枚举、插件结构与解析口径——逐项在本文件后续章节定，PRD 不重复。

## 3. 插件结构（从 SPEC-05 迁移）

```
meta-agent-shell/                 # bundle 目录（工作区内建造，验证后安装）
  package.json                   # dsh.bundle.patch + dsh.client(platform/inject)
  cordis.patch.yml               # insert 一行:id=meta-agent-shell
  index.js                       # apply():ctx.effect 注册资源+cleanup
  client.js                     # 浏览器 lazy factory → slot 注册
  locale/{en,zh}.json            # meta.title/description + UI 文案
  icon.svg                       # 原创图标(≤256KiB,包内)
  src/pages/                     # React 组件+数据读取
  docs/DETAIL.md                 # 插件详情页
```

- **技术路线**：DSH 客户端插件（同 archify 机制：package.json `dsh.client` + `./client` 导出 + slot 注册），**不起独立 web server**（挂载基座）。
- **slot 共存策略**：`sidebar.panellist`（list kind，可多插件共存）vs 抢 `sidebar` 本身（single kind，独占）——**选前者**，避免与官方/其他侧栏插件冲突；子席位注册必须在 `ctx.slots.inject('sidebar', ...)` 之后，否则 `slot is not declared`。
- **安装纪律**：装一个→重启→验证→再装下一个；rc 基座禁批量。

## 4. 数据解析口径（从 SPEC-05 迁移）

| 数据 | 文件 | 解析口径 |
|---|---|---|
| 断点+阶段进度 | `docs/state.md` | 表格行：阶段/状态/断点描述/证据引用 → 组级+子节点级进度 |
| 决策线摘要 | `docs/decisions/` | 表行：日期/决策ID/决策/来源（recovered/new 染色）最近 N 条 |
| 过程线 | `docs/memory/runs.md` | 表行：阶段/runID/参与agent/耗时 → 最近 run 列表 |
| 过程地图 | `docs/execution-map.md` | 阶段 8 后存在：节点+依赖+状态染色（等待/运行/成功/失败/待人工/环境） |
| 项目注册表 | `workspaces.jsonl`（全局） | append-only；**写入方=bootstrap 阶段 `ctx.fs.writeText`，外壳只读** |
| bootstrap 配置 | `docs/bootstrap-config.json` | 方法论四组件/交付类型/复杂度初值/接手标记/项目文档位置；写入走 `ctx.fs.writeText` + 版本守卫 |

> 解析容错：缺失/格式错误/字段真缺必须分类归因，对应 PRD §9 诚实口径六类，不得静默补默认值。

## 5. 机制事实（从 SPEC-05 迁移，F-05-08）

- **`ask_user_question` 是会话内工具**：client 侧不能直接调用；三态门禁必须由主会话 agent 发起，外壳只回显+"去会话"入口。
- **`DELEGATED_CALLER` 限制**：归属其他 agent 的存活子级不能向用户提问——subagent 不得发起门禁决策。
- **`session.create` 已弃用**（alpha.4）：不得作为新建流程的设计前提；替代见 §6.3。

## 6. 写盘通道

### 6.1 能力矩阵（基于 alpha.4 实测 + 平台文档）

| 写目标 | 通道 | 执行方 | 约束 |
|---|---|---|---|
| 资产文件（`docs/` 设计文档/状态/审计/决策） | 会话内 agent 写工具 | agent（developer/reviewer/bootstrap 等） | 方法论纪律（白名单、增量 diff、评审单）；`ctx.fs` 可写但**不直接使用**，保持 agent 责任边界 |
| 自身配置（`docs/bootstrap-config.json`） | `ctx.fs.writeText` 或会话内 agent | bootstrap 阶段主会话 | 版本守卫（`replaceIfVersion`）防并发覆盖；写入后需确认 |
| 全局注册表（`workspaces.jsonl`） | `ctx.fs.writeText`（append 模式需自行实现） | bootstrap 阶段主会话 | append-only；**外壳只读**（产品原则不变） |
| 门禁裁决（`docs/gates/*.json`） | 会话内 agent 写工具 | 主会话 agent（门禁 SOP 发起方） | 不可覆盖；`gateId` 唯一 |

### 6.2 `ctx.fs.writeText` 用法要点

```ts
// 原子写，带版本守卫（推荐用于配置类文件）
await ctx.fs.writeText(target, content, {
  kind: 'replaceIfVersion',
  version: currentVersion  // 从上次读或写结果获取
}, signal, sandboxPolicy)
```

- **版本守卫**：`replaceIfVersion` 在版本不匹配时返回 `FS_STALE_VERSION`，防止并发覆盖。
- **无条件写**：省略 `expected` 则无条件覆盖，**不推荐用于配置/注册表**（会静默覆盖他人修改）。
- **沙箱策略**：`sandboxPolicy` 参数传入当前会话的 `sandboxPolicy.resolve({ session })`，确保写不越界。

### 6.3 `Session.create` 弃用后的新建流程

alpha.4 将 `dsh-session` 拆分为 `SessionStore` / `SessionData`，`Session.create` 被弃用。新建项目的会话创建**不得使用 `Session.create`**。

**替代方案（二选一，技术设计阶段确定）**：
1. `SessionStore` 的新建接口（需查 alpha.4 升级指南的具体 API 名）；
2. Host 侧 `ctx.sessions.create()`（若存在且未被弃用）。

**产品口径不变**：页面 2 的 Generate 三态（创建中/成功/失败）不变，只是底层调用换新接口。

### 6.4 `ctx.emit()` 语义变更对 execution-map 的影响

alpha.4 的 `ctx.emit()` 现在**运行所有 listener，同步错误聚合为 `AggregateError` 抛出**，异步 rejection 记入各自 listener 日志。

**execution-map 事件驱动更新的约束**：
- 不得依赖 `ctx.emit()` 的同步抛错行为来触发偏差路由或状态回滚；
- 改为监听具体事件（`task.dispatched`、`task.returned`、`gate.passed` 等），每个 listener **自行处理错误并记录**，不依赖统一捕获；
- 事件处理失败时，execution-map 该条目的状态标记为"更新失败（待人工）"，不静默丢弃。

### 6.5 冒烟清单新增项（alpha.4 适配）

SPEC-04 §六冒烟清单追加一条：

> **0. 基座升级后先跑 `dsh-upgrade-plugin` 技能**，修复因兼容性无法加载的已安装插件；再执行原有冒烟项。

## 7. 验收口径（从 SPEC-05 迁移）

1. 插件安装后渲染真实数据（非 mock）；
2. 只读核验：渲染全程零写资产（grep 插件代码无资产写调用）；
3. 主题 token 对齐（--dsw-alias-*），locale 路由；
4. 资源 cleanup 正确（卸载无残留）；
5. 安装纪律：装一个→重启→验证→再装下一个；
6. 基座升级后先跑 `dsh-upgrade-plugin` 再跑冒烟。

## 8. 变更记录

- v0.1：骨架建立；从 SPEC-05 迁移插件结构/解析口径/机制事实/验收口径；F-05-07 标待重核。
- **v0.2（本版）**：F-05-07 作废（`ctx.fs` 可写，附证据）；§6 写盘通道按 alpha.4 重写（能力矩阵、`writeText` 版本守卫、`Session.create` 弃用适配、`ctx.emit()` 语义变更约束、冒烟清单加 `dsh-upgrade-plugin`）；§5 机制事实补 `session.create` 弃用；§4 注册表写入方改为 `ctx.fs.writeText`。
