/**
 * M10 会话创建服务（Host 侧）——落地文件。
 * 批次：T2.3。依赖：ctx.sessionController / ctx.sessions（S4 结论）。
 *
 * 职责（技术设计文档 §2）：createProjectSession / openNodeSession。
 * 实现（§3.3，S4 定稿）：sessionController.create → resolveAgent →
 *   agent.followup(createUserMessage) → sessions.flush。
 * 初始 prompt 含结构化块 <!--meta-agent-config {json}-->（D10）。
 *
 * TODO(T2.3)：两个接口实现；失败路径明确错误（F4，非静默挂起）。
 */
export async function createProjectSession() {
  throw new Error('M10 createProjectSession: 桩未实现（T2.3）')
}

export async function openNodeSession() {
  throw new Error('M10 openNodeSession: 桩未实现（T2.3）')
}
