/**
 * M6 会话发起器（Client→Host）——落地文件。
 * 批次：T2.4。依赖：M1、M10。
 *
 * 职责（技术设计文档 §2）：把“进入会话/发起裁决”转成 Host 侧
 * sessionController 调用；不写资产、不裁决。
 *
 * TODO(T2.4)：Client 表达意图 → Host 调用；新建链路串联
 * （表单 → 创建 → 检测 state.md → appendRegistry → 列表刷新）；
 * 超时 120s 转失败态可重试/取消（F5）。
 */
export function SessionLauncher() {
  throw new Error('M6 SessionLauncher: 桩未实现（T2.4）')
}
