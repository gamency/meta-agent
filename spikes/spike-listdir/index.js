/** S5：resolve(directoryPath) + listDir 行为验证（架构组要求 5 分钟验证）。 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const RESULT_DIR = '/mnt/ai-storage/Meta_agent_dev/spike-results'
function record(step, data) {
  appendFileSync(join(RESULT_DIR, 's5-listdir.ndjson'),
    JSON.stringify({ step, ts: new Date().toISOString(), ...data }) + '\n')
}
function errText(e) {
  return `${e?.code ?? ''}: ${String(e?.message ?? e)}`.slice(0, 200)
}

export const inject = ['fs']

export async function apply(ctx) {
  mkdirSync(RESULT_DIR, { recursive: true })
  writeFileSync(join(RESULT_DIR, 's5-listdir.ndjson'), '')
  ctx.effect(() => {
    ;(async () => {
      // 1. resolve 一个目录（docs 目录——workspace 内真实目录）
      try {
        const target = await ctx.fs.resolve('/mnt/ai-storage/Meta-Agent/docs')
        record('resolve_dir', { ok: true, targetKey: target?.targetKey ?? null })
        // 2. listDir 该目录
        try {
          const entries = await ctx.fs.listDir(target)
          record('list_dir', {
            ok: true,
            count: entries.length,
            sample: entries.slice(0, 5).map((e) => e.name ?? e),
          })
        } catch (e) {
          record('list_dir', { ok: false, error: errText(e) })
        }
      } catch (e) {
        record('resolve_dir', { ok: false, error: errText(e) })
      }
      record('done', {})
    })().catch((e) => record('fatal', { error: errText(e) }))
    return () => {}
  }, [])
}
