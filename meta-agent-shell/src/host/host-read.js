/**
 * Host 读接口（技术设计文档 §3.1，M5 → Host）——T1.2 实现 + T2.4 重建
 * （清理 sed 误删后按完整版重建——readAsset/readConfig/listDir/readRegistry/listProjects）。
 *
 * 统一信封（§3.1）：成功 `{ok:true, data}`；失败 `{ok:false, code, message, detail?}`
 * ——不抛，code 用 §3.1 总表（视图层按 code 渲染）。
 *
 * - `readAsset(ctx, projectPath, relPath)`：`fs.resolve` → `readText`；
 *   文件缺失（FS_NOT_FOUND）→ `not-generated`；权限/IO 失败 → `read-failed`；
 * - `readConfig(ctx, projectPath)`：读 `docs/bootstrap-config.json` +
 *   M7 parseConfig——输出配置对象；parse 失败透传（不吞成成功）；
 * - `listDir(ctx, projectPath, relDir)`：目录枚举（S1 实证 fs.listDir 存在）；
 * - `readRegistry(ctx)`：委托 M8（解包归因信封——M8 不抛）；
 * - `listProjects(ctx)`：注册表 + 每项目 state 摘要（T2.4：readRegistry →
 *   每项目 readAsset state.md → parseState → 摘要；项目完成判定=全部适用节点
 *   completed；currentStep=断点：in_progress 优先、无则最后一个 completed）。
 */
import { parseConfig } from '../shared/m7-parse.js'

/** FsError code → 读接口归因（§3.1 总表）。 */
function readFailureEnvelope(e, relPath) {
  const msg = String(e?.message ?? e)
  if (/FS_NOT_FOUND|not found|ENOENT/i.test(msg)) {
    return { ok: false, code: 'not-generated', message: `${relPath} 不存在`, detail: msg.slice(0, 120) }
  }
  if (/FS_PERMISSION_DENIED|permission denied|EACCES|EPERM/i.test(msg)) {
    return { ok: false, code: 'read-failed', message: `${relPath} 读取被拒（权限）`, detail: msg.slice(0, 120) }
  }
  return { ok: false, code: 'read-failed', message: `${relPath} 读取失败`, detail: msg.slice(0, 120) }
}

/** readAsset：项目路径 + 相对路径 → 文本信封（内部 resolve 成 FsTarget）。 */
export async function readAsset(ctx, projectPath, relPath) {
  try {
    const target = await ctx.fs.resolve(`${projectPath}/${relPath}`)
    const text = await ctx.fs.readText(target)
    return { ok: true, data: { text } }
  } catch (e) {
    return readFailureEnvelope(e, relPath)
  }
}

/** readConfig：bootstrap-config.json → 配置对象信封（含字段级 missing）。 */
export async function readConfig(ctx, projectPath) {
  const envelope = await readAsset(ctx, projectPath, 'docs/bootstrap-config.json')
  if (!envelope.ok) return envelope // not-generated / read-failed 信封直通
  const parsed = parseConfig({ text: envelope.data.text, exists: true, context: {} })
  if (!parsed.ok) {
    // parseConfig 文件级失败（JSON 坏/顶层非对象）透传——不能吞成 ok:true+data:undefined
    return { ok: false, code: parsed.code, message: parsed.detail, detail: parsed.detail }
  }
  return { ok: true, data: parsed.data, missing: parsed.missing }
}

/** listDir：项目相对目录 → 文件名列表（ctx.fs.listDir 已验证存在，S5）。 */
export async function listDir(ctx, projectPath, relDir) {
  try {
    const target = await ctx.fs.resolve(`${projectPath}/${relDir}`)
    const entries = await ctx.fs.listDir(target)
    return { ok: true, data: { files: entries.map((e) => e.name ?? e) } }
  } catch (e) {
    const msg = String(e?.message ?? e)
    if (/FS_NOT_FOUND|not found|ENOENT/i.test(msg)) {
      return { ok: false, code: 'not-generated', message: `${relDir}/ 目录不存在`, detail: msg.slice(0, 120) }
    }
    return { ok: false, code: 'read-failed', message: `${relDir}/ 目录读取失败`, detail: msg.slice(0, 120) }
  }
}

/** readRegistry：委托 M8（T2.1）；M8 的 readRegistry 返回归因信封（不抛）——解包直通。 */
export async function readRegistry(ctx) {
  try {
    const { readRegistry: m8Read } = await import('./m8-registry.js')
    const result = await m8Read()
    return result.ok ? { ok: true, data: result.data } : result
  } catch (e) {
    return {
      ok: false,
      code: 'registry-unavailable',
      message: '注册表不可用（M8 读取失败）',
      detail: String(e?.message ?? e).slice(0, 120),
    }
  }
}

/** readGates：docs/gates/ 门禁裁决（切片 D——T3.2 门禁回显）。
 * SPEC-02 §九 契约：`docs/gates/<step>-<verdict>-<ts>.json`——verdict 三值 +
 * reestimateItems/rollbackTo/reason/decidedAt（供机器消费）。外壳只读回显
 * （不写 verdict——「发起裁决会话」跳 DSH 原生会话）。
 */
export async function readGates(ctx, projectPath) {
  const listing = await listDir(ctx, projectPath, 'docs/gates')
  if (!listing.ok) return listing // not-generated / read-failed 直通
  const gates = []
  const missing = []
  for (const name of listing.data.files) {
    // SPEC-02 §九：文件名 <step>-<verdict>-<ts>.json——step 从文件名提取；
    // ts 宽松匹配（SPEC-02 只写 <ts>——不锁纯数字，防 ISO/连字符时间戳误判）
    const m = name.match(/^(\d+)-([a-z_]+)-(.+)\.json$/)
    if (!m) {
      missing.push({ code: 'parse-failed', field: `docs/gates/${name}`, detail: `文件名不合 SPEC-02 §九 契约（<step>-<verdict>-<ts>.json）` })
      continue
    }
    const step = Number(m[1])
    const verdictEnv = await readAsset(ctx, projectPath, `docs/gates/${name}`)
    if (!verdictEnv.ok) {
      missing.push({ code: verdictEnv.code, field: `docs/gates/${name}`, detail: verdictEnv.message })
      continue
    }
    let verdict
    try {
      verdict = JSON.parse(verdictEnv.data.text)
    } catch (e) {
      missing.push({ code: 'parse-failed', field: `docs/gates/${name}`, detail: `verdict JSON 解析失败：${String(e?.message ?? e).slice(0, 80)}` })
      continue
    }
    gates.push({
      nodeId: step, // SPEC-02：step（数字——与 hero.nodeStep 同类型）
      step,
      status: ['passed', 'passed_with_reestimate', 'rejected'].includes(verdict?.verdict) ? verdict.verdict : 'unknown',
      reestimate: Array.isArray(verdict?.reestimateItems) ? verdict.reestimateItems : [],
      candidateItems: Array.isArray(verdict?.candidateItems) ? verdict.candidateItems : [], // 9.4：观察项透传（passed 时灰字展示，不染琥珀）
      rollbackTo: verdict?.rollbackTo ?? null,
      reason: verdict?.reason ?? null,
      decidedAt: verdict?.decidedAt ?? null,
      fileTs: m[3], // 9.4：文件名 ts 兜底（decidedAt 缺失时排序用）
      evidenceRef: `docs/gates/${step}-evidence.md`,
    })
  }
  // 9.4：按 decidedAt 降序（新→旧）；decidedAt 缺失用文件名 ts 兜底
  gates.sort((a, b) => {
    const ka = String(a.decidedAt ?? a.fileTs ?? '')
    const kb = String(b.decidedAt ?? b.fileTs ?? '')
    return kb.localeCompare(ka)
  })
  const latestByNode = new Map()
  for (const g of gates) {
    if (!latestByNode.has(g.nodeId)) latestByNode.set(g.nodeId, g) // 降序后第一个=最新
  }
  const deduped = [...latestByNode.values()]
  for (const g of deduped) {
    g.isBlocking = g.status === 'rejected'
    g.needsReestimate = g.status === 'passed_with_reestimate'
  }
  return { ok: true, data: { gates: deduped }, missing }
}

/** listProjects：注册表 + 每项目 state 摘要（T1.3 列表视图模型）。 */
export async function listProjects(ctx) {
  const reg = await readRegistry(ctx)
  if (!reg.ok) return reg // registry-unavailable / read-failed 信封直通
  const { parseState } = await import('../shared/m7-parse.js')
  const projects = []
  const missing = []
  for (const record of reg.data) {
    const stateEnv = await readAsset(ctx, record.path, 'docs/state.md')
    if (!stateEnv.ok) {
      missing.push({ code: stateEnv.code, field: `${record.path}/docs/state.md`, detail: stateEnv.message })
      projects.push({
        id: record.id, name: record.name, path: record.path,
        currentStep: null, nodeTitle: null,
        projectState: 'empty', nodeState: 'empty', groupState: 'empty',
        progress: { done: 0, total: 0 },
        token: null, createdAt: record.ts, completedAt: null, lastDelivered: null,
        mainSessionId: record.mainSessionId ?? null, // v2.4：项目主会话（Client 直接跳转用）
      })
      continue
    }
    const parsed = parseState({ text: stateEnv.data.text, exists: true, context: {} }) // currentStep 不影响 fiveState（M7），传 {} 占位
    const nodes = parsed.ok ? parsed.data.nodes : []
    // parseState 失败归因暴露（单一解析源=M7——不在 RPC 层加兜底解析；
    // state.md 格式由 bootstrap agent 按 SPEC-02 §七 写，格式错→诚实降级）
    if (!parsed.ok) {
      missing.push({ code: parsed.code, field: `${record.path}/docs/state.md`, detail: parsed.detail })
    }
    // currentStep 语义 = 断点：in_progress 优先；无 in_progress 取**最后一个 completed**
    // （全部完成的项目应显示 step 14 反馈回流，不是 step 0 Bootstrap）
    const current = nodes.find((n) => n.fiveState === 'in_progress')
      ?? [...nodes].reverse().find((n) => n.fiveState === 'completed')
      ?? nodes[0]
    const groups = parsed.ok ? parsed.data.groups : []
    const group = groups.find((g) => g.stages?.includes(current?.step)) ?? groups[0]
    // projectState：step 14 completed（交付终点）或全部 15 节点适用 completed——
    // 不是 nodes.every（单节点项目 step 0 completed 会被误判 completed——
    // 团队 T2.4 评审：step14Done || fullDone）
    const step14Done = nodes.find((n) => n.step === 14)?.fiveState === 'completed'
    const fullDone = nodes.length >= 15 && nodes.every((n) =>
      n.fiveState === 'completed' || n.fiveState === 'not-applicable')
    const allDone = step14Done || fullDone
    projects.push({
      id: record.id, name: record.name, path: record.path,
      currentStep: current?.step ?? null,
      nodeTitle: current?.title ?? null,
      projectState: allDone ? 'completed' : (current?.fiveState ?? 'empty'),
      nodeState: current?.fiveState ?? 'empty',
      groupState: group?.state ?? 'empty',
      progress: group?.progress ?? { done: 0, total: 0 },
      token: null, // TODO(T3.1)：audit events.jsonl 统计
      createdAt: record.ts,
      completedAt: null, // TODO(T3.1)：完成时间
      lastDelivered: null, // TODO：最近交付摘要
      mainSessionId: record.mainSessionId ?? null, // v2.4：项目主会话
    })
  }
  return { ok: true, data: { projects }, missing }
}
