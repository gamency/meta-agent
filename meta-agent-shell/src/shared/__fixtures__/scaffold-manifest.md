# scaffold-manifest — 文件地图

> bootstrap(2026-12-14)创建/登记的文件与目录。外壳据此渲染骨架清单。

## 文件

| 路径 | 是什么 | 干什么用 |
|---|---|---|
| AGENTS.md | 项目宪法 | 新会话唯一入口:项目一句话、文档纪律、目录约定、红线、流水线定制 |
| docs/PIPELINE.md | 四阶段编排手册 V2 | orchestrator 冷启动入口:角色/阶段/审批门/回流规则/冷启动恢复顺序 |
| docs/00-INDEX.md | L0 文档索引 | 全量设计文档登记(既有 D-001~D-011 + 新产出 N-001~N-005),大文档按此定位 |
| docs/DECISIONS.md | 决策日志 | 决策线审计(append-only),跨会话记忆恢复入口 |
| docs/state.md | 项目进度状态 | 外壳进度数据源:阶段/状态/断点/证据 markdown 表格 |
| docs/scaffold-manifest.md | scaffold 文件地图 | 本文件:人类下钻骨架清单 |
| docs/audit/events.jsonl | 审计事件流 | append-only 审计事件,Token 统计数据源(已种子 1 条 bootstrap 事件) |

## 目录

| 路径 | 是什么 | 干什么用 |
|---|---|---|
| docs/prd/ | 阶段1产出目录 | PRD(product/ 别名) |
| docs/events/ | 事件风暴产出目录 | 领域事件清单 |
| docs/strategic/ | 阶段2产出目录 | 上下文映射、统一语言(ddd/strategy/ 别名) |
| docs/tactical/ | 阶段3产出目录 | 各上下文战术设计(ddd/tactical/ 别名) |
| docs/architecture/ | 架构图目录 | archify 架构图产出 |
| docs/ui/ | UI 设计目录 | UI 链路设计产出 |
| docs/backlog/ | 阶段4产出目录 | Epic/Feature/Story + tasks/ 任务包 |
| docs/index-cards/ | L1 卡目录 | 每篇文档一张摘要卡(25-40 行) |
| docs/memory/ | 过程线目录 | 每阶段 run 一条记录 |
| docs/audit/ | 审计目录 | events.jsonl 所在 |
| docs/reviews/ | 评审目录 | 阶段 8 校验报告等 |
| docs/product/、docs/ddd/strategy/、docs/ddd/tactical/ | PIPELINE.md 文件地图兼容目录 | 与 v2 别名对应(见 AGENTS.md 目录约定) |
