/**
 * M8 注册表服务（Host 侧）——落地文件。
 * 批次：T2.1。依赖：ctx.storageDomain（S2 结论）。
 *
 * 职责（技术设计文档 §2）：读写 meta_agent domain 的 registry 表（append-only）。
 * 接口（§3.2）：appendRegistry(record) / readRegistry()。
 *
 * TODO(T2.1)：zod record schema（§3.5）；appendRegistry/readRegistry 实现；
 * 重复 key 拒绝；close 后 get 抛 DomainError('closed')。
 * 句柄取用：M1（index.js）apply 内 open，经 getDomainHandle() 取（fail-loud 在 M1）。
 *
 * 为什么 appendRegistry 必须前置 schema.parse（S2 实证推论）：
 *   domain 写入阶段不拦截坏记录（put 成功落盘）→ 坏记录静默进 registry
 *   → 下次外壳启动 domain.open 时 invalid-record fail loud
 *   → 整个 meta_agent domain 打不开 → 项目列表读不到 → F1 触发。
 *   所以写时拦截必须由 M8 自己做，依赖 domain 写时拒绝 = 把 F1 延迟到下次启动。
 */
export const registryRecordSchema = {
  // 批次 0：duck-typed schema（parse 语义等价，S2 已实证 open 阶段校验可用）。
  // TODO(T2.1)：换 zod（package.json 已声明 peerDep），schema 定稿 §3.5。
  parse(v) {
    if (v === null || typeof v !== 'object') {
      throw new Error('registry record must be an object')
    }
    for (const k of ['id', 'ts', 'path', 'name', 'state_ref']) {
      if (typeof v[k] !== 'string') throw new Error(`registry record.${k} must be string`)
    }
    return v
  },
}

/** TODO(T2.1)：appendRegistry(record)——table('registry').put(key, record)，append-only。 */
export async function appendRegistry() {
  throw new Error('M8 appendRegistry: 桩未实现（T2.1）')
}

/** TODO(T2.1)：readRegistry()——registry 表全量；失败返回空列表 + 归因（F1）。 */
export async function readRegistry() {
  throw new Error('M8 readRegistry: 桩未实现（T2.1）')
}
