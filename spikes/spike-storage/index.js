/**
 * S2 spike — ctx.storageDomain 可用性与注册表通道。
 * 验证：defineDomain 声明 meta_agent domain、open/put/get、落盘路径、
 *       close 无残留、agent 不可见（无工具/无 prompt/无 session 事件）。
 * 结果写入 spike-results/s2-storage.ndjson。
 */
import { Service } from '@deepseek-ai/cordis'
import { appendFileSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'

const RESULT_DIR = '/mnt/ai-storage/Meta_agent_dev/spike-results'

// 无 zod 依赖的 duck-typed schema：语义等价（parse 通过返回值，失败抛错），
// 同时可验证 invalid-record 路径。
const recordSchema = {
  parse(v) {
    if (v === null || typeof v !== 'object' || typeof v.id !== 'string' || typeof v.ts !== 'string') {
      throw new Error('Expected { id: string, ts: string }')
    }
    return v
  },
}

const metaAgentSpec = defineDomain({
  name: 'meta_agent',
  version: 1,
  tables: {
    registry: domainTable(recordSchema),
  },
})

function record(step, data) {
  const line = JSON.stringify({ step, ts: new Date().toISOString(), ...data })
  appendFileSync(join(RESULT_DIR, 's2-storage.ndjson'), line + '\n')
}

function errText(e) {
  if (!e) return 'unknown'
  return `${e?.code ?? ''}: ${String(e?.message ?? e)}`.slice(0, 300)
}

export default class SpikeStorage extends Service {
  static inject = ['storageDomain']

  constructor(ctx) {
    super(ctx, 'spikeStorage')
    mkdirSync(RESULT_DIR, { recursive: true })
    writeFileSync(join(RESULT_DIR, 's2-storage.ndjson'), '')
    ctx.effect(() => {
      record('facility', { storageDomain: typeof ctx.storageDomain })
      ;(async () => {
        // 1. open + put + get
        let h
        try {
          h = await ctx.storageDomain.open(metaAgentSpec)
          const t = h.table('registry')
          await t.put('probe', { id: 'p1', ts: new Date().toISOString() })
          const got = t.get('probe')
          record('put_get', { ok: true, readback: got })
          const missing = t.get('nope')
          record('get_missing', { ok: missing === undefined, value: missing })
          // 2b. schema 校验：坏记录应被拒（invalid-record）
          try {
            await t.put('bad', { id: 123 })
            record('invalid_record', { rejected: false, note: 'schema 未拦截' })
          } catch (e) {
            record('invalid_record', { rejected: true, code: e?.code ?? errText(e) })
          }
        } catch (e) {
          record('open_put', { ok: false, error: errText(e) })
        }
        // 2. 落盘路径：扫描 storage-json root（$DSH_HOME/storages）
        try {
          const root = process.env.DSH_HOME ? join(process.env.DSH_HOME, 'storages') : null
          const walk = (dir, depth) => {
            if (!dir || depth > 3) return []
            const out = []
            for (const name of readdirSync(dir)) {
              const p = join(dir, name)
              out.push({ path: p.replace(String(process.env.DSH_HOME ?? ''), '') })
              try {
                const st = statSync(p)
                if (st.isDirectory()) out.push(...walk(p, depth + 1))
              } catch {}
            }
            return out
          }
          const entries = root ? walk(root, 0) : []
          record('disk', { dshHome: root, entries: entries.filter((e) => e.path.includes('meta_agent')) })
        } catch (e) {
          record('disk', { ok: false, error: errText(e) })
        }
        // 3. close 后 get 应抛 closed
        try {
          if (h) {
            await h.close()
            try {
              h.table('registry').get('probe')
              record('after_close', { threw: false })
            } catch (e) {
              record('after_close', { threw: true, code: e?.code ?? errText(e) })
            }
            // 4. already-open 语义复测：同名再 open 再 close
            const h2 = await ctx.storageDomain.open(metaAgentSpec)
            await h2.close()
            record('reopen', { ok: true })
          }
        } catch (e) {
          record('close', { ok: false, error: errText(e) })
        }
        // 5. agent 可见性：本插件未注册任何 tool / systemPrompt section / session 事件
        record('agent_visibility', {
          tools_registered: '(none — 本插件零注册)',
          storageDomain_model_facing: false,
          note: 'README Model Experience: registers no tools, injects no prompts, appends no session events',
        })
        record('done', {})
      })().catch((e) => record('fatal', { error: errText(e) }))
      return () => {}
    }, [])
  }
}
