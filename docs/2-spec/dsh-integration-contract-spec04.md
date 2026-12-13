# DSH 集成接口契约（v1）

> 上游：PRD v0.10 §10；P0 待决事项 3 定稿。
> 基座事实（已核实）：DSH **0.2.3-alpha.4**（web profile，npm 安装）；扩展原语 package 全部在装（见 §二）。
> 原则：文件约定先行——MVP 全部能力以技能+文件实现，DSH 原语为**依赖项**而非扩展目标；插件化（P2）时才定义 Host 侧 API。

---

## 一、集成分层

| 层 | 内容 | MVP 形态 | P2 形态 |
|---|---|---|---|
| L1 基座原语 | 模型调度/子 Agent/技能/提问/交付/Git/文件 | 直接使用 DSH 工具 | 不变 |
| L2 技能层 | 6 个方法论技能（product-interview/event-storming/tactical-design/task-packaging/context-hygiene/meta-agent-bootstrap） | 技能文件按需加载 | 不变 |
| L3 文件约定 | 资产库/审计/断点（见 SPEC-02） | 约定+校验纪律 | 插件直接读这些文件 |
| L4 Host API | Project/Artifact/Task/Context/Gate/Audit API + Plugin UI | **不实现** | 插件定义 |

## 二、依赖的 DSH 原语（已核实 package）

| 原语 | package | Meta-Agent 用途 | 耦合性质 |
|---|---|---|---|
| 技能发现与加载 | dsh-skill-filesystem + dsh-tool-skill | 方法论按需加载 | 弱（文件即技能） |
| 宪法注入 | dsh-agent-instructions | AGENTS.md 每会话自动加载 | 弱（文件约定） |
| 子 Agent 派单 | dsh-tool-subagent / dsh-subagent | developer/reviewer/slicer/planner fresh context | **强（核心编排）** |
| 人类提问 | dsh-tool-ask-user | 审批门卡点 | **强（卡点机制）** |
| 交付 | dsh-tool-present | 阶段产物交付人审 | 弱 |
| 工作流编排 | dsh-tool-workflow | Map-Reduce 分步等批处理 | 中 |
| 文件工具 | bash/read/write/edit/glob/grep | 金字塔切片读写 | 弱 |
| Git 对接 | bash(git) | 基线归档/提交 | 弱 |
| 会话恢复 | fork/resume（DSH 原生） | 冷启动 | 弱 |

**强耦合仅两处**（subagent 派单、ask-user 卡点）：这两处是编排与卡点的机制底座，DSH 升级时优先回归验证。

## 三、版本兼容策略

1. **基座 0.2.3-alpha.4**（已核实，web profile，npm 安装）：本基座为 alpha 通道。ONBOARDING 坑清单第 1 条适用——**禁止在 alpha 基座上再叠加安装 alpha/experimental 插件**（避免多级 alpha 叠加导致机制不稳）；插件化（P2）前不装任何新插件。
2. 技能与文件约定**不依赖 DSH 私有 API**（只用工具面），目标跨 0.2.x 稳定。
3. 强耦合两处建立**冒烟清单**（派单→子 Agent 回传摘要；提问→人裁决回传），基座升级后先跑冒烟再继续。
4. 会话事件格式不自定义：`Session.append` 不新增事件类型，practices.md 规定 plugin record 保留策略是 best-effort——Meta-Agent 的审计事件**全部走自有文件**（SPEC-02 §四 jsonl），不寄生会话日志，规避该风险。

## 四、P2 Host API 边界（仅定义，MVP 不实现）

未来插件暴露的 API 面（数据源 = L3 文件约定，插件只读+渲染）：

| API | 数据源文件 | 消费者 |
|---|---|---|
| Project API | AGENTS.md + `docs/state.md` | 看板 |
| Artifact API | `docs/00-INDEX.md` + 各阶段目录 | 资产浏览器 |
| Task API | `docs/backlog/tasks/*/task.yaml` | Backlog 看板 |
| Context API | `manifest.yaml`（位于 `docs/backlog/tasks/<task-id>/`） | 切片检视 |
| Gate API | `docs/gates/*-evidence.md` | 门禁证据视图 |
| Audit API | `docs/audit/events.jsonl` | 审计包导出/时间线 |
| Plugin UI | — | 评审工作台（P2） |

**约束**：插件只读 L3 文件、只写自身配置；不直接改资产库（强耦合红线，防双写冲突）。

## 五、失败模式与降级

| 风险 | 降级方案 |
|---|---|
| subagent 派单不可用 | orchestrator 降级为直接执行（单人模式可接受，留痕标注 degraded） |
| ask-user 不可用 | 审批门降级为文件审批（人写 docs/approvals/<stage>.md） |
| 技能加载失败 | 方法论内联到派单 prompt（白名单纪律不变） |
| Git 不可用 | 基线归档降级为目录快照（copy） |

## 六、冒烟清单（每次基座升级后执行）

1. 派单 subagent→回传一行摘要 ✓；
2. ask_user_question→人裁决回传 ✓；
3. 技能按需加载（不调用不占 context）✓；
4. AGENTS.md 新会话自动注入 ✓；
5. present 交付 ✓。

---
