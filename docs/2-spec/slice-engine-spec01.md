# 切片引擎规范(Task Context Manifest 生成器)v1

> 上游依据:PRD v0.3 §8.3/§9.3;ONBOARDING 五把尺子。本文是 P0 待决事项 1 的定稿。
> 定位:图纸切片引擎 = 把完整战术设计文档按 Task 编译为最小必要上下文包的确定性流程。全部设计态。

---

## 一、定位与边界

**是什么**:给定一个 Task,从 L2 原文中抽取其执行所需的最小上下文,产出 Task Context Manifest(落盘文件),并完成反向校验与冗余校验。

**不是什么**:不是检索系统(不做语义相似度召回);不是文档压缩器(不改写原文,只按闭包索引抽取切片);不读 PRD 全量(PRD 只按 Task 关联的需求 ID 切片)。

**执行者**: slicer subagent(fresh context),白名单 = 任务包 + L0/L1 索引 + 闭包指定的 L2 切片。orchestrator 只收一行摘要,永不读原文。

## 二、输入

| 输入 | 来源 | 说明 |
|---|---|---|
| Task 卡 | task.yaml | id、验收标准、覆盖需求 ID、声明的上下文依赖、触及的聚合 |
| 追溯矩阵 | docs/traceability.md | Requirement ↔ DomainModel ↔ Task ↔ TestCase 映射 |
| L0/L1 索引 | docs/00-INDEX.md、index-cards/ | 定位文档与切片入口,不读原文 |
| L2 原文 | 按闭包指定的 offset/limit | **禁整读** |
| 决策日志 | docs/decisions/ | 仅取相关条目(可选段) |

## 三、抽取算法(确定性闭包扩展,10 步)

```
Step 0  加载 Task 卡:验收标准列表、需求 ID、依赖声明、触及聚合
Step 1  需求闭包:需求 ID →(追溯矩阵)→ 所属限界上下文
Step 2  模型闭包:触及聚合 → 聚合根 → 实体 → 值对象 → 领域服务
        → 不变量/业务规则(规则在聚合根,按五把尺子)
Step 3  契约闭包:Task 命令涉及的 App/API 接口;产生/消费的领域事件契约
Step 4  依赖闭包:显式声明的其他上下文契约(仅接口面,不进对方内部模型)
Step 5  可选段:相关决策(recovered/new 均可)、类似任务示例(P1)
Step 6  组装 Manifest,逐项标注来源(文档 ID + 版本 + 切片位置)
Step 7  预算检查:超限 → 先裁可选段;仍超限 → 反馈 planner 拆 Task(禁裁必给段)
Step 8  反向校验:验收标准 + 不变量清单逐项映射到 Manifest 章节,缺失即失败
Step 9  冗余校验:来源上下文 ∉ 闭包的切片 → 剔除,记录冗余率
Step 10 落盘 manifest.yaml + 摘要回传 orchestrator
```

**闭包可审计**:每一步的扩展依据写入 manifest 的 `closure_trace`,人类评审可复查"为什么这段在包里"。

## 四、Manifest Schema

```yaml
manifest_version: v1
task_id: T-104
design_doc_version: v3          # 版本钉住:设计文档升级即失效
requirement_ids: [R-12, R-13]
bounded_contexts: [订单上下文]   # 闭包结果
sections:
  - id: S1
    kind: aggregate             # aggregate|entity|vo|service|invariant|api|event|rule|requirement|decision
    title: 订单聚合
    source: docs/tactical/订单上下文.md#L120-L260
    content: <切片原文,逐字不改写>
  # ...按闭包顺序
acceptance_criteria:
  - id: AC1
    text: 下单后库存原子扣减
    mapped_sections: [S3, S5]    # 反向校验依据
budget:
  tokens_estimated: 11400       # 估算,交付时由 AgentRun 实测回填
  files: 9
validation:
  required_coverage: 1.0         # 反向校验通过
  redundancy_rate: 0.11
```

**必给**:Task、验收标准、相关聚合/实体/契约、业务规则、依赖接口。
**可选**:相关决策、类似示例。**禁给**:无关上下文、全量 PRD、全量图纸。

## 五、预算(默认值,项目可在 AGENTS.md 覆盖)

| 项 | 目标 | 硬上限 |
|---|---|---|
| Manifest Token | ≤12k | 20k |
| 切片文件数 | ≤10 | 15 |
| 单 Task 命令数(五把尺子) | ≤8 | >8 必须拆 |
| 单聚合状态数 | ≤12 | >12 必须拆 |

超硬上限 → 强制回 planner 拆 Task;超目标未超上限 → 裁可选段 + 记录告警。

## 六、反向校验(核心质量机制)

**定义**:Task 的每条验收标准 + 闭包内每条不变量,必须在 Manifest 中有对应章节且内容覆盖。覆盖率 = 100% 才通过。

**校验方法**(确定性,非语义判断):
1. 从验收标准提取断言关键词(动作+对象+约束);
2. 在闭包章节内定位对应规则/契约原文;
3. 断言 → mapped_sections 映射;无映射即缺失;
4. 缺失 → **切片缺失偏差 → 回 Task Packaging**(按 PRD §8.5 路由),不静默放行。

**原则**:切片不是越少越好,而是"不多不少、可验证"。

## 七、版本与失效

- Manifest 钉住 `design_doc_version`;设计文档升版(v2+)→ 影响分析列出受影响 Task → 其 Manifest 标记 stale → 执行前必须重新切片;
- stale Manifest 不得交付给 Developer(流转前置检查,同 §9.3 门禁防跳过机制);
- 需求升版同理:追溯矩阵变更触发受影响 Task 重切片。

## 八、执行机制(MVP,文件约定)

1. slicer subagent:fresh context,白名单路径写入派单 prompt;只读白名单;产出落盘 `tasks/<task_id>/manifest.yaml`;
2. 校验由 slicer 自检(Step 8/9)+ orchestrator 流转前抽查证据文件存在;
3. Developer subagent 输入 Schema = 本 manifest;Reviewer 输入 = manifest + 产出代码(图纸一致性比对基准);
4. 机制化(校验脚本自动化)为 P1,MVP 靠技能纪律 + 证据文件检查。

## 九、指标定义

| 指标 | 公式 | 目标 |
|---|---|---|
| 缺失率 | Σ缺失约束 / Σ约束总数(跨全部 manifest) | 0 |
| 冗余率 | 冗余 token / 总 token | <20% |
| 有效信息密度 | 必给 token / 总 token | ≥80% |
| 重切片率 | 因设计升版重切片的 Task / 总 Task | 监测项 |

## 十、边界情况

- **跨上下文 Task**:仅当 Task 卡显式声明依赖时,Step 4 才纳入对方契约;未声明而需要 → 回 planner(违反五把尺子);
- **多聚合 Task**:闭包按聚合逐个扩展;若跨聚合行为族 >1,提示 planner 按"一包一聚合一行为族"重拆;
- **需要 PRD 级上下文**(如文案/规则原文):按需求 ID 切片进 requirement 段,禁全量 PRD;
- **接手项目**:manifest 的 decision 段可含 recovered 决策,标注来源。

## 十一、与五把尺子的对齐

一包一聚合一行为族(§十)、纵向闭环 Domain+App+API+Test(Step 3 契约闭包含测试接口面)、体量上限(§五)、可验证性(§六反向校验)、规则在聚合根(Step 2 不变量定位)。

## 十二、示例(节选)

Task T-104"下单扣库存",闭包 = 订单聚合(实体:订单行;规则:库存不足拒绝下单)+ 库存上下文接口(仅 reserve 契约面)+ 需求 R-12。Manifest 9 节、11.4k token、AC1 映射 S3(库存规则原文)+S5(reserve 契约)。反向校验:AC1 断言"库存原子扣减"→ S3 含"扣减与订单创建同事务"原文 → 覆盖 ✓。
