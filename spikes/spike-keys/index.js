/**
 * S6 spike：table 句柄枚举方法验证 + zod schema 真机兼容验证。
 * 验证：domain.open(zod schema) 是否接受；table 的 keys/entries/values/list/all
 * 哪个能枚举全表（S2 只验证了 put/get）。
 * 结果写入 spike-results/s6-table-keys.ndjson。
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'

const RESULT_DIR = '/mnt/ai-storage/Meta_agent_dev/spike-results'
function record(step, data) {
  appendFileSync(join(RESULT_DIR, 's6-table-keys.ndjson'),
    JSON.stringify({ step, ts: new Date().toISOString(), ...data }) + '\n')
}
function errText(e) {
  return `${e?.code ?? ''}: ${String(e?.message ?? e)}`.slice(0, 200)
}

const spec = defineDomain({
  name: 's6_probe',
  version: 1,
  tables: {
    registry: domainTable(z.object({ id: z.string(), ts: z.string() })),
  },
})

export const inject = ['storageDomain']

export async function apply(ctx) {
  mkdirSync(RESULT_DIR, { recursive: true })
  writeFileSync(join(RESULT_DIR, 's6-table-keys.ndjson'), '')
  ctx.effect(() => {
    ;(async () => {
      // 1. open（zod schema 真机兼容——open 报错即失败）
      let h
      try {
        h = await ctx.storageDomain.open(spec)
        record('open_zod_schema', { ok: true })
      } catch (e) {
        record('open_zod_schema', { ok: false, error: errText(e) })
        record('done', {})
        return
      }
      // 2. put 两条
      try {
        await h.table('registry').put('p1', { id: 'p1', ts: '2026-12-01T00:00:00Z' })
        await h.table('registry').put('p2', { id: 'p2', ts: '2026-12-02T00:00:00Z' })
        record('put', { ok: true })
      } catch (e) {
        record('put', { ok: false, error: errText(e) })
      }
      // 3. 探测 table 句柄方法表（keys/entries/values/list/all）
      const table = h.table('registry')
      const methods = Object.getOwnPropertyNames(Object.getPrototypeOf(table))
        .concat(Object.keys(table))
        .filter((m) => !m.startsWith('_'))
      record('table_methods', { methods })
      const probes = {}
      for (const m of ['keys', 'entries', 'values', 'list', 'all', 'toArray']) {
        try {
          const r = table[m]()
          if (r && typeof r[Symbol.iterator] === 'function') {
            probes[m] = [...r].map((x) =>
              Array.isArray(x) ? x.map((y) => (typeof y === 'object' ? y?.id ?? y : y)) : x)
          } else {
            probes[m] = String(r)
          }
        } catch (e) {
          probes[m] = `ERR: ${String(e?.message ?? e).slice(0, 60)}`
        }
      }
      record('enumeration_probes', { probes })
      // 4. readback（keys + get）
      try {
        const got = table.get('p1')
        record('readback', { ok: got?.id === 'p1', id: got?.id })
      } catch (e) {
        record('readback', { ok: false, error: errText(e) })
      }
      await h.close()
      record('done', {})
    })().catch((e) => record('fatal', { error: errText(e) }))
    return () => {}
  }, [])
}
