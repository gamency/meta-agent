# 00-INDEX — 设计文档金字塔 L0 层

> 规则:本表每篇一行。涉及时查 L1 卡(`docs/index-cards/<文件名>.md`),再按 offset/limit 读原文切片。禁止整读。
> 既有权威文档登记于此;阶段 1–4 的新产出直接追加到"新产出登记区"。

## 既有文档

| ID | 文档 | 涵盖内容 | 路径 |
|---|---|---|---|
| D-001 | Meta-Agent 产品 PRD v0.10 | 产品定位、用户故事、MVP 范围 | docs/design_docs/0-product/Meta-Agent产品PRD_v0.10.md |
| D-002 | Web 工作台 UI 设计文档 v2 | 三态面板(项目列表/新建/概览)交互设计 | docs/design_docs/0-product/Web 工作台 UI 设计文档 v2.md |
| D-003 | PIPELINE v2.1 编排手册(早期版) | 阶段流转、审批门、回流规则 | docs/design_docs/1-orchestration/PIPELINE v2.1.md |
| D-004 | SPEC01 切片引擎 | L0/L1/L2 文档金字塔切片机制 | docs/design_docs/2-spec/slice-engine-spec01.md |
| D-005 | SPEC02 MVP 文件约定与数据模型 | state.md/events.jsonl/runs.md 数据模型约定 | docs/design_docs/2-spec/MVP 文件约定与数据模型 SPEC02.mkd |
| D-006 | SPEC03 偏差路由 | 设计偏差处理路由 | docs/design_docs/2-spec/deviation-routing-spec03.md |
| D-007 | SPEC04 DSH 集成契约 | workspaceFiles/会话创建等真实契约(只读红线) | docs/design_docs/2-spec/dsh-integration-contract-spec04.md |
| D-008 | SPEC05 外壳设计 | 侧栏/主面板外壳分段设计 | docs/design_docs/2-spec/shell-design-spec05.md |
| D-009 | 技术设计文档 v0.2 | 插件技术架构(双半编译/RPC/模块格式) | docs/design_docs/3-tech/Meta-Agent 技术设计文档 v0.2.md |
| D-010 | DETAIL.md | Segment 1 工作台概览页实现细节 | docs/DETAIL.md |
| D-011 | Gate-Spike 结论 | 门禁三态决策主链路验证结论 | SPIKE-CONCLUSION.md |

## 新产出登记区(阶段 1–4 产出写在这里)

| ID | 文档 | 涵盖内容 | 路径 |
|---|---|---|---|
| N-001 | PIPELINE.md(V2 编排手册) | 四阶段编排手册(新会话冷启动入口) | docs/PIPELINE.md |
| N-002 | DECISIONS.md | 决策日志(决策线审计) | docs/DECISIONS.md |
| N-003 | state.md | 项目进度状态(外壳进度数据源) | docs/state.md |
| N-004 | scaffold-manifest.md | scaffold 文件地图 | docs/scaffold-manifest.md |
| N-005 | audit/events.jsonl | 审计事件流(Token 统计数据源) | docs/audit/events.jsonl |
