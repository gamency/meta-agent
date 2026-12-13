# SPEC-05 — 产品外壳（Web Shell）技术实现规范 v3

> 上游：PRD v0.11 §7/§8/§9；UI 设计文档 v2.1；SPEC-04（集成契约）；SPEC-02（文件约定）。
> **v3 变更（本版）**：按 PRD v0.10/v0.11 全面对齐——废弃双 tab 形态与“生成指令人工复制”流程；注册表路径/写入方更新；F-05-07 作废结论入正文；决策日志载体改 `docs/decisions/`；本规范收窄为**技术实现层**，产品形态与 UI 布局见 PRD/UI，不重复。
> 纪律：外壳**只读资产库**（产品原则，非平台限制，见 §二）；人的动作一律走会话交互；外壳可写自身配置。

---

## 〇、定位与边界

- **本规范回答“外壳怎么实现”**：插件结构、数据读取口径、slot 注册、验收口径。
- **不回答“外壳长什么样、有哪些页面”**：见 PRD v0.11 §7.1 与 UI 设计文档 v2.1（四层 + 概览内节点详情态 + 两级流程条）。
- **不回答“注册表走哪个 API”**：见技术设计文档（§2.1 重核与 §6 通道选型）。
- **三层权威链**：产品口径以 PRD v0.11 为准 > UI 布局以 UI v2.1 为准 > 外壳实现以本规范为准。

---

## 一、形态与分层

```
产品外壳（DSH 客户端插件，workspace 之外）
  └─ slot 页：项目列表 / 项目概览（含节点详情态）/ 对话页入口
       │ 只读资产
       └─ workspace（L3 文件约定，day 1 数据源）
```

- **渲染渐进**：CLI/文件视图（已达成）→ 插件 MVP（本规范）→ 实时更新+环境集成（P2）；
- **数据源 = 文件约定**（零新数据源，除全局注册表见 §三）；
- **技术路线**：DSH 客户端插件（同 archify 机制：`package.json` `dsh.client` + `./client` 导出 + slot 注册），**不起独立 web server**（挂载基座）。

---

## 二、写盘边界（F-05-07 作废后口径）

**F-05-07 原断言“host 插件侧不存在写盘 API、一切写盘必须由会话内 agent 完成”不成立，已作废。** 依据：

1. `ctx.fs` 是 host 侧文件系统 seam，含 `writeText`（原子创建或替换 UTF-8 文本）与 `editText`（原子字面编辑），为一等服务定义；
2. `workspaceFiles` 的“只读”指 Remote 只读接口（`readBytes`/`list`/`stat`/`changes`），**写路径走 `ctx.fs.writeText`，不经过该 Remote**；
3. 原 spike 大概率只探了 Remote 层，把“Remote 无 mutation”误判为“host 插件无写盘 API”。

**作废后对外壳的口径**（产品原则不变，技术路径更直接）：

| 类别 | 写入方 | 依据 |
|---|---|---|
| **资产库**（`docs/` 下设计文档、状态、审计、决策） | **仍走会话内 agent**（选择，非被迫）——因为那是 agent 职责，需方法论纪律（增量 diff、白名单、评审单） | PRD v0.11 §9 原则 1 |
| **外壳自身配置**（`docs/bootstrap-config.json`、全局注册表） | **可直接走 `ctx.fs.writeText`**，由外壳/bootstrap 阶段完成，无需起 agent 会话代写 | PRD v0.11 §9 原则 3；SPEC-02 §十三 |

**不变的产品原则**（PRD v0.11 §9）：外壳不改资产库（防双写）；决策走会话；可写自身配置。

---

## 三、数据读取口径（parser 按此实现）

| 数据 | 文件 | 解析口径 |
|---|---|---|
| 断点+阶段进度 | `docs/state.md` | 表格行：阶段/状态（`in_progress`/`completed` 两态）/断点描述/证据引用 → 组级+子节点级进度（UI 五态派生） |
| 决策线摘要 | `docs/decisions/` | 表行：日期/决策ID/决策/来源（recovered/new 染色）最近 N 条 |
| 过程线 | `docs/memory/runs.md` | 表行：阶段/runID/参与agent/耗时 → 最近 run 列表 |
| 过程地图 | `docs/execution-map.md` | **阶段 10 后存在**：节点+依赖+状态染色（等待/运行/成功/失败/待人工/环境） |
| 项目注册表（全局） | 由 DSH 存储子系统管理，**不位于项目目录内，具体路径见技术设计文档** | 字段 `{"ts","path","name","state_ref"}`；append-only；**写入方=外壳侧，bootstrap 会话内 agent 不写**；读取方=项目列表页 |
| bootstrap 配置 | `docs/bootstrap-config.json` | 方法论四组件/交付类型/复杂度初值/接手标记/项目文档位置 |

**解析容错**：缺失/格式错误/字段真缺必须按 PRD v0.11 §9 诚实口径六类分类归因，不得静默补默认值。

---

## 四、插件结构（段 1 交付范围）

```
meta-agent-shell/                 # bundle 目录（工作区内建造，验证后安装）
  package.json                   # dsh.bundle.patch + dsh.client(platform/inject)
  cordis.patch.yml               # insert 一行:id=meta-agent-shell
  index.js                       # apply():ctx.effect 注册资源+cleanup
  client.js                      # 浏览器 lazy factory → slot 注册
  locale/{en,zh}.json            # meta.title/description + UI 文案
  icon.svg                       # 原创图标(≤256KiB,包内)
  src/pages/                     # React 组件+数据读取（页面形态见 UI v2.1）
  docs/DETAIL.md                 # 插件详情页
```

- **slot 共存策略**：选 `sidebar.panellist`（`list` kind，可多插件共存），不抢 `sidebar` 本身（`single` kind，独占）；子席位注册必须在 `ctx.slots.inject('sidebar', ...)` 之后，否则 `slot is not declared`；
- **段 1 验收页**：项目列表 + 项目概览（含节点详情态），用真实项目数据验证“插件读 L3 文件→渲染”全链路（非 mock）；
- **安装纪律**：装一个→重启→验证→再装下一个；rc/alpha 基座禁批量。

---

## 五、机制事实（F-05-08 / F-05-09）

### F-05-08 `ask_user_question` 是会话内工具

- client 侧（aside 面板/Slot 组件）**不能**直接调用 `ask_user_question`；
- **推论**：三态门禁交互必须由主会话 agent 发起；外壳只做回显+“去会话”入口；
- `DELEGATED_CALLER` 限制：归属其他 agent 的存活子级不能向用户提问——subagent 不得发起门禁决策。

### F-05-09 三态色彩语义（UI 约定）

- `passed`：绿（成功）；`passed_with_reestimate`：琥珀（需关注不阻断）；`rejected`：红（阻断回退）；
- 此语义在外壳回显 / execution-map 染色 / 审计包导出三处一致；
- 与 UI v2.1 §七 色彩语义一致（琥珀只给“等人”的东西，红只给阻断/失败，蓝只给环境）。

---

## 六、验收口径

1. 插件安装后渲染真实项目数据（state.md 断点/decisions 最近决策/memory 最近 run），**非 mock**；
2. **只读核验**：渲染全程零写资产库（grep 插件代码无 `docs/` 下资产写调用）；自身配置写入不计入此核验；
3. 主题 token 对齐（`--dsw-alias-*`），locale 路由（中英文案）；
4. 资源 cleanup 正确（卸载无残留）；
5. 安装纪律：装一个→重启→验证→再装下一个。

---

## 七、后续路线图（段 2，不在段 1）

项目列表增强（统计带/待你决策收件箱）→ 看板页（backlog 层级）→ 报告页（hygiene/gates 导航）→ 环境页（状态+登录入口）→ 实时更新（session 事件）→ 评审工作台。页面形态以 UI v2.1 为准。

---

## 八、变更记录

- v2（2026-12-07）：产品形态定稿（双 tab）；2026-12-09 架构修正（外壳可经 `session.create`+`session.prompt` 创建会话）。
- **v3（本版）**：全面对齐 PRD v0.10/v0.11——① 废弃双 tab 形态与“生成指令人工复制”流程（产品形态见 PRD/UI）；② 注册表路径改“由 DSH 存储子系统管理、见技术设计”，写入方=外壳侧；③ 决策日志载体 `DECISIONS.md` → `docs/decisions/`；④ F-05-07 作废结论入正文，明确资产写走 agent（选择非被迫）、自身配置可直接 `ctx.fs.writeText`；⑤ 本规范收窄为技术实现层，产品/UI 内容不重复；⑥ 验收口径区分“零写资产”与“自身配置写入”。