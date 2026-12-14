/**
 * M1 插件入口（Host 侧）。
 *
 * 职责（技术设计文档 §2）：注册资源、cleanup、初始化 meta_agent domain。
 * 依赖：ctx.storageDomain（dsh-base 已挂 storage/json/domain 三件套，backend=json）。
 *
 * Spike 实证（S2）：service class 形式 + static inject 声明是已验证可用的
 * Host 插件形态；domain open 在 effect 内异步完成，disposer 关闭句柄。
 */
import { Service } from '@deepseek-ai/cordis'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import { registryRecordSchema } from './src/host/m8-registry.js'

/** meta_agent domain spec（M8 注册表服务的存储底座，§3.5）。 */
export const metaAgentSpec = defineDomain({
  name: 'meta_agent',
  version: 1,
  tables: {
    registry: domainTable(registryRecordSchema),
  },
})

export default class MetaAgentShell extends Service {
  static inject = ['storageDomain']

  constructor(ctx) {
    super(ctx, 'metaAgentShell')
    this.ctx = ctx
    this.domainPromise = null
    ctx.effect(() => {
      // 初始化 meta_agent domain；失败即激活失败（fail loud）。
      this.domainPromise = ctx.storageDomain.open(metaAgentSpec)
      return async () => {
        const handle = await this.domainPromise
        if (handle) await handle.close().catch(() => {})
      }
    }, 'meta-agent-shell: meta_agent domain lifecycle')
  }

  /** M8 用的 domain 句柄（懒 open，与 per-op open 语义一致）。 */
  async domain() {
    if (!this.domainPromise) {
      this.domainPromise = this.ctx.storageDomain.open(metaAgentSpec)
    }
    return this.domainPromise
  }
}
