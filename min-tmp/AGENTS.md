# AGENTS.md — dsh-meta-agent-min 项目宪法

> 本文件由 meta-agent 模板生成。每个新会话自动加载;它是新会话的唯一入口宪法。
> 方法论技能(product-interview / event-storming / tactical-design / task-packaging / context-hygiene)位于用户级技能根,按阶段加载,不占常驻 context。

## 项目一句话

dsh-meta-agent-min(@local/meta-agent-shell)是面向 DSH Web 的 meta-agent 外壳插件:侧栏入口 → 项目列表 → 新建表单 → Generate 创建会话和目录 → 项目概览,承载四阶段软件设计流水线(产品设计 → DDD 战略/战术设计 → 敏捷开发 → 交付);当前处于 MVP 插件已实现、流水线文档接入阶段。

## 文档纪律(L0/L1/L2 金字塔)

- **任何对话不得整读大文档**。先查 `docs/00-INDEX.md`(L0)→ 相关文档的 L1 卡(`docs/index-cards/`)→ 只按 offset/limit 读 L2 切片。
- 新设计产出写入 `docs/`(prd / ddd / backlog),命名规范:`docs/<阶段>/<主题>.md`,一篇一文件,单篇 ≤ 300 行为佳。
- 每个确认的设计决策立刻追加到 `docs/DECISIONS.md`(append-only),对话不复述决策,只留文件指针。

## 目录约定(v2)

```
docs/
  00-INDEX.md          # L0:全量设计文档索引(每篇一行)
  DECISIONS.md         # 决策线(审计,append-only)
  state.md             # 项目进度状态(外壳进度数据源)
  scaffold-manifest.md # scaffold 文件地图
  audit/events.jsonl   # 审计事件流(Token 统计数据源,append-only)
  index-cards/         # L1:每篇文档一张摘要卡
  prd/                 # 阶段1产出:PRD(= product/ 别名)
  events/              # 事件风暴产出
  strategic/           # 阶段2产出:上下文映射、统一语言(= ddd/strategy/ 别名)
  tactical/            # 阶段3产出:各上下文战术设计(= ddd/tactical/ 别名)
  architecture/        # 架构图(archify)
  ui/                  # UI 设计
  backlog/             # 阶段4产出:Epic/Feature/Story + tasks/<story-id>/ 任务包
  memory/              # 过程线(审计,每阶段 run 一条)
  reviews/             # 评审报告
```

## 红线(违反即返工)——按项目实际裁剪

- R1: 跨插件/跨上下文禁止直写对方状态,必须走 RPC 事件或防腐层 API(host 写操作走 TyperRemoteService + @Remote;client 走 ctx.connection.rpc)。
- R3: 禁止用 mock 掩盖未实现的业务规则;DSH 契约以本机安装版源码核实为准,不照文档推演。
- R5: 业务写操作(Generate 创建项目/会话)必须幂等,重复提交不得产生重复项目。
- R6: state.md 状态更新与 audit/events.jsonl 审计事件必须同批落盘,双线一致。
- R7: 外壳插件对项目文档零写操作(只读红线,SPEC-04);写盘一律走会话内 agent。

## 阶段流转

阶段边界 = plan-mode 审批门 + 决策落盘。orchestrator(主会话)只路由不干活;重活派 subagent,载荷按白名单。交付用 present。

## 流水线定制(0b 配置确认,2026-12-14)

| 组件 | 配置 | 说明 |
|---|---|---|
| 记忆机制 | ✅ 启用 | L0/L1/L2 金字塔 + DECISIONS 决策线 + memory 过程线双线 |
| 心法技能集 | ✅ 启用 | 6 个方法论技能全挂载(product-interview / event-storming / tactical-design / task-packaging / context-hygiene + meta-agent-bootstrap) |
| 宪法红线 | ✅ 启用 | 通用四条裁剪(R2/R4 不适用删除,R1/R3 保留)+ 项目补充 R5/R6/R7 |
| PIPELINE 定制 | ✅ 启用 | 14 步标准流全启用,UI 链路保留,无阶段跳过 |

配置来源:meta-agent-config/1 结构化配置块(delivery=web, complexity=std, memory/skills/constitution/pipeline=true)。后续修改一律 append-only 版本化,不原地覆盖。
