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
import { mkdirSync } from 'node:fs'

/** 新建项目 prompt（bootstrap 指令——S4 实证结构化块完整到达）。 */
function bootstrapPrompt(config) {
  return [
    '请按下面的结构化配置块执行 bootstrap，并原样回显该 JSON 块以确认收到：',
    `<!--meta-agent-config ${JSON.stringify(config)}-->`,
  ].join('\n')
}

/** 打开节点 prompt（**不含 bootstrap 文案**——明确禁止重跑：T2.4 真机事故：
 * openNodeSession 复用 bootstrapPrompt → agent 收到「执行 bootstrap」可能重写
 * 已有文件——game 的 scaffold-manifest 被改过。数据风险——拆开）。 */
function openNodePrompt(nodeId) {
  return [
    `<!--meta-agent-config ${JSON.stringify({ action: 'open-node', nodeId })}-->`,
    `已进入节点 ${nodeId} 的会话。请等待用户指示——不要执行 bootstrap，不要改写已有文件（scaffold/state/config 已是完成态）。`,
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
    // workspace 注册（v2.4——项目 workspace 文件夹：左侧 workspaces 可见；
    // 会话归属项目 workspace 不落默认 chat workspace）。
    // **根因**：workspaceRegistry.create 要求目录已存在（stat().isDirectory()
    // 校验）——新建项目时目录还不存在（agent 才创建）→ 注册抛错被吞 → 降级 cwd
    // → 会话落 chat workspace。修：先 mkdirSync 建目录（Host 侧，非客户端 mkdir），
    // 再注册；注册失败归因可见（不静默吞）。
    let workspaceId = input.workspaceId
    if (!workspaceId && cwd) {
      try {
        // 预建目录（agent 产出前——workspace 注册要求目录存在）
        try { mkdirSync(cwd, { recursive: true }) } catch { /* 目录已存在或建失败——继续，注册时再判 */ }
        // **根因**：不能解构方法引用（const reg = ctx.workspaceRegistry?.create）
        // 再调用——JS this 绑定丢失 → create 内部 this.enqueueOperation 报
        // "Cannot read properties of undefined"（diag-workspace.log 实证）。
        // 必须直接在对象上调用，保持 this 绑定。
        if (ctx.workspaceRegistry?.create) {
          try {
            const ws = await ctx.workspaceRegistry.create(cwd, cwd.split('/').pop())
            workspaceId = ws?.id ?? ws?.workspaceId ?? null
          } catch (e) {
            // 注册失败可见归因（不静默吞——用户需要知道 workspace 没建成功）
            console.warn('[meta-agent-shell] workspaceRegistry.create 失败:', String(e?.message ?? e))
          }
        }
      } catch (e) {
        // 注册块异常可见归因（不静默吞）
        console.warn('[meta-agent-shell] workspace 注册块异常:', String(e?.message ?? e))
      }
    }
    // DSH 明确：session.create accepts workspaceId or cwd, not both——
    // workspaceId 存在时只传 workspaceId（会话归项目 workspace），
    // 否则降级 cwd（落 chat workspace）。
    created = await controller.create({
      ...(sessionId ? { sessionId } : {}),
      ...(workspaceId ? { workspaceId } : { cwd }),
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
      content: [{ type: 'text', text: bootstrapPrompt(config ?? {}) }],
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
 * openMainSession：打开项目主会话（v2.4 模型——UI 设计修正）：
 * **一个项目 = 一个 workspace + 一个主会话（orchestrator）+ DSH 原生 subagent 页；
 * 节点 ≠ 会话**——「打开会话」= 跳主会话（不创建、不 followup——followup 投消息
 * 浪费 token 且不干正事，用户实测批评）。
 * @returns {ok:true, data:{sessionId, resumed}}——Client 侧导航（DSH 原生会话页）；
 *   无导航 API 时 Client 提示位置（「主会话在侧栏 workspaces/项目名」）
 */
export async function openMainSession(ctx, input = {}) {
  const { projectPath } = input
  if (!projectPath) {
    return { ok: false, code: 'schema-rejected', message: 'openMainSession 需要 projectPath' }
  }
  if (!ctx?.sessionController?.list) {
    return { ok: false, code: 'write-failed', message: 'sessionController.list 不可用' }
  }
  // 1. workspace 注册（项目 workspace 文件夹——侧栏可见）
  // **幂等性**：workspaceRegistry.create 内部 createCanonical 查 entities Map
  // 同 path 返回已有——同一实例内重复调用安全（不会建重名 workspace）。
  // 目录已存在时直接返回已有 Workspace，不新建。
  // **根因**：不能解构方法引用（const reg = ctx.workspaceRegistry?.create）
  // 再调用——JS this 绑定丢失 → create 内部 this.enqueueOperation 报错。
  // 必须直接在对象上调用，保持 this 绑定。
  let workspaceId = null
  try {
    if (ctx.workspaceRegistry?.create) {
      const ws = await ctx.workspaceRegistry.create(projectPath, projectPath.split('/').pop())
      workspaceId = ws?.id ?? ws?.workspaceId ?? null
    }
  } catch (e) {
    // 注册失败可见归因（不静默吞——用户需要知道 workspace 没建成功）
    console.warn('[meta-agent-shell] openMainSession workspaceRegistry.create 失败:', String(e?.message ?? e))
  }

  // 2. 找项目主会话（cwd === projectPath 的非 blank 会话——v2.4：一个项目
  // 一个主会话；不是每节点一个）
  let mainSession = null
  try {
    const listed = await ctx.sessionController.list({})
    mainSession = (listed?.items ?? []).find((s) =>
      (s.cwd === projectPath || (workspaceId && s.workspaceId === workspaceId)) && !s.blank) ?? null
  } catch (e) {
    return { ok: false, code: 'read-failed', message: `主会话查找失败：${String(e?.message ?? e).slice(0, 120)}` }
  }
  if (!mainSession) {
    // 无主会话——不静默创建（用户批评：静默建会话浪费 token）——
    // 诚实提示：主会话在项目创建时建立（新建项目链路）
    return {
      ok: false,
      code: 'not-generated',
      message: '项目主会话未找到——请先在项目列表「新建项目」（主会话随项目创建）；或主会话在侧栏 workspaces/项目名',
      detail: `workspaceId=${workspaceId ?? 'null'}`,
    }
  }
  return { ok: true, data: { sessionId: mainSession.sessionId, resumed: true, workspaceId } }
}

/** openNodeSession（v2.4 语义改为 openMainSession——节点不是会话；
 * 保留导出名防调用方断裂，内部委托）。 */
export async function openNodeSession(ctx, input = {}) {
  return openMainSession(ctx, input)
}
