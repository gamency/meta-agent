# DECISIONS — 决策日志

> append-only。每行:日期 | 决策 | 依据 | 影响的文档。新会话冷启动时先读本文件恢复上下文。

| 日期 | 决策 | 依据 | 影响的文档 |
|---|---|---|---|
| 2026-12-14 | bootstrap 接入四阶段流水线:复制宪法/金字塔/手册模板,创建 v2 目录约定与外壳数据源;四组件配置按结构化配置块确认(记忆/技能/宪法/流水线全启用,delivery=web,complexity=std);红线裁剪 R2/R4 删除、R1/R3 保留、R5/R6 保留并适配、补 R7 外壳只读 | 人类指令:meta-agent-config/1 配置块 + meta-agent-bootstrap 技能 | AGENTS.md, docs/PIPELINE.md, docs/00-INDEX.md, docs/DECISIONS.md, docs/state.md, docs/audit/events.jsonl, docs/scaffold-manifest.md |
| 2026-12-14 | 九处评审 patch 合并定稿：PRD v0.12（reflection 定义已先落；hygiene 七项→九项=加证据等级核查+单一事实来源核查；阶段 7 加验证点清单产出+门禁；阶段 11 消费 CI 不重跑、阶段 12 来源可插拔；阶段 8 TDD 非强制+验证点须可执行/可复现/可观测）；PIPELINE v2.2（阶段 6/7/8/11/12 同步+派单纪律证据等级口径+偏差路由 report 字段接线）；SPEC-02 v0.9（§五 diff 锚定规则+§十四 评审单证据等级字段）；UI v2.2（执行段证据聚合视图取代代码 diff 查看器+环境区证据来源标注）；技术设计 v1.1（§4 加 D12 CI 适配器边界+§9 适配器清单） | 人类指令：九处 patch 清单（reflection 为此前批准补充项） | PRD_v0.12.md, PIPELINE v2.2.md, SPEC02.mkd, UI 设计文档 v2.md, Meta-Agent 技术设计文档 v1.1.md, 00-INDEX.md, DECISIONS.md |
