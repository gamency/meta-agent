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
 * M8 运行时报错（schema 校验等）→ 透传其归因码，不一律 registry-unavailable。 */
export async function readRegistry(ctx) {
  try {
    const { readRegistry: m8Read } = await import('./m8-registry.js')
    return { ok: true, data: await m8Read() }
  } catch (e) {
    return {
      ok: false,
      code: 'registry-unavailable',
      message: '注册表不可用（M8 待 T2.1 实现）',
      detail: String(e?.message ?? e).slice(0, 120),
    }
  }
}

/** listProjects：注册表 + 每项目 state 摘要（依赖 M8，T2.1 落地）。 */
export async function listProjects(ctx) {
  const reg = await readRegistry(ctx)
  if (!reg.ok) return reg
  // TODO(T2.1)：每项目 state 摘要（readAsset + parseState 聚合）。
  return { ok: true, data: { projects: [], summaries: [] } }
}
