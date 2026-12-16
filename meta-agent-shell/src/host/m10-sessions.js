/**
 * M10 会话创建服务（Host 侧）——T2.3 实现。
 *
 * 契约（技术设计文档 §3.3，S4 实证定稿）：
 * - **不是 ctx.sessions.create**——真实通道：
 *   sessionController.create({sessionId?, workspaceId?|cwd}) →
 *   resolveAgent(sessionId) → agent.followup(createUserMessage(
 *   {content:[{type:'text',text:prompt}]})) → sessions.flush(agent.session)
 *   （**不 flush 不持久化**）；
 * - **结构化 prompt**：`<!--meta-agent-config {json}-->` 注释块（S4 实证完整
 *   到达、可解析），不用纯自然语言；
 * - **失败路径透传**：S4 实证失败在 mkdir 阶段报错（EACCES mkdir ...，
 *   非静默挂起）——M10 透传错误，不吞；
 * - **选 sessionController.create 不选 agents.create**：产品级入口
 *   （进侧栏列表、可 resume），preset/workspace 放置语义一致；
 * - **运行时 fail-loud 走接口归因**（不抛到 apply——M1 收窄应用）。
 *
 * **读写码纪律（固化防再犯）**：**按这一步是读还是写判，不按接口名判**——
 * create/sessionController 不可用/返回不合契约 = 写操作 → 写侧码 write-failed；
 * resolveAgent（读 agent handle）/读取失败 = 读操作 → 读侧码 read-failed。
 * T2.2 修过「ctx.fs 不可用用读侧码」，T2.3 又犯——此注释固化。
 *
 * 归因码（§3.1）：写操作失败全用写侧码（write-failed）；读操作用 read-failed。
 */
import { createUserMessage } from '@deepseek-ai/dsh-llm'

/** 结构化配置块（§3.3，D10）。 */
function structuredPrompt(config) {
  return [
    '请按下面的结构化配置块执行 bootstrap，并原样回显该 JSON 块以确认收到：',
    `<!--meta-agent-config ${JSON.stringify(config)}-->`,
  ].join('\n')
}

/**
 * createProjectSession：新建项目会话（Fresh 路径）。
 * @param ctx Host ctx（sessionController/sessions 注入）
 * @param input {cwd?, workspaceId?, sessionId?, config}
 * @returns 成功 {ok:true, data:{sessionId, agentPreset}}；失败归因信封（不抛）
 */
export async function createProjectSession(ctx, input = {}) {
  const { cwd, workspaceId, sessionId, config } = input
  if (!ctx?.sessionController?.create || !ctx?.sessionController?.resolveAgent) {
    // sessionController 不可用 = 写操作做不了 → 写侧码（不是读侧码）
    return { ok: false, code: 'write-failed', message: 'sessionController 不可用（create/resolveAgent 缺失）' }
  }
  let controller, sessions
  try {
    controller = ctx.sessionController
    sessions = ctx.sessions
  } catch {
    return { ok: false, code: 'write-failed', message: 'sessionController/sessions 不可用' }
  }
  if (!sessions?.flush) {
    return { ok: false, code: 'write-failed', message: 'sessions.flush 缺失（不 flush 不持久化）' }
  }
  let created
  try {
    // 1. create（放置：workspaceId 或 cwd；S4 实证返回 {sessionId, agentPreset}）
    created = await controller.create({
      ...(sessionId ? { sessionId } : {}),
      ...(workspaceId ? { workspaceId } : {}),
      ...(cwd ? { cwd } : {}),
    })
  } catch (e) {
    // create 是写操作——失败用写侧码（透传原因不吞）
    return { ok: false, code: 'write-failed', message: `会话创建失败：${String(e?.message ?? e).slice(0, 160)}`, detail: String(e?.message ?? e).slice(0, 160) }
  }
  const sid = created?.sessionId ?? created?.id
  if (!sid) {
    // create 写操作的返回不合契约 → 写侧码（不是读接口的内容解析失败）
    return { ok: false, code: 'write-failed', message: '会话创建返回无 sessionId', detail: JSON.stringify(created).slice(0, 160) }
  }
  let agent
  try {
    // 2. resolveAgent → agent handle
    const found = await controller.resolveAgent(sid)
    agent = found && !('error' in found) ? found.agent : null
  } catch (e) {
    return { ok: false, code: 'read-failed', message: `resolveAgent 失败：${String(e?.message ?? e).slice(0, 120)}` }
  }
  if (!agent) {
    return { ok: false, code: 'read-failed', message: '无法获取 agent handle（resolveAgent 返回错误）' }
  }
  try {
    // 3. followup 投结构化 prompt（D10）——**必须 await**（异步抛错否则逃过 catch）
    await agent.followup(createUserMessage({
      content: [{ type: 'text', text: structuredPrompt(config ?? {}) }],
      source: { kind: 'user' },
    }))
  } catch (e) {
    return { ok: false, code: 'write-failed', message: `followup 投指令失败：${String(e?.message ?? e).slice(0, 120)}` }
  }
  try {
    // 4. flush（不 flush 不持久化）
    await sessions.flush(agent.session)
  } catch (e) {
    return { ok: false, code: 'write-failed', message: `sessions.flush 失败：${String(e?.message ?? e).slice(0, 120)}` }
  }
  return { ok: true, data: { sessionId: sid, agentPreset: created?.agentPreset ?? null } }
}

/**
 * openNodeSession：打开节点会话（prompt 只含「打开节点」指令，不含裁决——§3.3）。
 */
export async function openNodeSession(ctx, input = {}) {
  const { projectPath, nodeId } = input
  if (!projectPath || nodeId === undefined) {
    // 参数不合契约（写操作参数校验）→ schema-rejected（写侧码，不是读侧码）
    return { ok: false, code: 'schema-rejected', message: 'openNodeSession 需要 projectPath + nodeId' }
  }
  return createProjectSession(ctx, {
    cwd: projectPath,
    config: { action: 'open-node', nodeId },
  })
}
