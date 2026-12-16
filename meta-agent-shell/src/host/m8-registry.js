/**
 * M8 注册表服务（Host 侧）——T2.1 实现。
 *
 * 契约（技术设计文档 §3.2/§3.5，T2.1）：
 * - registry 表 zod record schema（§3.5）：{id, ts, path, name, state_ref}；
 * - **appendRegistry 必须 schema.parse(record) 前置再 put**——S2 实证
 *   domain 写时不拦坏记录（put 成功落盘、下次 open invalid-record 炸 → 整个
 *   domain 打不开 → F1），写时拦截由 M8 自己做；
 * - **写失败返回归因信封**（{ok:false, code, message}），不抛到 apply——
 *   运行时 fail-loud 走接口归因（激活时 fail-loud 走 apply rejection 的收窄应用）；
 * - 重复 key 拒绝（duplicate-key 归因码，§3.1 写归因枚举）；
 * - readRegistry：全量记录，句柄经 getDomainHandle()（未 open 同步抛错）；
 * - close 语义：h.close() 后 get 抛 DomainError('closed')；卸载时 facility 自动 closeAll。
 *
 * 归因码（§3.1 写侧）：schema-rejected / duplicate-key / write-failed /
 * domain-closed / sandbox-denied。
 */
import { registryRecordSchema } from '../shared/registry-schema.js'
import { getDomainHandle } from '../../index.js'

/** 写归因信封（§3.1 写侧码）。 */
function failure(code, message, detail) {
  return { ok: false, code, message, detail: detail ?? message }
}

/**
 * appendRegistry：登记一个项目（append-only；重复 key 拒绝）。
 * @param record {id, ts, path, name, state_ref}
 * @param handleOverride 测试注入（生产省略——走 getDomainHandle()）
 * @returns 成功 {ok:true, data:{key}}；失败归因信封（不抛）
 */
export async function appendRegistry(record, handleOverride) {
  // 1. 写前校验（必做——domain 写时不拦坏记录）
  let parsed
  try {
    parsed = registryRecordSchema.parse(record)
  } catch (e) {
    return failure('schema-rejected', `登记被拒：${String(e?.message ?? e).slice(0, 120)}`)
  }
  // 2. 句柄（未 open → domain-closed 归因，不抛裸错）
  let handle
  try {
    handle = handleOverride ?? await getDomainHandle()
  } catch {
    return failure('domain-closed', 'meta_agent domain 未打开（apply 未运行或已卸载）')
  }
  // 3. 重复 key 拒绝（append-only 语义）
  let existing
  try {
    existing = handle.table('registry').get(parsed.id)
  } catch (e) {
    return failure('domain-closed', `句柄不可用：${String(e?.message ?? e).slice(0, 80)}`)
  }
  if (existing !== undefined) {
    return failure('duplicate-key', `项目已登记：${parsed.id}`)
  }
  // 4. put（写时拦截已前置——这里 put 不再做 schema 校验）
  try {
    await handle.table('registry').put(parsed.id, parsed)
    return { ok: true, data: { key: parsed.id } }
  } catch (e) {
    return failure('write-failed', `登记写入失败：${String(e?.message ?? e).slice(0, 120)}`)
  }
}

/**
 * readRegistry：registry 表全量记录。
 * @param handleOverride 测试注入（生产省略）
 * @returns {ok:true, data: records[]}；失败用**读侧码**（§3.1 读侧总表）：
 * 句柄不可用 → registry-unavailable（F1）；表读取失败 → read-failed。
 * 写侧 domain-closed 留给 appendRegistry（写接口）。
 */
export async function readRegistry(handleOverride) {
  let handle
  try {
    handle = handleOverride ?? await getDomainHandle()
  } catch {
    return failure('registry-unavailable', 'meta_agent domain 未打开（apply 未运行或已卸载）')
  }
  try {
    const table = handle.table('registry')
    const records = []
    for (const key of table.keys()) records.push(table.get(key))
    return { ok: true, data: records }
  } catch (e) {
    return failure('read-failed', `注册表读取失败：${String(e?.message ?? e).slice(0, 120)}`)
  }
}
