/**
 * M6 会话发起器（Client 侧编排）——T2.4 实现：新建链路串联。
 *
 * 契约（技术设计文档 §5.1 + PRD §7.1 三态）：
 * - **轮询检测在 Client 侧**（§5.1 定案）：定期调 Host readAsset('docs/state.md')
 *   到 ok:true 为止（bootstrap agent 写出 state.md 的信号），间隔 1.5s、
 *   **超时 120s 转失败态**（F5）——Host 侧轮询会占住请求，Client 轮询是常规做法；
 * - **登记是外壳侧**（SPEC-02 §十三 + PRD §8.2：写入方=外壳侧，bootstrap agent
 *   不写）——检测到 state.md 出现后调 appendRegistry（M8），不是 agent 写注册表；
 * - **登记失败（F2）**→ 失败态 + 重试；**项目在 workspace 不丢**（agent 已写
 *   scaffold），只是不在列表里——用户重试登记即可；
 * - **超时不取消会话**（agent 的工作不该被外壳取消——agent 继续跑，state.md
 *   最终出现后可手动刷新/重试登记）；失败态给「重试检测」按钮；
 * - **M9 不是初始写入**（初始 bootstrap-config 是 agent 写）——串联时别调
 *   writeConfig 当初始写入（双写冲突）；
 * - **Host 逻辑与 React 组件分离**（架构组提醒 7）：本模块是编排函数（注入式
 *   readers），三态经回调 onState 上报，UI 层（T1.x 组件）消费——不混。
 *
 * 注入 readers（生产由 Host 提供，单测注入假实现）：
 * - createSession(ctx, input) → M10 createProjectSession——**ctx 显式传**
 *   （生产真 ctx；测试传 null + 假 readers 不读 ctx）
 * - readAsset(ctx, projectPath, relPath) → M5/host-read readAsset
 * - appendRegistry(record) → M8 appendRegistry（无 ctx）
 */
export const FLOW_TIMEOUT_MS = 300_000 // F5：超时 300s 转失败态（不取消会话）
// 实证调整（2026-12-20）：原 120s 不够——bootstrap agent 实际产出 state.md
// 需 ~3 分钟（session --mnt-ai-storage-game-game-2--：23:05 创建 → 23:08:43 写出），
// 120s 在 23:07 超时 → 未登记 → 列表空。300s 覆盖实证时长。
export const POLL_INTERVAL_MS = 1_500 // 轮询间隔 1.5s（不刷屏、不过慢）

// 13：bootstrap 后契约自检——单一解析源（M7），不重复实现解析逻辑
import { parseState, parseScaffold, parseConfig } from '../shared/m7-parse.js'

/**
 * 13：bootstrap 后契约自检——state/scaffold/config 三件套任一不可解析 →
 * 不登记，返回明确错误让主会话修复后重试（防契约漂移：state 重复步骤/缺表头、
 * scaffold 缺段、config 非法 JSON/缺必填字段）。只用于轮询成功路径
 * （state.md 已存在——超时路径不插，state.md 不存在是预期降级）。
 * 口径（团队确认）：三者都强制存在 + 可解析；config 必填字段
 * （schema/delivery/complexity）缺失 → field-missing 拒绝。
 */
async function runBootstrapSelfCheck(ctx, projectPath, readers, stateText) {
  // 1) state.md（核心——进度数据源）
  const stateParsed = parseState({ text: stateText, exists: true, context: {} })
  if (!stateParsed.ok) {
    return {
      ok: false,
      code: stateParsed.code ?? 'parse-failed',
      message: `state.md 契约自检失败：${stateParsed.detail ?? stateParsed.code}；请主会话修复后重试`,
    }
  }
  // 2) scaffold-manifest.md
  const scaffoldEnv = await readers.readAsset(ctx, projectPath, 'docs/scaffold-manifest.md')
  if (!scaffoldEnv.ok) {
    const detail = scaffoldEnv.code === 'not-generated'
      ? 'bootstrap 产物 scaffold-manifest.md 未生成（请等待 bootstrap 完成或让主会话重写后重试）'
      : `scaffold-manifest.md 读取失败：${scaffoldEnv.message ?? scaffoldEnv.code}`
    return { ok: false, code: scaffoldEnv.code ?? 'parse-failed', message: detail }
  }
  const scaffoldParsed = parseScaffold({ text: scaffoldEnv.data.text, exists: true, context: {} })
  if (!scaffoldParsed.ok) {
    return {
      ok: false,
      code: scaffoldParsed.code ?? 'parse-failed',
      message: `scaffold-manifest.md 契约自检失败：${scaffoldParsed.detail ?? scaffoldParsed.code}；请主会话修复后重试`,
    }
  }
  // 3) bootstrap-config.json
  const configEnv = await readers.readAsset(ctx, projectPath, 'docs/bootstrap-config.json')
  if (!configEnv.ok) {
    const detail = configEnv.code === 'not-generated'
      ? 'bootstrap 产物 bootstrap-config.json 未生成（请等待 bootstrap 完成或让主会话重写后重试）'
      : `bootstrap-config.json 读取失败：${configEnv.message ?? configEnv.code}`
    return { ok: false, code: configEnv.code ?? 'parse-failed', message: detail }
  }
  const configParsed = parseConfig({ text: configEnv.data.text, exists: true, context: {} })
  if (!configParsed.ok) {
    return {
      ok: false,
      code: configParsed.code ?? 'parse-failed',
      message: `bootstrap-config.json 契约自检失败：${configParsed.detail ?? configParsed.code}；请主会话修复后重试`,
    }
  }
  // 必填字段缺失（schema/delivery/complexity）→ 拒绝（团队口径）
  const required = ['schema', 'delivery', 'complexity']
  const missingRequired = (configParsed.missing ?? []).filter((m) => required.includes(m.field))
  if (missingRequired.length > 0) {
    return {
      ok: false,
      code: 'field-missing',
      message: `bootstrap-config.json 缺少必填字段：${missingRequired.map((m) => m.field).join('、')}；请主会话修复后重试`,
    }
  }
  return { ok: true }
}

/**
 * 新建项目流程编排（客户端轮询版）。
 * @param ctx Host ctx（生产传入——createSession/readAsset 需要真 ctx；
 *   测试传 null + 假 readers 不读 ctx）
 * @param input {cwd|workspaceId, config, projectName, sessionId?（重试回传）, _retry?}
 * @param readers {createSession, readAsset, appendRegistry}
 * @param onState (state, detail) => void —— state ∈ creating|detecting|success|failed
 * @returns 最终结果信封（成功 {ok:true, data:{sessionId, registered}} /
 *          失败 {ok:false, code, message, data?:{sessionId}}——超时/登记失败带
 *          sessionId 供重试检测）
 */
export async function createProjectFlow(ctx, input, readers, onState) {
  const report = (state, detail) => onState?.(state, detail)
  if (!readers?.createSession || !readers?.readAsset || !readers?.appendRegistry) {
    report('failed', 'readers 未注入（createSession/readAsset/appendRegistry）')
    return { ok: false, code: 'read-failed', message: 'readers 未注入（生产由 Host 提供）' }
  }

  let sessionId = input.sessionId
  if (!input._retry || !sessionId) {
    // 1. 创建会话（Host 侧，写操作）——**真 ctx**（测试传 null + 假 readers）
    report('creating', '创建会话…')
    const created = await readers.createSession(ctx, {
      cwd: input.cwd,
      workspaceId: input.workspaceId,
      config: input.config,
    })
    if (!created.ok) {
      report('failed', created.message)
      return created // create 失败透传（写侧码 write-failed）
    }
    sessionId = created.data.sessionId
    report('creating', `会话 ${sessionId} 已创建，bootstrap 执行中`)
  } else {
    // 重试检测：跳过 create（会话已在跑——超时/登记失败后回传原 sessionId）
    // state 用 detecting（不是 creating——语义是"检测中"不是"创建中"）
    report('detecting', `重试检测：会话 ${sessionId} 已在跑（跳过创建）`)
  }

  // 2. 轮询检测（Client 侧，§5.1 定案）：readAsset state.md 到 ok 为止
  const projectPath = input.cwd ?? input.workspaceId
  const timeoutMs = input.timeoutMs ?? FLOW_TIMEOUT_MS // 测试注入（生产 120s，F5）
  const pollMs = input.pollIntervalMs ?? POLL_INTERVAL_MS // 测试注入（生产 1.5s）
  const deadline = Date.now() + timeoutMs
  let stateText = null // 13：轮询成功后的 state.md 原文（循环外可见——自检用）
  for (;;) {
    const stateEnv = await readers.readAsset(ctx, projectPath, 'docs/state.md')
    if (stateEnv.ok) { stateText = stateEnv.data.text; break }
    if (Date.now() > deadline) {
      // **超时 ≠ 失败**（用户反馈实证：agent 实际需 ~10 分钟，300s 窗口不够——
      // 但项目/会话已创建，不该不显示）。超时仍登记项目（state 标记待续），
      // 列表能显示；后续 state.md 出现后刷新列表即更新状态。
      report('detecting', `轮询超时（${timeoutMs / 1000}s）——state.md 未在窗口内出现，但项目/会话已创建，先登记（state 待续）`)
      // 超时路径复用登记逻辑（state 标记为待续——不阻塞登记）
      const record = {
        id: input.projectName ?? input.projectId ?? sessionId,
        ts: new Date().toISOString(),
        path: projectPath,
        name: input.projectName ?? projectPath.split('/').pop(),
        state_ref: 'docs/state.md',
        mainSessionId: sessionId,
      }
      const registered = await readers.appendRegistry(record)
      if (!registered.ok) {
        report('failed', registered.message)
        return {
          ok: false, code: registered.code, message: registered.message,
          data: { sessionId },
        }
      }
      report('success', `项目已登记：${record.name}（state.md 待出现，稍后刷新）`)
      return {
        ok: true,
        data: { sessionId, registered: true, record, stateDetected: false },
      }
    }
    await new Promise((r) => setTimeout(r, pollMs))
  }
  report('detecting', 'state.md 出现——检测 bootstrap 产出')

  // 13：bootstrap 后契约自检（state/scaffold/config 三件套——任一失败不登记，
  // 返回明确错误让主会话修复后 retryDetection 重试；防契约漂移第 7 例）
  report('detecting', '契约自检中…')
  const selfCheck = await runBootstrapSelfCheck(ctx, projectPath, readers, stateText)
  if (!selfCheck.ok) {
    report('failed', selfCheck.message)
    return {
      ok: false,
      code: selfCheck.code,
      message: selfCheck.message,
      data: { sessionId }, // 供 retryDetection 重试（跳过 create，再次轮询 + 自检 + 登记）
    }
  }

  // 3. 登记（外壳侧——appendRegistry，不是 agent 写注册表；v2.4：记录主会话
  // sessionId——「打开会话」= 跳主会话，不新建）
  const record = {
    id: input.projectName ?? input.projectId ?? sessionId,
    ts: new Date().toISOString(),
    path: projectPath,
    name: input.projectName ?? projectPath.split('/').pop(),
    state_ref: 'docs/state.md',
    mainSessionId: sessionId, // v2.4：项目主会话（新建链路创建的会话即主会话——
    // 未定义变量会 ReferenceError：登记崩在 appendRegistry 前，文件/session 已成功但项目不在列表）
  }
  const registered = await readers.appendRegistry(record)
  if (!registered.ok) {
    // F2：登记失败——项目在 workspace 不丢（agent 已写 scaffold），只是不在
    // 列表里——失败态 + 重试（data.sessionId 供重试回传）
    report('failed', registered.message)
    return {
      ok: false, code: registered.code, message: registered.message,
      data: { sessionId }, // 重试检测回传——跳过 create
    }
  }
  report('success', `项目已登记：${record.name}`)
  return { ok: true, data: { sessionId, registered: true, record, stateDetected: true } }
}

/** 重试检测（超时/登记失败后——state.md 出现后补登记；回传原 sessionId
 * 跳过 create，不重复创建会话）。 */
export async function retryDetection(ctx, input, readers, onState) {
  return createProjectFlow(ctx, { ...input, _retry: true }, readers, onState)
}
