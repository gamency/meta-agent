/**
 * M1 插件入口（Host 侧，apply 形式）。
 *
 * 职责（技术设计文档 §2）：注册资源、cleanup、初始化 meta_agent domain。
 * 依赖：ctx.storageDomain（dsh-base 已挂 storage/json/domain 三件套，backend=json）。
 * 注意：panellist 席位声明是 Client 侧 M2（client.js）的事，不在本文件。
 *
 * Fail-loud 边界（cordis 源码 + 行为实证，2026-12-14）：
 * - **激活时** fail-loud 走 apply/主体 rejection：open 失败（含 invalid-record）
 *   → apply rejection → fiber FAILED → install_bundle 报 application: failed
 *   （坏记录植入实验实证：诊断精确点名 table+key）。
 * - **运行时** fail-loud 走接口归因（六类），不炸插件：appendRegistry 写失败等
 *   由 M8 返回归因，不走 fiber FAILED——运行时错误冒泡到 apply 会搞挂整个插件。
 * - close 挂 ctx.effect disposer（卸载时释放 domain；重装实验实证：remove →
 *   reinstall 第二次 open 成功，无 already-open 撞车）。
 * - 句柄经 getDomainHandle() 取用（模块级）；重装实验实证模块级状态刷新
 *   （apply 计数 1→2，第二次 open 拿到新句柄，无已 close 残留）。
 */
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

/** 当前 domain 句柄 promise（apply 运行后非空；M8 经 getDomainHandle() 取用）。 */
let handlePromise = null

export const inject = ['storageDomain']

export async function apply(ctx) {
  // open 失败（含 invalid-record fail loud）→ apply rejection → 激活失败。
  handlePromise = ctx.storageDomain.open(metaAgentSpec)
  const handle = await handlePromise
  ctx.effect(() => async () => {
    await handle.close().catch(() => {})
  }, 'meta-agent-shell: meta_agent domain lifecycle')
}

/** M8/M9/M10 取 domain 句柄；未 open（apply 未运行/已卸载）时同步抛错。 */
export function getDomainHandle() {
  if (!handlePromise) {
    throw new Error('meta_agent domain not opened (apply 未运行或已卸载)')
  }
  return handlePromise
}
