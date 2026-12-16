/**
 * Host 读接口（技术设计文档 §3.1，M5 → Host）——T1.2 实现。
 *
 * 统一信封（§3.1）：成功 `{ok:true, data}`；失败 `{ok:false, code, message, detail?}`
 * ——不抛，code 用 §3.1 总表（视图层按 code 渲染）。
 *
 * - `readAsset(ctx, projectPath, relPath)`：`fs.resolve` → `readText`；
 *   文件缺失（FS_NOT_FOUND）→ `not-generated`；读错误 → `parse-failed`；
 * - `readConfig(ctx, projectPath)`：读 `docs/bootstrap-config.json` +
 *   M7 parseConfig（Host 可 import src/shared 纯函数）——输出配置对象，
 *   成功信封可携带 `missing`（字段级归因）；
 * - `readRegistry(ctx)`：委托 M8（T2.1 实现注册表域）——现返回
 *   `registry-unavailable`（F1 信封，M8 落地后替换）；
 * - `listProjects(ctx)`：注册表 + 每项目 state 摘要——依赖 M8（T2.1），
 *   现为骨架信封。
 */
import { parseConfig } from '../shared/m7-parse.js'

/** FsError code → 读接口归因（§3.1 总表）。
 * 文件不存在 → not-generated；内容解析失败（JSON/表格坏）→ parse-failed；
 * IO 失败（权限/其他）→ read-failed（§3.1 读失败码，不借解析码）。 */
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

/** readConfig：bootstrap-config.json → 配置对象信封（含字段级 missing）。
 * parseConfig 的文件级失败（JSON 坏/顶层非对象）必须透传——不能吞成
 * ok:true+data:undefined（诚实口径：解析失败 ≠ 无数据）。 */
export async function readConfig(ctx, projectPath) {
  const envelope = await readAsset(ctx, projectPath, 'docs/bootstrap-config.json')
  if (!envelope.ok) return envelope // not-generated / read-failed 信封直通
  const parsed = parseConfig({ text: envelope.data.text, exists: true, context: {} })
  if (!parsed.ok) {
    return { ok: false, code: parsed.code, message: parsed.detail, detail: parsed.detail }
  }
  return { ok: true, data: parsed.data, missing: parsed.missing }
}

/** listDir：项目相对目录 → 文件名列表（ctx.fs.listDir 存在性已验证：
 * dsh-fs 契约抽象方法 + README「list direct children」）。
 * 目录不存在 → not-generated 信封；IO 失败 → read-failed。 */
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

/** readRegistry：委托 M8（T2.1）；现返回 F1 信封（M8 落地后替换）。
 * TODO(T2.1)：catch 收窄——M8 未实现（module not found/桩 throw）→ registry-unavailable；
 * M8 运行时报错（schema 校验等）→ 透传其归因码，不一律 registry-unavailable。
 * M8 的 readRegistry 返回归因信封（不抛）——此处解包直通。 */
export async function readRegistry(ctx) {
  try {
    const { readRegistry: m8Read } = await import('./m8-registry.js')
    const result = await m8Read()
    // M8 返回归因信封（{ok:false, code}）——直通，不双层包装
    return result.ok ? { ok: true, data: result.data } : result
  } catch (e) {
    return {
      ok: false,
      code: 'registry-unavailable',
      message: '注册表不可用（M8 待 T2.1 实现）',
      detail: String(e?.message ?? e).slice(0, 120),
    }
  }
}

/** listProjects：注册表 + 每项目 state 摘要（T2.4 填实——T1.3 列表视图模型）。
 * readRegistry（S6 真机验证：keys() 可用 + zod 兼容）→ 每项目 readAsset
 * state.md → parseState → 摘要（currentStep/nodeTitle/state/progress）。
 * 部分失败：可用项目 + 失败项目归因（§3.1）。 */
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
        currentStep: null, nodeTitle: null, state: 'empty',
        groupState: 'empty', progress: { done: 0, total: 0 },
        token: null, createdAt: record.ts, completedAt: null, lastDelivered: null,
      })
      continue
    }
    const parsed = parseState({ text: stateEnv.data.text, exists: true, context: {} }) // currentStep 不影响 fiveState（M7 删了强制降级），传 {} 占位
    const nodes = parsed.ok ? parsed.data.nodes : []
    // currentStep 语义 = 断点：in_progress 优先；无 in_progress 取**最后一个 completed**
    // （不是第一个——全部完成的项目应显示 step 14 反馈回流，不是 step 0 Bootstrap；
    // 架构组 T2.4 评审修复）
    const current = nodes.find((n) => n.fiveState === 'in_progress')
      ?? [...nodes].reverse().find((n) => n.fiveState === 'completed')
      ?? nodes[0]
    const groups = parsed.ok ? parsed.data.groups : []
    const group = groups.find((g) => g.stages?.includes(current?.step)) ?? groups[0]
    // projectState：全部适用节点 completed（排除 not-applicable）才 completed——
    // 不是 nodes.length（fixture 魔法数字 10 会误判：跑到 step 10 完成但 11–14
    // 未开始的项目被误判 completed；架构组 T2.4 评审修复）
    const allDone = nodes.length > 0 && nodes.every((n) =>
      n.fiveState === 'completed' || n.fiveState === 'not-applicable')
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
    })
  }
  return { ok: true, data: { projects }, missing }
}
