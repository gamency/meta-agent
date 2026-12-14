# S1–S4 Spike 验证报告（DSH 0.2.3-alpha.4，web profile）

验证环境：`@deepseek-ai/dsh` 0.2.3-alpha.4（npm 安装版，`cordis_inspect` Runtime.getVersion 确认），profile=web，host cwd `/mnt/ai-storage/Meta-Agent`，`$DSH_HOME=/mnt/ai-storage/dsh`。
方法：四个最小 spike bundle（spike-fs / spike-storage / spike-slot / spike-sessions）经 `plugin_manager install_bundle` 装入 profile 实跑，Host 侧探针写 ndjson 结果文件，client 侧经浏览器人工视觉确认；验证后全部卸载，profile 恢复原状。

---

## S1 结论：writeText=存在；editText=存在；
workspace 内写=成功（readback 一致，version 正常返回）；workspace 外写=失败（错误：FS_SANDBOX_DENIED: cannot write "/etc/spike-s1-outside.txt": file access denied under workspace-write mode）；
workspaceFiles.writeText=无（writeText/editText/writeBytes/deleteFile 全 undefined，方法表仅 read/readBytes/stat/list/search/changes 等只读面）；
对 D2 的影响：通道成立。

补充：
- `ctx.fs` 由 dsh-base 挂的 `fs-sandbox` 提供，`sandboxMode='workspace-write'`；写路径 = `fs.resolve(path)` → `fs.writeText(target, content)` → `fs.readText(target)` 读回，target 是 resolve 返回的 opaque FsTarget（非裸路径字符串）。
- 相对路径 resolve 以 host 进程 cwd 为根（实测落盘 `/mnt/ai-storage/Meta-Agent/spike-s1-out.txt`，即 workspace 根）。
- `editText(target, {oldString, newString, replaceAll})` 字面替换成功，version 正常推进。
- workspace 外写被拒是**部署级沙箱行为**（workspace-write 模式），不是 API 缺失；host 插件可直接调 `ctx.fs` 写 workspace 内文件，无需经 agent 工具链。

## S2 结论：storageDomain=可用；
domain 声明=成功（defineDomain({name:'meta_agent', version:1, tables:{registry: domainTable(schema)}}) 零报错）；put/get=成功（{id:'p1', ts} 读回一致，get 缺失键返回 undefined）；
落盘路径=`$DSH_HOME/storages/meta_agent.json`（单文件布局：`{unit:{name,version}, global:null, tables:{registry:{probe:{...}}}}`，与 session_projcache/workspace 同级）；agent 可见性=不可见（本插件零工具/零 prompt/零 session 事件注册，README Model Experience 确认该面不面向模型）；
对 D3 的影响：选 A（storageDomain）。

补充：
- 基座 dsh-base 已挂 `storage`（dsh-storage）+ `storage-json`（root=`dshHomePath('storages')`）+ `storage-domain`（backend: json），无需自建后端。
- **API 形态修正**：真实调用是 `ctx.storageDomain.open(spec)`（传 defineDomain 产出的 spec 对象），不是 spike 草案里的 `open({name})`；表句柄 `h.table('registry')`，`put(key, record)` / `get(key)`（同步读内存权威态）。
- close 语义：`h.close()` 后 get 抛 `DomainError('closed')`；同名 domain 释放后可 reopen；插件卸载时 facility 自动 closeAll，无残留。
- schema 校验：stored record 不匹配 schema 时，**open/reopen 阶段**以 `invalid-record`（点名 table+key）fail loud——S2 实证（坏记录 `{id:123}` 在重开时被拒）；schema 须满足 `UNIT_NAME_RE`（`meta_agent` 通过），version 非负整数。
- **边界记录（2026-12-14 复核补录，ndjson 实证）**：**写入阶段即时校验未被触发**——`put('bad', {id:123})` 当时成功落盘（`invalid_record: rejected:false`），拒绝发生在**下一次 open**。原文「写入阶段 schema.parse 失败被拒」为 README 口径推断，S2 未触发该路径。推论：坏记录会静默写入 registry，直到下次 open 才炸（外壳每次启动都 open → F1 触发路径）；M8 的 appendRegistry 必须自行前置 schema.parse，不能依赖 domain 写时拒绝。
- zod 依赖说明：duck-typed schema 是 S2 实跑验证形态（spike 环境 zod 不可解析）；`domainTable` 运行时不做 zod 实例检查，仅需 `parse` 语义；**zod 本身未被 domainTable 验证过**，T2.1 换 zod 为同接口替换，roundtrip 断言保留。

## S3 结论：已装插件用的是 sidebar.panellist（list 席位，root scope）；
本插件注册=成功（`ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({name:'sidebar.panellist', id, order, label}, Icon))` + 配对 `ctx.slots.inject('main', () => ctx.slots.register({name:'main', key:id}, Page))`，零 already declared 冲突）；与 dsh-agents / meta-agent-min / dsh-ssh / task-board 等 4 个已装 panellist 插件共存=是（同时在线，list 多注册按 order 排序）；
cleanup=无残留（remove_bundle 后零 slot 警告）；
对 D4/M1/M2 的影响：范式确定。

补充：
- 席位归属：`sidebar.panellist` 是 ui-sidebar 在 `sidebar` 声明里声明的 root-scoped **list** 席位（`sidebar.contract/slots.ts`），不是 single；注册范式即草案骨架，直接可用。
- 配对机制：panellist 条目的 `id` 与 `main` keyed slot 的 `key` 同 id 配对；侧栏图标行收 `{size, active}` props，主面板 root scope（不烘焙 sessionId，经 useCurrentSession 响应式解析）。
- 草案里 `ctx.slots.inject('sidebar', ...)` 后注册 panellist 的写法**不需要**：panellist 是全局 list 席位，直接 `inject('sidebar.panellist')` 即可（dsh-agents、meta-agent-min 均如此）。
- 视觉验证：面板出现在左侧栏、点击进入主面板显示配对成功（用户人工确认 + 截图存证 browser-view:screenshot/199FCAA13344707D6C0D637B68001A2A.png）。
- client bundle 形态：手写 `window.__ModuleLoader__.load({id, factory(require){...}})` 工厂包装（React 从模块表 require），无需构建（生产 bundle 用部署构建工具产出同格式）。

## S4 结论：sessions.create=可用（真实通道是 `sessionController.create({sessionId, workspaceId|cwd})`，返回 `{sessionId, agentPreset}`）；
初始 prompt 到达=完整（user/message 事件落日志，结构化块逐字保留）；结构化块=可解析（`<!--meta-agent-config {...}-->` 注释块在 content.text 中完整无损，含转义 JSON）；
失败路径=有明确错误（gateway/internal: failed to create session: EACCES mkdir ...，非静默挂起）；
对 D6/D10/M10 的影响：通道成立。

补充：
- **API 形态修正**：不存在 `ctx.sessions.create({cwd, prompt})`；产品级入口是 `ctx.sessionController.create({sessionId?, workspaceId?, cwd?})`（Web 发消息同一条路），随后 `sessionController.resolveAgent(sessionId)` → `{agent}`，再 `agent.followup(createUserMessage({content:[{type:'text',text}], source:{kind:'user'}}))` 投初始 prompt，最后 `ctx.sessions.flush(agent.session)` 持久化。
- `ctx.agents.create({sessionId, agentOptions})` 是另一条直建通道（返回 AgentHandle），`agents.createFromData` 用于已有 SessionData；二者与 sessionController.create 的差异（preset 记录、workspace 放置语义）在 v1.0 需择一定档。
- 会话放置：`{workspaceId}`（workspaceRegistry.create 注册侧栏 workspace）或 `{cwd}`（直接目录）；失败在 mkdir 阶段即报错。
- 结构化块以 user 消息 content 到达，agent 可见；prompt schema 可用 `<!--meta-agent-config {...}-->` 注释块定稿（M10）。

---

## M1 补充实证（2026-12-14，批次 0 期间）

- **激活失败行为**：植入坏记录（`registry.bad={id:123}`）→ `install_bundle` → `application: failed`，诊断精确点名 `DomainError: domain 'meta_agent': stored record 'bad' in table 'registry' does not match its schema`——apply rejection → fiber FAILED，机制+行为双确认（cordis fiber.ts 源码 + 行为实验）；
- **重装探针**（m1-reinstall-probe.ndjson）：install → remove → reinstall，apply 计数 1→2、两次 open 均成功——close 挂 disposer 生效（无 already-open 撞车）、模块级句柄无残留（模块重新求值）；
- **干净版回归**：探针代码移除后 install → active（fiberPhase: active）→ remove 零警告；
- **Host 侧模块加载**：普通 ESM（相对 + 裸 import 直接生效，坏记录诊断中的 M8 schema 错误文本为加载证据）；Client 侧才是 ModuleLoader 工厂（另一套）。

## v1.0 可直接落定的选型

| 决策 | 结论 | 依据 |
|---|---|---|
| D2 配置写盘通道 | host 插件直调 `ctx.fs.writeText`（workspace 内），workspace 外写被沙箱拒（F6 无需降级：配置写 workspace 内即可） | S1 |
| D3 注册表存储 | `ctx.storageDomain` + `defineDomain({name:'meta_agent'})`，落盘 `$DSH_HOME/storages/meta_agent.json` | S2 |
| D4 侧栏席位 | `sidebar.panellist`（list）+ `main`（keyed）配对注册 | S3 |
| D6 会话创建 | `sessionController.create` + `resolveAgent` + `agent.followup(createUserMessage)` | S4 |
| M8 存储 schema | zod record schema（`{id: string, ts: string}` 起步），open 阶段 invalid-record fail loud | S2 |
| F6 写盘降级 | 不触发（workspace 内写成功） | S1 |
| M1/M2 席位范式 | 直接 `inject('sidebar.panellist')`，无需先 inject `sidebar` | S3 |
| M10 prompt schema | `<!--meta-agent-config {json}-->` 注释块，经 followup 到达 | S4 |

## 对现有 meta-agent-min 实现的影响（重要）

现有 `dsh-meta-agent-min`（profile 已装）的 Host 侧契约注释与实测一致（sessionController.create / resolveAgent / followup / sessions.flush），其 `mkdirSync` 直建目录的做法在 workspace-write 沙箱下可行但绕过了 fs 通道；v1.0 建议统一改用 `ctx.fs.writeText`（S1 已验证通道）。其 client 侧 panellist 注册范式（S3 已验证）与本报告一致，无需改动。

## 遗留待办（v1.0 前）

1. `agents.create` vs `sessionController.create` 的最终择一定档（S4 两个通道均可用，语义差异需产品决定）。
2. spike-results/ 下四份 ndjson 原始证据留存；spikes/ 下四个 bundle 源码留存可复跑。
3. S3 的「卸载后无残留」以 Host 零 slot 警告为准；client 侧 DOM 残留未单独断言（下次面板验证时顺带确认）。
