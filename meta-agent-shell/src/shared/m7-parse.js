/**
 * M7 解析层（共享，纯函数）——落地文件。
 * 批次：T1.1（第一批）。依赖：无（纯函数，可单测）。
 *
 * 职责（技术设计文档 §2）：md/json → 结构化视图模型，含六类缺失归因；
 * 不做 IO、不写。接口（§3.4）：parseState / parseDecisions / parseMemory /
 * parseExecutionMap / parseConfig / parseScaffold。
 *
 * 统一约定：所有解析返回带 missing:[] 与 schemaVersion；不抛异常，
 * 畸形输入返回“解析失败 + 原始片段引用”。
 *
 * TODO(T1.1)：六个纯函数实现 + 六类归因单测（未走到/可选跳过/类型不启用/
 * 未生成/解析失败/字段真缺）。
 */
export function parseState() {
  throw new Error('M7 parseState: 桩未实现（T1.1）')
}

export function parseDecisions() {
  throw new Error('M7 parseDecisions: 桩未实现（T1.1）')
}

export function parseMemory() {
  throw new Error('M7 parseMemory: 桩未实现（T1.1）')
}

export function parseExecutionMap() {
  throw new Error('M7 parseExecutionMap: 桩未实现（T1.1）')
}

export function parseConfig() {
  throw new Error('M7 parseConfig: 桩未实现（T1.1）')
}

export function parseScaffold() {
  throw new Error('M7 parseScaffold: 桩未实现（T1.1）')
}
