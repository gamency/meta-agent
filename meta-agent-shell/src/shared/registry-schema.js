/**
 * registry schema + meta_agent domain spec（独立模块——打破
 * index.js ↔ m8-registry.js 循环依赖：index.js 顶层 defineDomain 需要
 * schema，m8-registry.js 需要 getDomainHandle；拆 schema 到本模块，
 * 两边都从这里 import，无循环）。
 */
import { z } from 'zod'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'

/** registry record schema（技术设计文档 §3.5 + v2.4 mainSessionId——项目
 * 主会话：新建项目链路创建的会话即主会话；「打开会话」= 跳它，不新建）。
 */
export const registryRecordSchema = z.object({
  id: z.string(),
  ts: z.string(), // ISO
  path: z.string(),
  name: z.string(),
  state_ref: z.string(),
  mainSessionId: z.string().optional(), // v2.4：项目主会话（orchestrator）
})

/** meta_agent domain spec（M8 注册表服务的存储底座）。 */
export const metaAgentSpec = defineDomain({
  name: 'meta_agent',
  version: 1,
  tables: {
    registry: domainTable(registryRecordSchema),
  },
})
