# PIPELINE v2.2 — 编排手册（正式版，单人模式）

> 定位：**操作手册**（冷启动 + 派单纪律 + 阶段表），不是产品定义——产品定义见 **PRD v0.12**，目录约定见 SPEC-02，切片算法见 SPEC-01，偏差路由见 SPEC-03。
> 上游：PRD v0.12 §7/§8；《Meta-Agent 工作流程全景定义》定稿。
> 单人模式：orchestrator 只路由，人类承担 human 角色；双入口 Fresh / Takeover（接手走 0T，见 §三）。

**权威链（三层，冲突时按序）**：产品口径以 **PRD v0.12** 为准 > 步骤细节以**各步骤定义文档**为准 > 编排与纪律以**本文**为准。本文是入口索引与纪律层，不重复 PRD 内容。

## 一、角色表（单人模式）

| 角色 | 职责 | 派单方式 | 方法论载体 |
|---|---|---|---|
| orchestrator（主会话） | **只路由不干活**：派单/回收/组织批量评审单；决策 append 到 decisions；事件驱动维护 execution-map；context 仅 L0+当前阶段+决策指针。**不产出任何交付物，只产路由动作与记录。** | —（自身即路由层） | 本文纪律条款 |
| product-designer | 启发式访谈→PRD（需求原子化/假设/风险/待决）；接手模式文档评估补全 | 白名单路径（原始诉求+PRD 模板） | product-interview 技能（11 维度基线固定，提问模板可进化） |
| domain-architect | 事件风暴画布（增量）+战略 DDD（R 编号）+战术 DDD（六件套）；战略面+战术面一体；接手模式文档评估 | 白名单路径（画布增量描述+PRD+战略基线） | event-storming + tactical-design（战略面/战术面） |
| architect | 阶段 7 系统级实现设计：7 册蓝图 V1-V6+骨架代码 V7；定技术栈/契约/DB/UI/事件/部署 | **角色锁定 prompt**（资深架构师/Tech Lead）+主会话裁决 | architect 技能+角色 prompt |
| slicer | Task Manifest 切片：闭包算法+反向校验 | 白名单路径（task.yaml+追溯矩阵） | SPEC-01 |
| planner | Map-Reduce 拆解：Epic→Feature→Story→Task，三步分步确认 | 白名单路径（战术文档+V1-V7 蓝图） | task-packaging 技能（四件套格式） |
| developer | 按 manifest 编码+测试+report.md；每包 fresh | manifest 白名单（唯一输入） | manifest 纪律+report 模板 |
| reviewer | 图纸一致性比对+静态检查，产 gates 证据 | manifest+产出 diff | reviewer 纪律条款 |
| hygiene 校验（独立 fresh） | 九项跨文档一致性校验（术语/事件契约/R 回链/命令覆盖/跨上下文引用/冲突/待决+证据等级核查+单一事实来源核查）；**独立 fresh context，不与产出者同上下文** | 白名单路径（全部设计文档+画布+R 表） | hygiene 纪律条款（九项检查） |
| human（一人五角色） | 需求取舍/业务规则/模型评审/风险把控/关键节点确认 | 审批门：批量评审单；仅异常型即时打断 | — |

## 二、阶段表（阶段 0–14；0 为准备步，1–14 为 14 个工作日）

**呈现口径说明**：本表为**执行口径**（0–14 平铺，15 个节点）。UI 呈现见 PRD v0.12 §7.1 / UI 设计文档 v2.2 §二 的 **5 组两级聚合**（准备 / 产品定义 / 设计与架构 / 拆解切片 / 开发交付）。**聚合只影响呈现粒度，不改变本文阶段定义、门禁类型与派单纪律**；改 UI 分组不构成改 PIPELINE。

| 阶段 | 产出物 | 审批门（类型） | 派单方式 | 关键纪律要点 |
|---|---|---|---|---|
| 0 Bootstrap 接入 | AGENTS.md/00-INDEX/DECISIONS 指针/PIPELINE/state/`docs/audit/events.jsonl` + scaffold-manifest + **`docs/bootstrap-config.json`** + 配置确认 | 无（接入即生效）；强制呈现：骨架清单+配置确认 | 主会话（bootstrap 技能） | • 既有文档只登记不读原文，L1 卡由后续 subagent 生成<br>• **配置落 `docs/bootstrap-config.json`**（方法论四组件/交付类型/复杂度初值/接手标记/项目文档位置）；后续修改 append-only<br>• events.jsonl day 1 强制（外壳数据源），格式见技术设计<br>• 新建后必须告知创建了什么，不静默完成 |
| 0T 【接手变体】Intake + Gap Report | 阶段映射表（逐阶段：可信/部分/缺失/存疑 + 质量初评标建议）+ `docs/intake/intake-report.md` + `docs/intake/gap-report.md` + 补全方案 | 逐段裁决（到阶段粒度）+ 补全方案批量审批（决策型，人可改） | 主会话 + designer/domain-architect subagent | • 既有文档一律按"待评估材料"处理，补全一律新版本 append-only（宪法红线 7）<br>• 逐段裁决须用户逐项确认，agent 只建议不代替决定；跳过阶段下游发现异常走 SPEC-03 抛出，不静默将就<br>• **探测分支**：若目录已含 `docs/state.md`，提示"已是 Meta-Agent 项目，可跳过 0T 直接断点续跑"，允许用户覆盖改走全量 Intake<br>• recovered/new 决策分离记录到 `docs/decisions/` |
| 1 PRD 收敛 | `docs/prd/PRD-vNN.md`（原子化/假设/风险/待决/非功能/范围+业务场景与规则种子） | PRD 基线（决策型，批量评审单+末尾自由输入入口） | 主会话承载交互+designer subagent 整理 | • 双模式：选项推荐+固定自由文本澄清入口<br>• D1-D11 维度基线固定，技能可换、基线不可缺<br>• 边界原则：提醒覆盖度，不阻止改动；引导地图不是锁链<br>• 进度视图+版本化（vNN 字典序=版本序）；大方向定稿，小问题进 OpenQuestion 随版本带走<br>• 发散管理：每轮重申目标+观察清单捕捉 idea<br>• **复杂度以本阶段 `docs/complexity-route.json` 为运行时准据**，新建页所选仅作初值（PRD §8.2） |
| 2【可选】UI 原型 | `docs/ui/`（页面清单/流程图/能力关联） | 粗原型确认（确认型） | designer subagent+主会话 | • Web/App 项目启用，纯后端/脚本跳过<br>• 只做骨架级粗原型，字段级深化留阶段 5<br>• 穿透防火墙：海拔固定页面/流程/能力，触事件/聚合即停，记事件风暴种子<br>• 粗原型管"不漏页面"，深化管"不漏字段"，互不越界 |
| 3 事件风暴 | `docs/events/canvas.md`（事件/命令/参与者/策略）+统一语言 | 画布确认（确认型，确认进入战略设计的画布版本） | domain-architect subagent（增量 diff）+主会话画布 | • 画布=活文档，增量更新，不推倒重来<br>• 增量派单只收"本轮变更描述"，不整读画布<br>• 种子消化：阶段 2 防火墙缺口+观察清单业务流 item 集中回答<br>• md 表格为主+定期 archify 快照；单一来源，发现问题回画布补 |
| 4 战略 DDD | `docs/strategic/`（统一语言基线/业务全景/上下文地图/协作关系/MVP 范围）+R 编号表 | 战略确认（决策型） | domain-architect subagent | • 不深入字段/状态机，只到大边界<br>• 全局规则编号 R1-RN 基线，战术层逐条回链"落实 Rxx"<br>• 编号连续性=机器核对一致性的根基 |
| 5 战术 DDD | `docs/tactical/<上下文>.md`（交付包六件套） | 每聚合确认（决策型） | domain-architect subagent（事件流循环，每条事件链一轮交互） | • 六维聊透清单（完整事件链/关键状态机/数据模型核心/跨上下文协作/界面交互要点/异常边界），六维全绿才算聊透<br>• 六件套缺件→不算封版，hygiene 显式检查项<br>• 逻辑表+字段+约束在此，物理选型留阶段 7<br>• UI 契约级深化并入接口契约层，同文档对齐<br>• 聊透看板数据 day 1 就有（每上下文×每链×六维） |
| 6 上下文治理 | `docs/hygiene-report.md`（**九项**结论总表+冲突清单） | 报告确认（确认型）：阻断级清零才进 7，应修级快修放行 | 独立 fresh 校验 subagent | • **九项**（原七项 + 证据等级核查 + 单一事实来源核查）：术语一致性/事件契约交叉核对+六件套完整性门禁/R 回链查表/命令覆盖/跨上下文引用合规/冲突标严重级/待决汇总<br>• **证据等级核查**：关键断言标“实证/推断/假设”，实证须可指回证据（文件行/实验记录/ndjson）<br>• R 回链查表而非语义判断<br>• 报告即界面：可浏览/导航/定位，不是埋进 docs 的文件 |
| 7 架构选型&Backbone | `docs/architecture/` V1-V6 分册+`src/` 骨架代码（V7）+依赖 lockfile+**验证点清单**（每个技术选型/机制假设绑定一个 spike 任务） | 7 册逐册确认（决策型，每册独立可确认；V2/V3 依赖 V1）+ **验证点清单非空且全部有结论，才放行** | architect subagent（角色锁定 prompt）+主会话裁决 | • 定位：设计→代码之间缺的系统级实现设计层；技术层面总体计划，不切 Story/Task<br>• 7 册：V1 技术栈决策表（A1-A10 留痕）/V2 系统级契约收口/V3 物理 schema/V4 UI 收口/V5 事件存储与消息/V6 部署运维/V7 骨架<br>• 下游 Task 必须基于 V7 骨架+V1-V6 扩展，禁从零搭建<br>• 环境一等公民：规格版本化+构建/缓存快照/维护生命周期+人可登录<br>• **验证点清单**：每个技术选型/机制假设绑定一个 spike 任务，未过不得进阶段 8 |
| 8 Task Packaging | `docs/backlog/`（step1/2/3 文档+task 包四件套，task.yaml 增 validation_point） | 每步清单（确认型，不合并——防一次全量展开） | planner subagent（Map-Reduce 分步） | • 三步：Epic→Feature（按业务流+追溯矩阵+依赖图）→Story（行为族，可独立测试可回滚）→Task 四件套<br>• Task whitelist=V7 骨架∪业务切片；UI Task 取 V4 页面/组件面<br>• 增量验证点每 Story 强制：backend=可调用接口/可观测数据变更，frontend=页面/交互效果<br>• **增量验证点必须可执行、可复现、可观测；模糊验证点（“功能正常”）不算数；TDD 非强制，但验证点必须具体**<br>• 拆分反推：完成却无增量可展示→回炉重拆<br>• 拆解产物直接喂养 execution-map |
| 9 切片 | `tasks/<id>/manifest.yaml`（闭包+反向校验） | 自动+人抽检 | slicer subagent | • 闭包算法+反向校验（SPEC-01 不变）<br>• manifest=developer 唯一输入 |
| 10 执行 | `src/` 代码+report.md+`docs/execution-map.md` | 澄清项裁决（异常型即时） | developer subagent 每包 fresh | • orchestrator 事件驱动维护过程地图（节点+依赖+状态染色）<br>• 增量可见：Story 完成→环境中可看（人登录看页面/接口/数据变更）<br>• 即时叫停：人看到不对马上叫停任务链，调整走 SPEC-03，不让 agent 闷头干完才发现错<br>• 澄清项写进交付文档，不停摆<br>• **fresh context 可审计落点**：execution-map 每个 Story 节点标注 context 标识，供审计抽检（PRD §4.1 审计事件完整率） |
| 11 质量门禁 | `docs/gates/<story>-evidence.md`（证据）+ `docs/gates/<step>-<verdict>-<ts>.json`（裁决） | 证据型，人抽检 | reviewer subagent | • **CI 结果 + 图纸一致性比对 + 偏差路由**；**消费 CI 结果，不重跑 CI**<br>• **证据与裁决分离**：evidence.md 供人读，verdict json 供外壳染色与审计<br>• 形式闸门（证据化）防自评放水，与阶段 10 过程监督互补 |
| 12 构建部署 | 构建/部署日志+环境快照（**来源可插拔：CI/手工/脚本，不绑定具体工具**） | 自动+留痕 | 主会话+工具 | • CI/CD 构建+测试环境部署+自动化验收<br>• **来源可插拔（CI/手工/脚本三选一，明示）**；不默认“插件在跑 CI”<br>• 环境快照随资产归档（可复现） |
| 13 交付验收 | `docs/baseline/<date>-<version>/`（文档+代码+测试+门禁证据+审计包+环境快照） | 验收（决策型） | 主会话 | • 人工验收→锁定交付基线<br>• 归档必含环境快照 |
| 14 反馈回流 | 回流记录+memory 归档 | — | 主会话（按 SPEC-03 路由） | • 偏差路由+归档<br>• 教训沉淀回方法论载体（升级闭环） |

## 三、冷启动顺序（严格执行）

**入口（产品外壳，workspace 之外）**：欢迎/概览界面——项目列表（每项目=一 workspace=一软件项目，带历史记录）/新建项目（触发 workspace 创建=阶段 0）/数据统计（项目数/Token/进度；数据全部来自各 workspace 文件约定，day 1 即有，渲染渐进建设）。

**workspace 冷启动（按序读，读完报告断点，等人类发话，不自动推进）**：
1. 本文 PIPELINE v2.1（角色表+纪律）；
2. `docs/00-INDEX.md`（L0）；
3. `docs/decisions/`（恢复决策上下文；与 PRD §8.2 载体一致）；
4. `docs/state.md`（定位断点）；
5. `docs/memory/` 最近 run；
6. `docs/execution-map.md`（阶段 8 后存在；断点在执行段时必读）。

报告口径："当前断点在阶段 X，接下来是 Y"。

**接手模式（Takeover）**：不设独立入口页，走新建项目「接手项目」分支。**分支探测**：若项目文档位置已含 `docs/state.md` → 提示"已是 Meta-Agent 项目，可跳过 0T 直接断点续跑"，允许用户覆盖改走全量 Intake；否则进入 **0T**（Intake→Gap Report→阶段映射→逐段裁决→补全方案批量审批→断点续跑）。既有文档一律按"待评估材料"处理，补全一律新版本 append-only（宪法红线 7）。

## 四、派单纪律

- **白名单路径**：载荷=白名单文件路径，禁"把项目都看看"；子 Agent 只读白名单；契约缺口→停止，澄清项写进交付文档；产出落盘，回传一行摘要。
- **增量 diff 派单**：活文档（画布/切片）只派"本轮变更描述"，禁整读；画布单一来源，发现问题回画布补+同步标记。
- **角色锁定 prompt（阶段 7）**：architect 派单显式锁定"你是资深架构师/Tech Lead，接手后把架构骨架搭起来，让底层 engineer follow 你的骨架做"；角色质量直接决定下游开发质量；角色定义随 methodology_version 版本化。
- **环境介入协议**：环境问题分类——①锁定基线内→agent 自修；②基线外→**精确上报人类**（包名+版本+为什么），人类装，agent 继续；禁 agent 反复重试安装烧 Token（**重试阈值见技术设计**）；环境问题在 execution-map 单独染色，不计入业务 Task 状态。
- 设计决策 append 到 `docs/decisions/`（orchestrator 做，子 Agent 只报告）；每个 Story 一个 fresh context 是设计而非建议，**其可审计落点见阶段 10**。

- **证据等级口径**：派单产出中，关键断言标“实证/推断/假设”。标“实证”的必须能指回具体证据（文件行/实验记录/ndjson）；指不回的降为“推断”。此口径贯穿所有阶段，hygiene 阶段 6 做汇总核查。

## 五、偏差路由（SPEC-03）

需求偏差→阶段 1；模型偏差→阶段 5（战术 DDD）；切片缺失→阶段 9；实现偏差→阶段 10 对应 Task；测试失败→Task/设计（阶段 10 内）；环境部署失败→阶段 12；预算超限→阶段 8 重拆。叫停后的调整一律走本路由，不静默改。每类记录责任角色/重试策略/是否升级人工（SPEC-03 §三）。

**report 字段接线**：report.md 的“未决问题” → 澄清项裁决（阶段 10）；“变更请求” → ChangeRequested（SPEC-03 级联失效）；两者都走 SPEC-03，不静默。

> 编号以 SPEC-03 v2 为准：DV-01→阶段1；DV-02→阶段5；DV-03→阶段9；DV-04/05/07→阶段10；DV-06→阶段12；DV-08→阶段8。

## 六、全局机制引用（贯穿所有阶段）

- **审计双线**：`docs/decisions/`（决策线，append-only，来源标 recovered/new）+ memory（过程线）+ `docs/audit/events.jsonl`（事件流，外壳数据源，day 1 强制）。
- **审批门四件套**：ask_user_question+决策落盘+memory 记录+评审单；默认关键节点人工卡点，仅异常型中途打断人。
- **过程地图**：`docs/execution-map.md` 贯穿阶段 10-13；**更新时机=事件驱动**（每包派单/回传/门禁事件即时更新，非定时轮询）；archify 定期渲染快照；环境问题单独染色。
- **方法论载体版本化**：每步方法论住在可识别载体里，载体可替换升级、基线不可缺；新项目用新版，老项目钉住当时版本；真实项目教训沉淀回载体，形成升级闭环。

## 七、方法论载体表

| 阶段 | 方法论载体（技能/模板/规范） | methodology_version 记录位置 |
|---|---|---|
| 0 | bootstrap 技能+AGENTS.md 模板+scaffold-manifest 格式 | AGENTS.md 定制段 / **`docs/bootstrap-config.json`** |
| 1 | product-interview 技能（11 维度基线+提问模板） | prd.md 头部 |
| 2 | UI 粗原型模板（页面清单/流程图/能力关联格式） | docs/ui/ 产出头部 |
| 3 | event-storming 技能+canvas.md 格式 | canvas.md 更新记录 / `docs/decisions/` |
| 4 | tactical-design 战略面+R 编号规范 | docs/strategic/ 基线文档 |
| 5 | tactical-design 战术面+交付包六件套定义 | docs/tactical/<ctx>.md 头部 |
| 6 | hygiene 纪律条款（九项检查） | hygiene-report.md |
| 7 | architect 技能+角色 prompt+7 册模板 | docs/architecture/ 分册头部 |
| 8 | task-packaging 技能+task 包四件套格式 | backlog task.yaml |
| 9 | SPEC-01 切片算法 | manifest.yaml |
| 10 | developer 纪律+manifest 白名单（SPEC-01/02） | report.md |
| 11 | reviewer 纪律条款 | gates/ 证据文件 |
| 12-14 | SPEC 文件（构建/部署/回流规范） | 构建日志 / 回流记录 |

## 八、使用纪律

- PIPELINE 是操作手册（冷启动+派单+阶段表），不是产品定义；产品定义见 **PRD v0.12**，本文不重复其内容。
- **三层权威链**：产品口径以 PRD v0.12 为准 > 步骤细节以各步骤定义文档为准 > 编排与纪律以本文为准。冲突按此链裁决，不留模糊。
- **呈现口径**：本文阶段表为执行口径（0–14 平铺）；UI 呈现为 PRD v0.12 §7.1 / UI v2.2 §二 的 5 组两级聚合。聚合只影响呈现粒度，不改变本文阶段定义、门禁类型与派单纪律。
- 各阶段"关键纪律要点"是索引，展开口径见对应步骤定义文档；冲突时以步骤定义文档与 `docs/decisions/` 为准。
- 语言精炼：派单载荷只给路径与增量描述；L2 原文只按 offset/limit 切片读，任何对话禁整读。

---

## 附：v2.1 改动清单（相对 v2）

**对齐 PRD v0.10（7 处）**
1. 阶段标题"阶段 0–14；0 为准备步，1–14 为 14 个工作日"，补 **0T** 行。
2. 审计事件载体统一为 `docs/audit/events.jsonl`，格式引技术设计。
3. 决策载体统一为 `docs/decisions/`（替代单文件），冷启动第 3 步同步改。
4. 门禁结果拆分：`gates/<story>-evidence.md`（证据）+ `docs/gates/<step>-<verdict>-<ts>.json`（裁决），明确"证据与裁决分离"。
5. 配置落点改为 **`docs/bootstrap-config.json`**，阶段 0 与载体表同步改。
6. 复杂度：新建页所选为初值，**以阶段 1 `docs/complexity-route.json` 为运行时准据**。
7. 接手分支：补探测逻辑（已含 `docs/state.md` → 提示续跑、允许覆盖）。

**手册自身补充（3 条）**
8. orchestrator 边界句："不产出任何交付物，只产路由动作与记录"。
9. fresh context 可审计落点：阶段 10 execution-map 每 Story 节点标注 context 标识。
10. 三层权威链（PRD > 步骤定义 > 本文）。

**最新补充（2 条）**
11. §二 阶段表标题下"呈现口径说明"：本表为执行口径，UI 为 5 组两级聚合，聚合不改变阶段定义。
12. §五 偏差路由补 SPEC-03 v2 编号对照（DV-01→1 / DV-02→5 / DV-03→9 / DV-04/05/07→10 / DV-06→12 / DV-08→8），与 SPEC-03 v2 一致。

**保留不动**：角色表、派单纪律主体、全局机制、方法论载体表主体、使用纪律的语言精炼条款。

**未处理、留技术设计**：环境重试阈值、events.jsonl 格式、execution-map 状态枚举、action 枚举。

**v2.2 改动清单（相对 v2.1）**
1. **对齐 PRD v0.12（5 处）**：阶段 6 纪律改九项（原七项 + 证据等级核查 + 单一事实来源核查）；阶段 7 产出加“验证点清单”、门禁加“验证点清单非空且全部有结论”；阶段 8 纪律加“增量验证点可执行、可复现、可观测；模糊验证点不算数；TDD 非强制”；阶段 11 产出改“CI 结果 + 图纸一致性 + 偏差路由，消费 CI 不重跑 CI”；阶段 12 产出改“构建/部署日志+环境快照，来源可插拔（CI/手工/脚本）”。
2. **手册自身补充（2 条）**：§四派单纪律加“证据等级口径”（贯穿所有阶段，hygiene 阶段 6 汇总核查）；§五偏差路由加“report 字段接线”（未决问题→澄清项裁决、变更请求→ChangeRequested，均走 SPEC-03 不静默）。

---
