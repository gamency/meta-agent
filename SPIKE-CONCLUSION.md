# Gate-Spike 结论:门禁决策三态主链路验证(2026-12-11)

> 目标:半天跑通主链路——human 三态决策 → 决策数据落盘 → 外壳只读消费。
> 位置:design/gate-spike/(插件已安装)+ spike-output/gate-decision.json。

---

## 一、方案修正(执行前按铁律核实,推翻了原方案的 3 个假设)

原方案(外部提供)假设了三个未验证 API,执行前核实推翻:

| 原方案假设 | 核实结果 | 采用的实际路径 |
|---|---|---|
| `ctx.http.post/get` RPC 写盘 | 已安装生态无此 API;workspace-files 服务**明确无 mutation**(README 原文 "exposes no mutation operation") | 写盘走 **agent 写工具**(会话内,已验证) |
| `ctx.fs.writeText` | 同上,插件侧无文件写权限 | 同上 |
| client 侧触发 `ask_user_question` | 该工具由 agent 在**会话内**调用,client 无法直接触发 | 触发=**打开会话**,agent 在会话内发起三态决策 |

**实际主链路**(全部已验证原语):
```
human 三态决策(ask_user_question,agent 在会话内发起)
  → agent 写决策文件(write 工具,已验证)
  → 外壳 aside 面板只读消费(workspaceFiles.read,已验证)
```

## 二、执行结果

### 2.1 三态写入+回读验证(全部通过)

| verdict | 写入内容 | 回读 |
|---|---|---|
| passed | `{"verdict":"passed","reestimateItems":[],"rollbackTo":null,"reason":null}` | ✓ |
| passed_with_reestimate | `reestimateItems:["术语一致性","R17 回链"]` | ✓ |
| rejected | `rollbackTo:4,"reason":"上下文划分需重来"` | ✓ |

决策文件 append-only 轮次记录,外壳经 workspaceFiles.read 分页读取解析 JSON 回显——**只读消费链路通**。

### 2.2 插件安装与结构

- `@local/gate-spike` 已安装(applied):aside 面板(order 30)+侧栏入口(order 40,id=gate-spike)——**key=id 范式**(schedule 源码验证)避开了此前 main key 不匹配的坑;
- 面板功能:读决策文件回显三态(通过=品牌色/部分=琥珀/驳回=红)+「触发门禁决策流」按钮(打开会话);
- host 半:只读注册(无写操作——守住"外壳只读、状态源唯一"边界)。

### 2.3 中途修复的 bug(记录)

- client.js 括号失衡(apply 闭合缺行)——node --check 捕获后修复;decision-flow.sh 参数解析两次修正(脆弱位置参数→显式 flag)。

## 三、结论

**主链路可信验证通过**:交互(human 三态)→ 聚合(agent)→ 写盘(决策文件)→ 只读消费(外壳)四段全通,且每段用的都是已验证原语(ask_user_question/agent 写工具/workspaceFiles.read),无未验证假设。

**路径 B(原生 ask_user_question)的定位**:门禁决策**发生在会话里**(agent 发起三态提问,human 原生作答)——这是产品纪律"交互型任务禁一键确认"的天然载体;外壳 aside 面板只做**决策回显+触发入口**,不做交互控件(与"外壳=导航层"架构一致)。

**对路径 A(自定义三态 UI)的判断**:主链路已通,路径 A 只是换更干净的 UI 壳(单次渲染三态选择器 vs 三次 ask_user_question 串联),底层文件格式与只读消费不用重写——**投入依据已具备,但非必需**:原生 ask_user_question 的三态串联(通过→部分→驳回回退)是可用降级形态,路径 A 可作为 P2 增强。

**遗留**:① aside 面板读的是 spike 专用路径(正式实现应对接 docs/gates/ 证据文件约定);② 触发按钮打开会话后,agent 需按 SOP 发起三态决策(该 SOP 属交互台技能内容,待方法论载体升级)。

## 四、沉淀的事实(回写 SPEC-05)

1. workspace-files 无 mutation——**任何"外壳写盘"方案不可行**,写盘必须走会话内 agent;
2. ask_user_question 是会话内工具——client 侧只能"打开会话"触发,不能直接调用;
3. aside 面板三态回显的色彩语义(品牌/琥珀/红)已在 spike 实现,可复用。
