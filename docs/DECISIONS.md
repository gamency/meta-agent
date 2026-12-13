# DECISIONS — 决策日志

> append-only。每行:日期 | 决策 | 依据 | 影响的文档。新会话冷启动时先读本文件恢复上下文。

| 日期 | 决策 | 依据 | 影响的文档 |
|---|---|---|---|
| 2026-12-14 | bootstrap 接入四阶段流水线:复制宪法/金字塔/手册模板,创建 v2 目录约定与外壳数据源;四组件配置按结构化配置块确认(记忆/技能/宪法/流水线全启用,delivery=web,complexity=std);红线裁剪 R2/R4 删除、R1/R3 保留、R5/R6 保留并适配、补 R7 外壳只读 | 人类指令:meta-agent-config/1 配置块 + meta-agent-bootstrap 技能 | AGENTS.md, docs/PIPELINE.md, docs/00-INDEX.md, docs/DECISIONS.md, docs/state.md, docs/audit/events.jsonl, docs/scaffold-manifest.md |
