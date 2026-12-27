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
import { mkdirSync, appendFileSync } from 'node:fs'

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
 * findMainSession：只找项目主会话 sessionId（打开会话用——不需要 agent handle）。
 * 9.7：注册表 mainSessionId 优先（权威）；回退候选查找（同项目非 blank）；
 * 多候选优先 session- 前缀（M9 实证主会话形态）；仍无法唯一确定 → 诚实失败，
 * 绝不随便返回任务会话。
 */
async function findMainSession(ctx, projectPath, preferredMainSessionId) {
  if (!projectPath) {
    return { ok: false, code: 'schema-rejected', message: 'projectPath 必填' }
  }
  if (!ctx?.sessionController?.list) {
    return { ok: false, code: 'read-failed', message: 'sessionController.list 不可用' }
  }
  let workspaceId = null
  try {
    if (ctx.workspaceRegistry?.create) {
      const ws = await ctx.workspaceRegistry.create(projectPath, projectPath.split('/').pop())
      workspaceId = ws?.id ?? ws?.workspaceId ?? null
    }
  } catch (e) {
    console.warn('[meta-agent-shell] workspaceRegistry.create 失败:', String(e?.message ?? e))
  }
  let items = []
  try {
    const listed = await ctx.sessionController.list({})
    items = listed?.items ?? []
  } catch (e) {
    return { ok: false, code: 'read-failed', message: `主会话查找失败：${String(e?.message ?? e).slice(0, 120)}` }
  }
  const sidOf = (s) => s.sessionId ?? s.id
  const norm = (p) => String(p ?? '').replace(/\/+$/, '')
  const pick = (s) => ({ ok: true, data: { sessionId: sidOf(s), workspaceId, session: s } })

  // 1) 注册表 mainSessionId 优先（权威）
  if (preferredMainSessionId) {
    const hit = items.find((s) => sidOf(s) === preferredMainSessionId)
    if (hit) return pick(hit)
    console.warn('[meta-agent-shell] mainSessionId 未在 list 中找到，回退候选查找:', preferredMainSessionId)
  }

  // 2) 回退：同项目非 blank 会话
  const candidates = items.filter((s) =>
    !s.blank && (norm(s.cwd) === norm(projectPath) || (workspaceId && s.workspaceId === workspaceId))
  )
  if (!candidates.length) {
    return {
      ok: false,
      code: 'not-generated',
      message: '项目主会话未找到——请先在项目列表「新建项目」（主会话随项目创建）；或主会话在侧栏 workspaces/项目名',
    }
  }
  // 3) 只有一个候选 → 用它
  if (candidates.length === 1) return pick(candidates[0])
  // 4) 多候选：优先 session- 前缀（M9 实证主会话形态）
  const prefixed = candidates.filter((s) => String(sidOf(s)).startsWith('session-'))
  if (prefixed.length === 1) return pick(prefixed[0])
  // 5) 仍无法唯一确定 → 诚实失败，绝不随便返回任务会话
  return {
    ok: false,
    code: 'read-failed',
    message: `主会话无法唯一确定（候选 ${candidates.length} 个：${candidates.slice(0, 3).map(sidOf).join('、')}）——请从侧栏 Workspaces/${projectPath.split('/').pop()} 打开，或检查注册表 mainSessionId`,
  }
}

/**
 * getOrResolveMainAgent：定位项目主会话并解析 agent handle
 * （startGateAdjudication 复用——打开会话不需要 agent handle，裁决 followup 才需要）。
 */
async function getOrResolveMainAgent(ctx, projectPath, preferredMainSessionId) {
  const foundSession = await findMainSession(ctx, projectPath, preferredMainSessionId)
  if (!foundSession.ok) return foundSession
  const { sessionId, workspaceId } = foundSession.data
  if (!ctx.sessionController?.resolveAgent) {
    return { ok: false, code: 'read-failed', message: 'sessionController.resolveAgent 不可用' }
  }
  let found
  try {
    found = await ctx.sessionController.resolveAgent(sessionId)
  } catch (e) {
    return { ok: false, code: 'read-failed', message: `resolveAgent 失败：${String(e?.message ?? e).slice(0, 120)}` }
  }
  if (found && 'error' in found) {
    return {
      ok: false,
      code: 'read-failed',
      message: `主会话 ${sessionId} 存在但 agent 未激活：${String(found.error ?? '').slice(0, 120)}——请先点「打开主会话」进入会话页激活后，再发起裁决`,
    }
  }
  const agent = found?.agent ?? null
  if (!agent) {
    return {
      ok: false,
      code: 'read-failed',
      message: `主会话 ${sessionId} 存在但无法获取 agent handle（agent 未激活）——请先打开主会话页面后重试`,
    }
  }
  return { ok: true, data: { agent, sessionId, workspaceId } }
}

/**
 * openMainSession：打开项目主会话（v2.4——不创建、不 followup）。
 * 9.6：只用 findMainSession（sessionId 导航）——不依赖 resolveAgent
 * （主会话 agent 未激活时打开会话仍应成功）。
 */
export async function openMainSession(ctx, input = {}) {
  const r = await findMainSession(ctx, input?.projectPath, input?.mainSessionId)
  if (!r.ok) return r
  return { ok: true, data: { sessionId: r.data.sessionId, resumed: true, workspaceId: r.data.workspaceId } }
}

/**
 * startGateAdjudication：发起门禁裁决（9.3——外壳只发起不裁决）。
 * 向主会话 followup 结构化裁决请求——agent 用 ask_user_question 弹三态选择
 * （通过/部分通过并重估/驳回并回滚），用户选择后 agent 落盘 verdict。
 * 外壳不写 verdict——只回显。
 */
export async function startGateAdjudication(ctx, input = {}) {
  const { projectPath, nodeId, gateStatus, gateReason, reestimateItems, rollbackTo } = input ?? {}
  if (!projectPath || nodeId == null) {
    return { ok: false, code: 'field-missing', message: 'projectPath/nodeId 必填' }
  }
  // 1. 取主会话 agent（复用——不新建重复会话；9.7：优先注册表 mainSessionId）
  const r = await getOrResolveMainAgent(ctx, projectPath, input?.mainSessionId)
  if (!r.ok || !r.data?.agent) return r
  const { agent, sessionId } = r.data
  // 2. 结构化裁决请求（不是让用户手打——契约漂移血泪教训）
  const prompt = [
    '[Meta-Agent 门禁裁决请求]',
    `项目路径：${projectPath}`,
    `门禁节点：步骤 ${nodeId}`,
    `当前门禁状态：${gateStatus ?? 'unknown'}`,
    `当前理由：${gateReason ?? '—'}`,
    `待重估项：${(reestimateItems ?? []).join('；') || '无'}`,
    `回滚目标：${rollbackTo ?? '无'}`,
    '',
    '请执行以下裁决流程：',
    '1. 读取 docs/gates/ 下该节点最新门禁文件、docs/state.md 及该节点对应产物；',
    '2. 调用 ask_user_question 向用户发起结构化选择，选项必须包含：',
    '   - 通过（passed）',
    '   - 部分通过并重估（passed_with_reestimate，需用户填写 reestimateItems）',
    '   - 驳回并回滚（rejected，需确认 rollbackTo）',
    `3. 用户选择后，必须写入新文件：${projectPath}/docs/gates/${nodeId}-<verdict>-<YYYYMMDD-HHmmss>.json`,
    '   文件名 verdict 段只能是 passed / passed_with_reestimate / rejected（下划线，不得用连字符或驼峰）；',
    '   JSON 必须包含字段：verdict（三值之一）、reestimateItems（数组）、rollbackTo（字符串或 null）、reason（字符串）、decidedAt（ISO8601）；',
    '4. 追加 docs/audit/events.jsonl（含 gate.adjudicated / nodeId / verdict / decidedAt）；',
    '5. 若裁决为 rejected：按 rollbackTo 更新 docs/state.md 断点；若项目已推进到后续步骤，必须按 SPEC-03 偏差路由标记下游产物 stale/回滚，禁止只改门禁文件；',
    '6. 若 passed_with_reestimate：保留重估项，并在下游节点关闭前阻止进入执行/交付；',
    '7. 外壳不写 verdict，裁决结果由你落盘。',
  ].join('\n')
  // 3. followup 投结构化请求（发起裁决才 followup——打开主会话不 followup）
  try {
    await agent.followup(createUserMessage({
      content: [{ type: 'text', text: prompt }],
      source: { kind: 'user' },
    }))
  } catch (e) {
    return { ok: false, code: 'write-failed', message: `followup 投裁决请求失败：${String(e?.message ?? e).slice(0, 120)}` }
  }
  // 4. flush（持久化）——9.5 小项 2：不 flush 不持久化显式失败（不静默跳过）
  if (!ctx.sessions?.flush) {
    return { ok: false, code: 'write-failed', message: 'sessions.flush 缺失（裁决请求未持久化）' }
  }
  try {
    await ctx.sessions.flush(agent.session)
  } catch (e) {
    return { ok: false, code: 'write-failed', message: `sessions.flush 失败：${String(e?.message ?? e).slice(0, 120)}` }
  }
  return { ok: true, data: { sessionId, nodeId: String(nodeId), followupSent: true } }
}

/**
 * listProjectSessions（10.5：项目会话列表——任务会话映射数据源）。
 * 复用 workspace 注册 + sessionController.list 过滤——返回同项目非 blank 会话
 * （排除主会话由调用方按 mainSessionId 过滤）。
 */
export async function listProjectSessions(ctx, projectPath) {
  if (!projectPath) {
    return { ok: false, code: 'schema-rejected', message: 'projectPath 必填' }
  }
  if (!ctx?.sessionController?.list) {
    return { ok: false, code: 'read-failed', message: 'sessionController.list 不可用' }
  }
  let workspaceId = null
  try {
    if (ctx.workspaceRegistry?.create) {
      const ws = await ctx.workspaceRegistry.create(projectPath, projectPath.split('/').pop())
      workspaceId = ws?.id ?? ws?.workspaceId ?? null
    }
  } catch (e) {
    console.warn('[meta-agent-shell] workspaceRegistry.create 失败:', String(e?.message ?? e))
  }
  let items = []
  try {
    const listed = await ctx.sessionController.list({})
    items = listed?.items ?? []
  } catch (e) {
    return { ok: false, code: 'read-failed', message: `会话列表读取失败：${String(e?.message ?? e).slice(0, 120)}` }
  }
  const norm = (p) => String(p ?? '').replace(/\/+$/, '')
  const sessions = items.filter((s) =>
    !s.blank && (norm(s.cwd) === norm(projectPath) || (workspaceId && s.workspaceId === workspaceId))
  )
  // 10.5 诊断：dump 8 条会话的完整 projections（团队要求——找「执行 S1-1…」字段路径）
  try {
    appendFileSync('/mnt/ai-storage/Meta_agent_dev/diag-taskSessions.log',
      `[${new Date().toISOString()}] projections dump:\n` +
      JSON.stringify(sessions.map((s) => ({
        sessionId: s.sessionId ?? s.id,
        parentSessionId: s.parentSessionId ?? null,
        projectionsKeys: s.projections ? Object.keys(s.projections) : null,
        projections: s.projections,
      })), null, 2) + '\n')
  } catch (e) { /* ignore */ }

  // 10.5：label 提取——直接字段 + deepFindTitle 兜底递归（只认 title/label 等键下的
  // 字符串——不返回任意字符串：projections.kind='cached' 曾把 deepFindTitle 污染成
  // 返回 'cached'，导致 label 全错、byStory 空——诊断 dump 实锤标题路径：
  // 主会话 projections.values.title / 任务会话 projections.values.taskMap.subagents[].label）
  const deepFindTitle = (obj, depth = 0) => {
    if (!obj || depth > 5) return ''
    if (Array.isArray(obj)) {
      for (const v of obj) {
        const hit = deepFindTitle(v, depth + 1)
        if (hit) return hit
      }
      return ''
    }
    if (typeof obj === 'object') {
      for (const k of ['title', 'label', 'name', 'displayName', 'descriptor']) {
        if (typeof obj[k] === 'string' && obj[k]) return obj[k]
      }
      for (const v of Object.values(obj)) {
          const hit = deepFindTitle(v, depth + 1)
          if (hit) return hit
        }
    }
    return ''
  }
  const pickLabel = (s) => {
    const direct = s.label ?? s.title ?? s.name ?? ''
    if (direct) return String(direct)
    return String(deepFindTitle(s.projections) ?? '')
  }
  const normalized = sessions.map((s) => ({
    sessionId: s.sessionId ?? s.id,
    label: pickLabel(s),
    parentSessionId: s.parentSessionId ?? null,
    updatedAt: s.updatedAt ?? null,
    cwd: s.cwd ?? null,
    workspaceId: s.workspaceId ?? null,
  }))
  return { ok: true, data: { items: normalized, workspaceId } }
}

/** openNodeSession（v2.4 语义改为 openMainSession——节点不是会话；
 * 保留导出名防调用方断裂，内部委托）。 */
export async function openNodeSession(ctx, input = {}) {
  return openMainSession(ctx, input)
}
