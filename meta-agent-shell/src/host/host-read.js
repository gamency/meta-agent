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

/** FsError code → 读接口归因（§3.1 总表）。 */
function readFailureEnvelope(e, relPath) {
  const code = /FS_NOT_FOUND|not found|ENOENT/i.test(String(e?.code ?? e?.message ?? ''))
    ? 'not-generated'
    : 'parse-failed'
  return {
    ok: false,
    code,
    message: code === 'not-generated' ? `${relPath} 不存在` : `${relPath} 读取失败`,
    detail: String(e?.message ?? e).slice(0, 120),
  }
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
  if (!envelope.ok) return envelope // not-generated / parse-failed 信封直通
  const parsed = parseConfig({ text: envelope.data.text, exists: true, context: {} })
  return { ok: true, data: parsed.data, missing: parsed.missing }
}

/** readRegistry：委托 M8（T2.1）；现返回 F1 信封（M8 落地后替换）。 */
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
