# Meta-Agent 技术设计文档 v1.1

> 定位：承载 PRD/UI 之外的所有**技术实现决策**。PRD v0.10/v0.11、SPEC-02 §十三、SPEC-05 §〇 均引用本文。
> 刻度：**架构级 + 关键决策级**——定“模块写在哪、怎么调、失败怎么办”；不定代码组织、函数签名、React 组件拆分。
> 权威链：产品口径以 PRD 为准 > UI 布局以 UI v2.2 为准 > 外壳实现以 SPEC-05 为准 > **技术实现以本文为准**。
> 状态：v1.0 **已闭环**——S1–S4 spike 全部完成并回填（DSH 0.2.3-alpha.4，web profile），无待定技术项。

---

## 0. 文档职责与边界

| 文档 | 回答什么 | 本文与它的关系 |
|---|---|---|
| PRD v0.10/v0.11 | 产品是什么、用户可见什么 | 本文不重复产品定义，只实现它 |
| UI v2.2 | 怎么布局、组件长什么样 | 本文不重复 UI，只定“UI 要的数据从哪来、怎么算” |
| SPEC-01~05 | 规范层（切片/文件约定/偏差/集成/外壳） | 本文引用，不重复；冲突时以 SPEC 为准 |
| PIPELINE v2.2 | 怎么编排、派单纪律 | 本文不碰编排，只碰“外壳与存储的实现” |
| **本文** | **怎么实现**：分层、模块、接口、选型、失败、迁移 | — |

**边界一句话**：本文只覆盖**外壳（DSH 插件）+ 存储（注册表/配置）+ 数据解析 + 会话创建**四块的技术实现。方法论技能、切片算法、偏差路由的内部实现归各自 SPEC，本文只定“外壳如何调用/消费它们”。

---

## 1. 架构分层（spike 实证后定稿）

```
┌─────────────────────────────────────────────────────────────┐
│  DSH 基座 0.2.3-alpha.4（web profile）                        │
│  ┌───────────────────────┐   ┌────────────────────────────┐ │
│  │ Host 半（Node 侧）      │   │ Client 半（浏览器制品）      │ │
│  │ · ctx.fs（workspace-write│   │ · slot 注册（sidebar.panellist）│
│  │   沙箱，可写 workspace 内）│   │ · React 组件（列表/概览/详情）│
│  │ · ctx.storageDomain    │   │ · 只读渲染 + 发起会话          │ │
│  │   （meta_agent domain）│   │ · 无裁决控件                  │ │
│  │ · sessionController    │   │                              │ │
│  │ · ctx.slots            │   │                              │ │
│  └───────────┬───────────┘   └──────────────┬─────────────┘ │
└──────────────┼──────────────────────────────┼───────────────┘
               │ 写/读                         │ 读（只读投影）
               ▼                              ▼
┌──────────────────────────┐   ┌──────────────────────────────┐
│ 全局存储（外壳自身配置）    │   │ workspace 资产（L3 文件约定）  │
│ · meta_agent domain       │   │ · docs/state.md               │
│   $DSH_HOME/storages/     │   │ · docs/decisions/             │
│   meta_agent.json         │   │ · docs/audit/events.jsonl     │
│ · 注册表（registry 表）    │   │ · docs/memory/runs.md         │
│ 写入方：外壳 Host 侧       │   │ · docs/execution-map.md       │
│                           │   │ · docs/bootstrap-config.json  │
│                           │   │ · docs/scaffold-manifest.md   │
│                           │   │ · docs/intake/*（0T）         │
│                           │   │ · docs/gates/*                │
│                           │   └──────────────────────────────┘
│                                         ▲
│                                         │ 写（资产，走 agent）
│                               ┌─────────┴─────────┐
│                               │ 会话内 agent       │
│                               │ （方法论纪律）      │
│                               └───────────────────┘
```

**分层结论（spike 实证，定死）**：
- **资产写走会话内 agent**（选择，非被迫）——资产需方法论纪律；
- **自身配置写走外壳 Host 侧**：`bootstrap-config.json` 走 `ctx.fs.writeText`（workspace 内），注册表走 `ctx.storageDomain`（`$DSH_HOME/storages/meta_agent.json`）；
- **Client 半只读渲染**，只发起会话，不写任何东西；
- **Host 半是唯一触达 `ctx.fs` / `ctx.storageDomain` / `sessionController` 的层**；
- **沙箱事实**：`ctx.fs` 为 `workspace-write` 模式，workspace 内可写、外被拒（`FS_SANDBOX_DENIED`）；写路径是 `fs.resolve(path)` 得 opaque `FsTarget`，再 `writeText(target, content)`。

---

## 2. 模块清单与职责边界

| # | 模块 | 侧 | 职责 | 不做什么 | 依赖 |
|---|---|---|---|---|---|
| M1 | **插件入口**（host apply） | Host | 注册资源、cleanup、声明 panellist、初始化 `meta_agent` domain | 不解析数据、不渲染 | `ctx.effect`/`ctx.slots`/`ctx.storageDomain` |
| M2 | **slot 注册器** | Client | `inject('sidebar.panellist')` 注册条目 + `inject('main')` 配对主面板 | 不写数据 | M1 声明的席位 |
| M3 | **项目列表视图** | Client | 渲染项目卡、空态、统计带 | 不枚举项目（数据来自 M5） | M4、M5 |
| M4 | **项目概览视图** | Client | 渲染 HERO、5 组两级流程条、详情区、面包屑 | 不裁决、不写 | M5、M6 |
| M5 | **数据读取编排层** | Client | 调 Host 读接口，聚合 state/decisions/memory/execution-map/bootstrap-config，输出视图模型 | 不做解析（解析在 M7） | M7、Host 读接口 |
| M6 | **会话发起器** | Client→Host | 把“进入会话/发起裁决”转成 Host 侧 sessionController 调用 | 不写资产、不裁决 | M1、M10 |
| M7 | **解析层** | 共享（纯函数） | md/json → 结构化视图模型，含六类缺失归因 | 不做 IO、不写 | 无（纯函数） |
| M8 | **注册表服务** | Host | 读写 `meta_agent` domain 的 registry 表（append-only） | 不碰资产 | `ctx.storageDomain` |
| M9 | **配置服务** | Host | 读/写 `bootstrap-config.json`（`ctx.fs`，workspace 内） | 不碰资产 | `ctx.fs` |
| M10 | **会话创建服务** | Host | `sessionController.create` → `resolveAgent` → `agent.followup` → `sessions.flush` | 不决定业务 | `ctx.sessionController`/`ctx.sessions` |
| M11 | **审计只读消费** | Client | 读 `events.jsonl` 供统计；**不写** | 不写 | M7 |

**边界要点**：
- M7 纯函数，可单测；六类归因集中实现；
- M5 是唯一聚合层，避免各视图各读各的；
- M6/M10 分离：Client 表达意图，Host 真正调 sessionController；
- M8/M9 是仅有的两个“外壳写”模块，只写自身配置。

---

## 3. 接口契约（spike 修正后）

### 3.1 Host 读接口（M5 → Host）

**列表视图模型契约（T1.3 定稿，M3 消费 `listProjects` 的返回——与单项目 `readProjectView` 两套，勿混）**：

**M5 资产类型（T1.5 扩展）**：除单文件资产（readAsset）外支持 `listDir: true` 资产——Host `listDir(ctx, projectPath, relDir)`（ctx.fs.listDir 已验证存在）→ 文件名列表；按 pick 规则选文件：`latest-version`（PRD-vNN.md 字典序最新，PRD §8.2 版本化）/ `all-md`（tactical `<上下文>.md` 多文件聚合，逐上下文一行）；详情资产（prd/tactical/hygiene）路径按权威出处（PRD §8.2 / PIPELINE 阶段 5/6），**不许凭印象发明路径**。

```js
{
  schemaVersion: 1, ok: true,
  data: {
    projects: [{
      id, name, path,
      currentStep,        // 当前步（该项目 state.md 解析）
      nodeTitle,          // 当前节点名（"Bootstrap" / "战术 DDD"…）
      projectState,       // 项目级（T1.3 修复分离）：'in_progress' | 'completed' | 'rejected' | 'empty'——统计带用
      nodeState,          // 当前节点五态——badge 用（与 projectState 分离，同字段两语义必歧义）
      groupState,         // 组级五态（卡片状态点）
      progress: { done, total }, // 迷你进度条：完成/适用（not-applicable 不计入，口径同 M7 aggregateGroup，M3 不重算）
      token,              // Token 总耗（可 null——无数据 ≠ 0）
      createdAt,          // 登记时间（注册表 ts）
      completedAt,        // 完成时间 ISO 字符串（可 null——统计带**耗时**原料：medianCompletionTime = completedAt − createdAt 中位数）
      lastDelivered,      // 最近交付摘要（hover 预览，可 null——null 隐藏不硬凑）
    }],
    stats: {
      total, completed, running, rejected, other, // other 兜底：第四种及以上项目级状态（paused/archived/empty/未知）——total = 四项之和，契约位置已留
      medianCompletionTime, // **耗时**（completedAt − createdAt）中位数，毫秒——PRD §7.6「完成时间（效率）」是 duration 不是绝对时间戳；视图层格式化成“6.2 天”
      totalToken,           // 可 null
      pendingCount,        // 待决策收件箱计数（数据源待 T2.x，先 0/null，不发明）
    },
  },
  missing: []
}
```

**列表三态语义（T1.3 硬要求）**：加载态（pending → 骨架屏非转圈）/ 空态（`projects.length===0` 且 ok:true 且无 missing → 大引导 onboarding）/ 错误态（ok:false → 按 code 人话 + 重试，**F1 registry-unavailable ≠ 空态——「没有项目」与「读不到注册表」视觉必须不同**）/ 部分失败（ok:true 有 missing → 可用项目正常渲染 + 顶部归因条；**partial 优先于 empty**——projects 空但有 missing 时归因必须可见，藏进空态会隐藏失败）。Token 无数据显示 `—` 不显示 0（PRD §9 诚实口径）。

**统一返回信封（所有 Host 接口，M5/M3/M4 消费）**：成功 `{ ok: true, data }`；失败 `{ ok: false, code, message, detail? }`——code 是稳定归因码（视图层按 code 渲染，不解析 message），detail 可选携带原始片段（如解析失败的 state.md 片段）。M5 拿到信封直接透传归因，不自行发明字符串。

**归因 code 总表（视图层唯一认这张表，不分接口认）**：

| code | 侧 | 中文描述 | 视图层渲染建议 |
|---|---|---|---|
| `not-reached` | 读/解析 | 阶段未走到（项目还没进到该阶段） | 灰色「未走到」 |
| `skipped-optional` | 读/解析 | 可选件被跳过（配置显式关闭） | 灰色「已跳过（可选）」 |
| `type-disabled` | 读/解析 | 该交付类型不启用此件 | 灰色「本类型不适用」 |
| `not-generated` | 读/解析 | 文件未生成（agent 还没产出） | 琥珀「未生成」 |
| `parse-failed` | 读/解析 | 解析失败（畸形内容） | 红「解析失败」+ detail 片段引用 |
| `field-missing` | 读/解析 | 字段真缺（生成件里缺必填字段） | 琥珀「缺字段：{detail}」 |
| `registry-unavailable` | 读（F1） | 注册表不可用（未初始化/损坏） | 列表空态「注册表不可用」+ 重试 |
| `read-failed` | 读 | 文件存在但读取 IO 失败（权限等）/ 参数缺失（readers 未注入） | 错误态「读取失败」+ 重试 |
| `schema-rejected` | 写 | 写前校验拒绝（必填缺失/坏记录） | 错误态「登记被拒：{message}」 |
| `duplicate-key` | 写 | 重复登记（append-only 冲突） | 错误态「项目已登记」 |
| `write-failed` | 写 | 落盘失败（domain backend / fs.writeText） | 错误态「写入失败」+ 重试 |
| `domain-closed` | 写 | domain 句柄已关（卸载后调用） | 错误态「外壳未初始化」 |
| `sandbox-denied` | 写（F9） | workspace 外写被沙箱拒 | 错误态「路径越界」+ 精确上报，不重试 |

新增 code 必须先入本表再写进接口——视图层只认本表。

| 接口 | 输入 | 输出 | 失败 |
|---|---|---|---|
| `readAsset(projectPath, relPath)` | 项目路径 + 相对路径（内部 `fs.resolve` 成 FsTarget） | 文本 + mtime | 六类归因之一，不抛 |
| `readRegistry()` | — | registry 表全量记录 | 空列表 + 归因（未初始化/损坏）——信封 `{ok:false, code:'registry-unavailable', detail}` 或按六类细分 |
| `readConfig(projectPath)` | 项目路径 | bootstrap 配置对象 | 归因（未生成/字段缺） |
| `listProjects()` | — | 注册表 + 每项目 state 摘要 | 部分失败时“可用项目 + 失败项目归因” |

### 3.2 Host 写接口（M8/M9 → Host）

| 接口 | 输入 | 输出 | 约束 |
|---|---|---|---|
| `appendRegistry(record)` | `{id, ts, path, name, state_ref}` | ok / 归因 | 先 `registryRecordSchema.parse(record)`（**写时拦截，M8 自行前置**——domain 写入阶段不拦坏记录，见 §3.5 边界记录）→ `getDomainHandle().table('registry').put(key, record)`；append-only；重复 key 拒绝；**运行时失败返回归因，不炸插件** |
| `readRegistry()` | — | registry 表全量记录 | 句柄经 `getDomainHandle()` 取；未 open（apply 未运行/已卸载）时**同步抛错**；空列表 + 归因（未初始化/损坏） |
| `writeConfig(projectPath, config)` | 配置对象 | ok / 归因 | `fs.resolve` → `writeText`；覆盖式；写前校验必填；workspace 外写返回 `FS_SANDBOX_DENIED` 并上报（F9） |

**FsTarget 修正**：S1 证实 `ctx.fs` 的写入口接收 `fs.resolve(path)` 返回的 **opaque FsTarget**，不是裸路径字符串。M8/M9 契约内部一律先 resolve 再写；对外接口仍收路径字符串，resolve 在模块内完成。

**写接口归因枚举（与读侧六类正交，M8/M9 共用）**：`schema-rejected`（写前校验拒绝）/ `duplicate-key`（重复登记，M8 专用）/ `write-failed`（落盘持久化失败，domain backend 与 fs.writeText 通用，不分存储后端）/ `domain-closed`（句柄已关，M8 专用）/ `sandbox-denied`（F9）。写接口同样走统一信封（§3.1）：`{ok:false, code, message, detail?}`，不抛给插件主体（运行时 fail-loud 走归因，不炸插件）。

### 3.3 会话接口（M6 → M10）

| 接口 | 输入 | 输出 | 实现（S4 定稿） |
|---|---|---|---|
| `createProjectSession(config)` | 新建配置 | `{sessionId, agentPreset}` / 归因 | `sessionController.create({sessionId?, workspaceId?\|cwd})` → `resolveAgent(sessionId)` → `agent.followup(createUserMessage({content:[{type:'text',text:prompt}]}))` → `sessions.flush(agent.session)` |
| `openNodeSession(projectPath, nodeId)` | 项目 + 节点 | sessionId / 归因 | 同上，prompt 只含“打开节点”指令，不含裁决 |

**通道定档（S4 遗留，已拍板）**：统一用 `sessionController.create`，**不用 `agents.create`**。理由：会话是用户可感知的会话（进侧栏列表、可 resume），`sessionController` 是产品级入口，preset 与 workspace 放置语义一致。

### 3.4 解析接口（M5 → M7）

**签名（带 context 的纯函数，T1.1 定稿）**：

```js
parseState({ text, exists, context }) → { schemaVersion, ok, data, missing }
parseConfig({ text, exists, context }) → { schemaVersion, ok, data, missing }
parseScaffold({ text, exists, context }) → { schemaVersion, ok, data, missing }
```

- 仍是纯函数（无 IO、无全局态、可单测）；`text` 是文件内容字符串，`exists` 是文件存在性（M5/Host 传入，解析层据此判「未生成」——纯字符串进拿不到存在性）；
- `context` 至少含：`currentStep`（当前步序，判「未走到」）、`config`（方法论开关/交付类型，判「可选跳过/类型不启用」）、`gateVerdict`（门禁裁决，判驳回回退）、`typeDisabledSteps`（M5 判 type-disabled 后回传）、`skippedOptionalSteps`（M5 判 skipped-optional 后回传）——两类「不适用」原因都经 context 注入，节点输出带 `notApplicableReason: 'skipped-optional' | 'type-disabled'` 供 UI 悬停显示原因（PRD §7.1，两种原因在数据层可区分）；
- 输出信封：`{ schemaVersion: 1, ok: true, data, missing }` 成功；`{ schemaVersion: 1, ok: false, code, detail, missing }` 文件级失败——**解析失败也返回结构，不 throw**；`missing` 成功时也可能非空（部分字段缺）；
- `missing` 每项 `{ code, field?, detail? }`，code 用稳定 kebab-case 字符串，`detail` 带原始片段引用（行号/片段），不吞原文；
- 节点输出结构：`{ step, title, twoState, fiveState, notApplicableReason?, breakpoint, evidence }`——**`notApplicableReason?: 'type-disabled' | 'skipped-optional'` 只在 `fiveState === 'not-applicable'` 时存在**（契约字段，不是实现细节；视图层按 fiveState 判是否读 reason）；
- **状态列值无法识别**（非两态、非 ✅/⏳，如派生态“待审批”误写入）→ 记 `missing: {code:'field-missing', field:'状态', detail:原始单元格}`，节点 `twoState` 兜底 `not-started` 渲染——**不静默降级**（PRD §9 诚实口径：缺失必须分类归因，不得静默补默认值）；
- 0T 裁决（T1.1 收尾，架构组建议 (a)）：**0T 不占独立行**——接手项目用 step 0 行表达变体，接手标记经 `config.intake` 判（parseConfig 已提取）；state.md 出现 0T 行按 parse-failed 报（契约违规，诚实报错）；

**六类归因判定边界（T1.1 定稿，分两层）**：

| 归因 | 谁判 | 依据 |
|---|---|---|
| `not-reached` 未走到 | **M5**（或解析层拿 `context.currentStep` 判） | 节点步序 > 当前步 |
| `skipped-optional` 可选跳过 | **M5**（或解析层拿 `context.config` 判） | 方法论开关 |
| `type-disabled` 类型不启用 | **M5**（或解析层拿 `context.config` 判） | 交付类型 |
| `not-generated` 未生成 | **解析层**（拿 `exists`） | 文件不存在 |
| `parse-failed` 解析失败 | **解析层** | 格式坏、表格列缺、JSON 坏 |
| `field-missing` 字段真缺 | **解析层** | 解析成功但必填字段空 |

解析层输出「原始事实 + 解析类归因」（后三类）；前两类需业务上下文，由 M5 判——硬塞进纯函数会让单测不可控。

**M5 判 skipped-optional / type-disabled 的判定依据（T1.2 定稿，防两边各发明一套）**：`context.config`（parseConfig 输出的配置对象）——`skipped-optional`：方法论开关显式关闭（`config.flags.memory/skills/constitution/pipeline === false` 且该项目走到该步）；`type-disabled`：交付类型不启用该件（`config` 无对应类型启用声明，交付类型枚举归 SPEC-02 §一）。**判定字段以本节为准**：M5 从 `config.flags` 与交付类型判，不新增 config 字段；config 缺省（无文件/解析失败）时两类都不判，按 not-generated 兜底。

**判定映射表（T1.2 立契约位置，T3.3 前填实——第二批 step-scoped 资产上线前必须定稿）**：

| 判定 | 依据字段 | 映射（step → 归因） | 状态 |
|---|---|---|---|
| `type-disabled` | `config.delivery` | 交付类型 → 不启用的 step 集合（如 `delivery:'backend'` → step 2 UI 原型不适用） | ⬜ 待 T3.3 填实（PRD §7.2 步骤表「【可选】」标记 + 交付类型枚举推导） |
| `skipped-optional` | `config.flags.memory/skills/constitution/pipeline` | 开关 false → 该方法论组件覆盖的 step 集合 | ⬜ 待 T3.3 填实（方法论组件 ↔ step 覆盖表归 PIPELINE §方法论载体） |

空表不是“没有契约”，是“契约位置已立、映射待填”——第二批 step-scoped 资产（decisions/memory 等）上线前此表必须填实，否则 M5 与 parseConfig 各发明一套字段名。

**归属定稿（T1.1，二选一已决）**：**组状态聚合 + 两态→五态派生都放解析层**（产品规则，确定、可测、视图层不重复实现）：
- `parseState` 输出 `data.groups[]`（**5 组按 PRD v0.12 §7.1 写死**：1 准备 [0] / 2 产品定义 [1,2] / 3 设计与架构 [3–7] / 4 拆解切片 [8,9] / 5 开发交付 [10–14]；组状态聚合，组内 驳回>进行中>未开始>完成，全不适用→不适用；**组内 applicable 节点全完成且无 rejected/in_progress/not-started → 组 completed（not-applicable 不参与判定——completed+not-applicable 混合判 completed）**；组对象含 `stages`（子节点过滤依据）+ `progress: {done, total}`（**对象不是比率数字**——PRD 组显示「●4/5」需要 done/total，T1.4 暴露的契约缺口已回改 T1.1）；无节点组 `state:'empty'`，progress `null`）+ `data.nodes[]`（节点，两态→五态派生：未开始/进行中/完成/不适用/驳回回退，后者需 `context.gateVerdict` 与 `context.typeDisabledSteps`/`skippedOptionalSteps`）；
- 五态派生规则（信任文件两态）：`completed`→完成、`in_progress`→进行中、文件标未开始或缺省→未开始、`type-disabled`/`skipped-optional` 归因→不适用（带 notApplicableReason）、`gateVerdict` 驳回→驳回回退。**文件是事实源**：文件说完成而步序超前的不一致数据按文件显示，不静默改写（曾有的「步序>currentStep 强制降级」分支已删——currentStep 只用于 M5 判 not-reached）；
- SPEC-02 §七 两态 vs 真实 fixture「未开始」行的裁决：解析层**容忍**未开始行（映射为 not-started，等价于缺省不在表内）；SPEC-02 两态约束的意图是防「派生态（待审批/驳回回退）写入文件」，「未开始」不算派生态——真实项目 state.md 普遍显式标未开始行，容忍是务实选择；
- 项目 state.md 行数可少于 15（PRD 流程定义 15 节点 0–14，未定义步不在表内），无对应节点的组 `state:'empty'`。

| 接口 | 输入 | 输出 |
|---|---|---|
| `parseState` | text + exists + context | `{groups[], nodes[], missing}`（组聚合 + 五态派生见上） |
| `parseDecisions(dirListing)` | decisions 目录 | 最近 N 条（recovered/new 染色）——第二批（T1.x） |
| `parseMemory(md)` | runs.md | 最近 run 列表——第二批 |
| `parseExecutionMap(md)` | execution-map.md | 节点图 + 染色——第二批 |
| `parseConfig(json)` | text + exists + context | 配置对象 + 字段缺失归因 |
| `parseScaffold(md)` | text + exists + context | 文件清单 |

**parseConfig key 名契约（定稿）**：SPEC-02 §一只写中文描述未定义 JSON key——**key 名以本节为准**：`schema`（配置块 schema 标识，如 `meta-agent-config/1`）/ `delivery`（交付类型）/ `complexity`（复杂度初值）/ `memory` / `skills` / `constitution`（宪法，含 `redlines` 别名兼容）/ `pipeline`（四组件开关）为**必填**（缺失进 `field-missing` missing）；`intake`（接手标记，T2.3 用）/ `docPath`（项目文档位置，T2.3 用）/ `methodologyVersion`（方法论版本快照，bootstrap 阶段写入——T1.4 暴露的生产路径缺口：buildHero 读它但 parseConfig 没提取则永远 null）为**条件字段**（Fresh 项目缺省 null，不进 missing；Takeover 项目由 M10 写入）。M9 写 config 与 M7 读 config 共用此表，key 变更先改本节。

**统一约定**：
- 所有解析返回带 `missing: []`，六类归因按上表分层判；
- 解析不抛异常，畸形输入返回“解析失败 + 原始片段引用”；
- 结构带 `schemaVersion`。

### 3.5 存储 schema（M8，S2 定稿）

```ts
// zod record schema，生产 bundle 声明 zod 依赖
const registryRecord = z.object({
  id: z.string(),
  ts: z.string(),          // ISO
  path: z.string(),
  name: z.string(),
  state_ref: z.string(),
});
// defineDomain({name:'meta_agent', version:1, tables:{registry: domainTable(registryRecord)}})
```

- `UNIT_NAME_RE` 校验：`meta_agent` 通过；version 非负整数；
- open/reopen 时全量校验 stored record，不匹配 schema → `invalid-record` fail loud（点名 table+key）——S2 实证路径（坏记录重开时被拒）；
- **写入阶段即时校验（S2 未触发，README 口径为推断）**：S2 实证 `put` 坏记录可落盘、拒绝在下一次 open 暴露——M8 的 appendRegistry 若需写时拦截，schema 校验须自行前置，不能依赖 domain 写时拒绝（否则坏记录静默写入，下次外壳启动 open 时 fail loud → F1）；
- close 后 `get` 抛 `DomainError('closed')`；卸载时 facility 自动 `closeAll`，无残留。

---

## 4. 关键选型与理由（spike 回填后）

| # | 决策 | 选型 | 理由 | 被否方案 |
|---|---|---|---|---|
| D1 | 资产写通道 | 会话内 agent | 资产需方法论纪律 | 外壳 `ctx.fs` 直接写资产——绕纪律、双写风险 |
| D2 | 配置写通道 | Host `ctx.fs.writeText`（workspace 内） | S1 验证可用；沙箱内写成功 | 让 agent 写——职责错位 |
| D3 | 注册表存储 | `ctx.storageDomain` + `meta_agent` domain | S2 验证可用、Host 独占、agent 不可见、落 `$DSH_HOME/storages/meta_agent.json` | 硬编码绝对路径——不可移植；agent 写——权限/职责问题 |
| D4 | slot 席位 | `sidebar.panellist`（list）+ `main`（keyed）配对 | S3 验证可共存、无冲突、cleanup 无残留 | 抢 `sidebar`（single）——冲突 |
| D5 | 解析位置 | 纯函数，与 IO 分离 | 可单测、归因集中 | 散在视图里——各写一套 |
| D6 | 会话创建 | `sessionController.create` → `resolveAgent` → `followup` → `flush` | S4 验证可用、preset/workspace 语义一致 | `agents.create`——更底层，不记录 preset |
| D7 | 门禁回显 | 只读染色 + 发起权，无裁决权 | 产品原则 | 外壳加审批按钮——绕过 SOP |
| D8 | 缺失归因 | 六类，解析层判，视图层渲染 | PRD §9 诚实口径 | 一律“—”或静默补默认 |
| D9 | 数据聚合 | 单一 M5 聚合层 | 避免口径漂移 | 各视图直读 |
| D10 | 初始 prompt | 结构化块 `<!--meta-agent-config {json}-->` | S4 验证完整到达、可解析 | 纯自然语言——漂移 |
| D11 | 沙箱写边界 | 只写 workspace 内；外写被拒即上报 | S1 实证 `workspace-write` | 试图绕沙箱——不可移植 |
| D12 | CI/CD 对接 | **适配器模式：MVP 零适配器、P1 单适配器、按需扩展** | MVP 阶段 12 证据由手工导入/脚本产出；有真实用户说“我用 X”再加那一个适配器 | 一次支持 N 个工具——边界失控，且无需求 |

---

## 5. 端到端数据流（spike 修正后）

### 5.1 新建 Fresh 项目

```
用户填表 → M6 收集配置 → M10 createProjectSession：
  sessionController.create({cwd}) → resolveAgent → followup(结构化配置块) → sessions.flush
→ 会话内 agent 执行 bootstrap（写 scaffold/state/**bootstrap-config**——**初始写入方=agent**，
  2026-12-16 澄清：PRD §9「外壳可写 bootstrap 配置」指**修正**（覆盖式更新，初始写入是 agent——
  与 §5.1 数据流一致，防双写冲突）
→ 外壳侧检测到项目创建成功（state.md 出现）→ M8 appendRegistry
→ M3 项目列表刷新 → 项目卡出现
```

**bootstrap-config 写入方澄清（批次 2 开工前定）**：初始写入 = **会话内 agent**（bootstrap 写 scaffold/state/config 三件）；**M9 writeConfig 只写「修正」**（bootstrap 后用户改配置的覆盖式更新）——PRD §9「外壳可写 bootstrap 配置」按此口径理解为修正写，不与 agent 初始写双写冲突。M9 读（readConfig，T1.2 已实现）+ 修正写（writeConfig，T2.2）。

**项目创建成功检测机制（定案：轮询）**：外壳侧轮询 `readAsset('docs/state.md')` 反复读到 `ok:true` 为止（bootstrap agent 写出 state.md 的信号），**超时 120s 转失败态**（F5）；可选会话事件加速（dsh session/event 机制）——**T2.4 串联用此机制，别临时发明**。

### 5.2 新建 Takeover 项目

```
用户填表（含文档位置）→ M6 → M10 起会话
→ agent 产 intake-report（阶段映射表）→ 用户逐段裁决（会话内 ask_user_question）
→ 裁决 append decisions → 补全方案审批 → 断点续跑
→ 外壳侧登记 → 项目列表出现
```

### 5.3 打开项目概览

```
点项目卡 → M4 → M5 并行 readAsset(state/decisions/memory/execution-map/config)
→ M7 解析（六类归因）→ 视图模型
→ 渲染 HERO + 5 组两级流程条 + 详情区
→ 点节点 → 详情区切换 → 「进入会话」→ M6/M10
```

### 5.4 门禁回显

```
agent 产 gates evidence+verdict json → 外壳 readAsset(gates/) → M7 解析
→ 详情区门禁块染色 + 待重估项
→ 「发起裁决会话」→ M6/M10（上下文预填）→ 会话内 ask_user_question
→ 外壳不写 verdict，只回显
```

---

## 6. 失败模式与降级

| # | 失败点 | 表现 | 处理 |
|---|---|---|---|
| F1 | 注册表读失败/损坏 | 列表空/不全 | 显示“注册表不可用”+归因 |
| F2 | 注册表写失败 | 新项目未出现 | 显示“登记失败”+重试；项目在 workspace 不丢 |
| F3 | state.md 解析失败 | 进度条缺失 | 归因“解析失败”+片段；不崩 |
| F4 | 会话创建失败 | 无响应 | 三态 + 重试/取消 |
| F5 | bootstrap 未写 state.md | 轮询超时 | 超时阈值 120s + 失败态 |
| F6 | ~~storageDomain 不可用~~ | — | **不触发**（S2 验证可用） |
| F7 | 解析遇未知字段 | 字段被忽略 | 保留原始 + 标“未知字段” |
| F8 | 部分文件缺失 | 某块空 | 六类归因分别渲染 |
| F9 | workspace 外写尝试 | `FS_SANDBOX_DENIED` | 精确上报人类，不重试 |

**原则**：任何失败必须可见、可归因、可操作；不静默补默认值。

---

## 7. 迁移项（对现有 meta-agent-min）

现有 `dsh-meta-agent-min` 的 Host 契约与实测一致（`sessionController.create`/`resolveAgent`/`followup`/`flush`），client 侧 panellist 注册范式也一致。**唯一要改**：它用 `mkdirSync` 直建目录，绕过了 `ctx.fs` 通道；沙箱模式下 `mkdirSync` 能跑但不在 fs 的审计/版本语义里。**迁移项**：
- 目录创建改走 `ctx.fs.resolve` + `writeText`（目录由 `resolve` 隐式建）；
- 配置写入改走 `ctx.fs.writeText`；
- 迁移后跑 S1 的 roundtrip 断言确认。

---

## 8. spike 结论回填（S1–S4 摘要）

| spike | 结论 | 对设计的影响 |
|---|---|---|
| S1 | `writeText`/`editText` 存在；workspace 内写成功、外被 `FS_SANDBOX_DENIED`；`workspaceFiles` 只读 | D2 成立；F6 不触发；FsTarget 修正 |
| S2 | `storageDomain` 可用；`defineDomain({name:'meta_agent'})` 成功；落 `$DSH_HOME/storages/meta_agent.json`；agent 不可见 | D3 选 A；M8 schema 定稿 |
| S3 | `sidebar.panellist`（list）注册成功、与 4 个插件共存、cleanup 无残留 | D4 定；M1/M2 范式定；无需先 inject `sidebar` |
| S4 | `sessionController.create`+`resolveAgent`+`followup`+`flush` 可用；结构化块完整到达 | D6/D10 定；M10 定；选 `sessionController` 非 `agents.create` |

**遗留（不阻塞 v1.0）**：client 侧 DOM 残留未单独断言（下次面板验证顺带确认）；`agents.create` 通道保留为“内部临时 agent”备选，产品级不用。

---

## 9. 待决与归属

**本文已无技术待定项**。以下归其他文档，本文不重复：
- 审计 action 枚举、execution-map 状态枚举（SPEC-02 §四/§七 + M7 解析契约细化）；
- 环境重试阈值（PIPELINE §四）；
- 方法论技能内部实现（各技能文件）；
- 切片算法、偏差路由内部逻辑（SPEC-01/03）。
- **CI 适配器清单**：MVP 空；P1 按首个真实用户工具加一个；适配器接口统一（输入构建/部署配置，输出日志+快照）。

**v1.0 之后才补（非阻塞）**：
- 每个模块输入/输出精确 schema 的完整 zod 定义；
- 性能/并发（单人模式，暂不重点）；
- 打包与安装细节（bundle 结构、cordis.patch 内容、生产构建工具）。

---

## 10. 变更记录

- v0.1：骨架 + 首批决策；11 模块、四类接口、10 选型、四数据流、8 失败模式、4 spike 清单。
- **v1.0（本版）**：S1–S4 spike 全部回填，【spike】清零——① S2 修正 `storageDomain.open(spec)` 形态与 close 语义；② S3 修正 panellist 直接 `inject('sidebar.panellist')`、无需先 inject `sidebar`；③ S4 修正会话通道为 `sessionController.create`+`resolveAgent`+`followup`+`flush`，定档弃 `agents.create`；④ S1 补 FsTarget 与沙箱边界、F9 失败模式；⑤ 新增迁移项（meta-agent-min 改 `ctx.fs`）；⑥ 新增 D11 沙箱写边界；⑦ 新增 §8 spike 回填摘要；⑧ F6 标不触发。
- **v1.1（附录 A，T0.3）**：新增 bundle 落地结构——11 模块各一个落地文件（见附录 A），bundle 位于 `Meta_agent_dev/meta-agent-shell/`；§9「打包与安装细节」的 bundle 结构部分由此落定，生产构建工具仍待批次 1 视 client 代码量决定。
- **v1.2（T1.1 契约并入，本文件为工作版）**：① §3.1 新增**统一返回信封**（`{ok:true,data}` / `{ok:false,code,message,detail?}`）+ **归因 code 总表 12 码**（读侧 6 + registry-unavailable + 写侧 5，各带视图渲染建议）；② §3.2 写接口补写归因枚举（schema-rejected/duplicate-key/write-failed/domain-closed/sandbox-denied，M8/M9 共用）+ M8 写时拦截前置（domain 写时不拦坏记录）；③ §3.4 重写：签名带 context（`{text, exists, context}`）、六类归因判定边界（解析层判 not-generated/parse-failed/field-missing，M5 判另三类）、组状态聚合 + 两态→五态派生归属定稿（放解析层，5 组按 PRD v0.12 §7.1 写死，含组 progress）、parseConfig key 名契约（schema/delivery/complexity/memory/skills/constitution/pipeline/intake/docPath）；④ §3.5 补写入阶段校验未实证边界记录（S2 实证 put 坏记录可落盘）；⑤ 附录 A 补 Host 侧模块加载机制（普通 ESM，M8→M1 相对 import 实证）+ M7 状态更新（实现 + 单测 13/13）。

---

**v1.0 状态**：文档体系闭环，技术待定清零，开发者可开工。唯一“非阻塞遗留”是 client DOM 残留断言，下次面板验证顺带确认即可。

---

## 附录 A：模块 → 文件 → 负责人映射表（T0.3，v1.1）

> bundle 根：`Meta_agent_dev/meta-agent-shell/`（批次 0 已建骨架，11 模块各有落地文件）。
> 「负责人」暂按 §2 的侧归属填角色（文档体系无人名）；人名到位后直接替换角色列。
> 「实现批次」= 开工任务清单中负责实现该模块的任务；T0.1 已交付 M1/M2 可运行骨架。

| 模块 | 落地文件 | 负责人 | 实现批次 | 批次 0 状态 |
|---|---|---|---|---|
| M1 插件入口（host apply） | `meta-agent-shell/index.js` | Host 侧开发 | T0.1 | ✅ 可运行（domain 生命周期已接） |
| M2 slot 注册器 | `meta-agent-shell/client.js` | Client 侧开发 | T0.1 | ✅ 可运行（panellist+main 配对，空白面板） |
| M3 项目列表视图 | `meta-agent-shell/src/pages/m3-project-list.js` | Client 侧开发 | T1.3 | ✅ 实现 + 单测（列表视图模型消费、三态+F1 区分、统计带中位数） |
| M4 项目概览视图 | `meta-agent-shell/src/pages/m4-overview.js`（概览骨架）+ `meta-agent-shell/src/pages/m4-detail.js`（详情区三签名组件）+ `meta-agent-shell/src/shared/duration.js` | Client 侧开发 | T1.4 / T1.5 | ✅ T1.4 骨架（HERO+5 组流程条+详情区容器+面包屑+回看态）+ T1.5 三签名组件（PRD D1-D11 网格/战术六件套/hygiene 七项总表，缺件琥珀） |
| M5 数据读取编排层 | `meta-agent-shell/src/pages/m5-read.js`（Client 编排）+ `meta-agent-shell/src/host/host-read.js`（Host 读接口） | Client 侧开发 | T1.2 | ✅ 实现 + 单测（注入式 readers、并行读、视图模型、部分失败归因） |
| M6 会话发起器 | `meta-agent-shell/src/pages/m6-session-launcher.js` | Client 侧开发 | T2.4 | ✅ 实现 + 单测（createProjectFlow 轮询检测+登记+三态+超时不取消） |
| M7 解析层（纯函数） | `meta-agent-shell/src/shared/m7-parse.js` | 共享（解析层） | T1.1 | ✅ 实现 + 单测 13/13（真实 fixture；parseState/parseConfig/parseScaffold；PRD 组定义） |
| M8 注册表服务 | `meta-agent-shell/src/host/m8-registry.js`（+ `src/shared/registry-schema.js` 打破循环依赖） | Host 侧开发 | T2.1 | ✅ 实现 + 单测（schema.parse 前置、重复 key 拒绝、写失败归因信封不抛） |
| M9 配置服务 | `meta-agent-shell/src/host/m9-config.js` | Host 侧开发 | T2.2 | ✅ 实现 + 单测（writeConfig 覆盖式修正写、写前校验、roundtrip 对称） |
| M10 会话创建服务 | `meta-agent-shell/src/host/m10-sessions.js` | Host 侧开发 | T2.3 | ✅ 实现 + 单测（S4 通道、结构化 prompt、失败透传、flush） |
| M11 审计只读消费 | `meta-agent-shell/src/pages/m11-audit.js` | Client 侧开发 | T3.1 | 桩（TODO 头注） |

**bundle 结构约定**：
- Host 侧模块统一落 `src/host/`（Node 侧，import 基座包）；
- Client 侧视图/编排落 `src/pages/`；纯函数解析层落 `src/shared/`（Host/Client 皆可 import，可单测）；
- `index.js`（M1，Host 入口）与 `client.js`（M2，浏览器 factory 制品）留在 bundle 根，与 meta-agent-min 同构；
- client 制品现阶段为手写 `window.__ModuleLoader__.load` 工厂（S3 范式）；批次 1 视 `src/pages` 代码量决定是否引入构建工具（§9 遗留项）。
- **Host 侧模块加载机制（实证，非推断）**：Host 入口是普通 ESM——`index.js` 相对 import（`./src/host/m8-registry.js`）与裸 import（`@deepseek-ai/dsh-storage-domain`）均直接生效，activation 成功即证明；坏记录实验诊断里出现 M8 文件的 schema 错误文本（`registry record.id must be string`），证明 `src/` 模块被真实加载执行。**M8 import M1 的方式**：`import { getDomainHandle } from '../index.js'`（同 bundle 内相对 ESM import，机制已由 M1→M8 方向实证，双向同构）。裸 specifier 依赖 package.json 的 peerDependencies（install_bundle 链入 profile 作用域，S2/S4 实证）。Client 侧才是另一套（ModuleLoader 工厂），Host 侧无包装。
