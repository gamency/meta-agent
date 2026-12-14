/**
 * M11 审计只读消费（Client 侧）——落地文件。
 * 批次：T3.1。依赖：M7。
 *
 * 职责（技术设计文档 §2）：读 docs/audit/events.jsonl 供统计带；不写。
 *
 * TODO(T3.1)：统计数字与 events.jsonl 一致；解析失败有归因。
 */
export async function readAuditStats() {
  throw new Error('M11 readAuditStats: 桩未实现（T3.1）')
}
