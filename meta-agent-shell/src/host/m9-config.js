/**
 * M9 配置服务（Host 侧）——T2.2 实现。
 *
 * 契约（技术设计文档 §3.2，T2.2）：
 * - **writeConfig 是「修正」写**——初始写入 = 会话内 agent（bootstrap 写
 *   scaffold/state/config），M9 只写 bootstrap 后用户改配置的覆盖式更新
 *   （防双写冲突，澄清定案见 §5.1）；T2.4 别把 M9 当初始写入用；
 * - 不走 domain（bootstrap-config 在 workspace docs/ 下，走 ctx.fs）——
 *   不需要 getDomainHandle，与 M8 完全不同路径；
 * - FsTarget opaque（S1 实证）：fs.resolve(path) → writeText(target, content)；
 * - **写前校验必填**（§3.4 key 契约：必填 schema/delivery/complexity/
 *   memory/skills/constitution/pipeline；条件 intake/docPath/methodologyVersion
 *   Fresh 可缺）——缺失 → schema-rejected 不写；
 * - 归因码（§3.1 写侧）：schema-rejected / sandbox-denied（FS_SANDBOX_DENIED，
 *   F9）/ write-failed（其他 IO 失败）——**不抛到 apply**（运行时 fail-loud
 *   走接口归因）；
 * - 与 readConfig 对称（host-read.js）：签名 writeConfig(ctx, projectPath, config)
 *   → {ok:true, data:{path}} / {ok:false, code, message, detail?}。
 */
import { parseConfig } from '../shared/m7-parse.js'

const CONFIG_REL_PATH = 'docs/bootstrap-config.json'

/** 必填 key（§3.4 key 契约）。 */
const REQUIRED_KEYS = ['schema', 'delivery', 'complexity', 'memory', 'skills', 'constitution', 'pipeline']

/** 失败归因信封（§3.1 统一信封，读写共用）。 */
function failure(code, message, detail) {
  return { ok: false, code, message, detail: detail ?? message }
}

/**
 * writeConfig：覆盖式修正写 bootstrap-config.json。
 * @returns 成功 {ok:true, data:{path}}；失败归因信封（不抛）。
 */
export async function writeConfig(ctx, projectPath, config) {
  if (!ctx?.fs?.resolve || typeof ctx.fs.writeText !== 'function') {
    // 写接口用写侧码（§3.1 写侧）——ctx.fs 不可用 → write-failed（不是读侧码 read-failed）
    return failure('write-failed', 'ctx.fs 不可用（resolve/writeText 缺失）')
  }
  // 1. 写前校验（必填缺失 → schema-rejected，不写）——检查与 parseConfig 的
  //    field-missing 一致（undefined || null || ''，roundtrip 对称性）
  const missing = REQUIRED_KEYS.filter((k) =>
    config?.[k] === undefined || config?.[k] === null || config?.[k] === '')
  if (missing.length > 0) {
    return failure('schema-rejected', `配置写前校验拒绝：缺必填字段 ${missing.join('/')}`)
  }
  // 2. fs.resolve → writeText（FsTarget opaque，不传裸路径）
  let target
  try {
    target = await ctx.fs.resolve(`${projectPath}/${CONFIG_REL_PATH}`)
  } catch (e) {
    return failure('write-failed', `路径解析失败：${String(e?.message ?? e).slice(0, 120)}`)
  }
  let json
  try {
    json = JSON.stringify(config, null, 2)
  } catch (e) {
    return failure('schema-rejected', `配置序列化失败：${String(e?.message ?? e).slice(0, 120)}`)
  }
  try {
    await ctx.fs.writeText(target, json)
    return { ok: true, data: { path: CONFIG_REL_PATH } }
  } catch (e) {
    // sandbox-denied 优先查 e.code（S1 实证 code = FS_SANDBOX_DENIED）——
    // 只查 message 会漏「只设 code 不设 message」的实现；去掉宽泛 /sandbox/i
    // 兜底（会误匹配任何含 sandbox 字样的消息）
    const code = e?.code
    const msg = String(e?.message ?? e)
    if (code === 'FS_SANDBOX_DENIED' || /FS_SANDBOX_DENIED|sandbox denied/i.test(msg)) {
      return failure('sandbox-denied', 'workspace 外写被沙箱拒（bootstrap-config 在 docs/ 内，不应发生——精确上报）', msg.slice(0, 120))
    }
    return failure('write-failed', `配置写入失败：${msg.slice(0, 120)}`)
  }
}

/** readConfig 的对称性入口（透传 host-read 的 readConfig——单测 roundtrip 用）。 */
export { readConfig } from '../host/host-read.js'
