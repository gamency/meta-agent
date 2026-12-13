/**
 * S1 spike — host 侧 ctx.fs 可用性与写路径。
 * 验证：writeText/editText 存在性、workspace 内写+读回、workspace 外写被拒、
 *       workspaceFiles.writeText 是否存在（Remote 只读确认）。
 * 结果写入 spike-results/s1-fs.json（与 ctx.fs 无关的 node:fs 直写）。
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const RESULT_DIR = '/mnt/ai-storage/Meta_agent_dev/spike-results'
const OUTSIDE = '/etc/spike-s1-outside.txt' // workspace 与 temp roots 之外的确定路径

function record(step, data) {
  const line = JSON.stringify({ step, ts: new Date().toISOString(), ...data })
  appendFileSync(join(RESULT_DIR, 's1-fs.ndjson'), line + '\n')
}

function errText(e) {
  if (!e) return 'unknown'
  return `${e?.code ?? ''}: ${String(e?.message ?? e)}`.slice(0, 300)
}

export const inject = ['fs', 'workspaceFiles']

export function apply(ctx) {
  mkdirSync(RESULT_DIR, { recursive: true })
  writeFileSync(join(RESULT_DIR, 's1-fs.ndjson'), '')
  ctx.effect(() => {
    const fs = ctx.fs
    const wf = ctx.workspaceFiles
    record('existence', {
      fs_writeText: typeof fs?.writeText,
      fs_editText: typeof fs?.editText,
      fs_resolve: typeof fs?.resolve,
      fs_readText: typeof fs?.readText,
      fs_sandboxMode: fs?.sandboxMode ?? null,
      workspaceFiles_writeText: typeof wf?.writeText,
      workspaceFiles_read: typeof wf?.read,
      workspaceFiles_stat: typeof wf?.stat,
    })
    ;(async () => {
      // 1. workspace 内写 + 读回
      try {
        const target = await fs.resolve('spike-s1-out.txt')
        const outcome = await fs.writeText(target, 'hello')
        const back = await fs.readText(target)
        record('workspace_write', { ok: true, version: outcome?.version ?? null, readback: back })
      } catch (e) {
        record('workspace_write', { ok: false, error: errText(e) })
      }
      // 2. workspace 外写（绝对路径 /etc）
      try {
        const target = await fs.resolve(OUTSIDE)
        const outcome = await fs.writeText(target, 'hello')
        record('outside_write', { ok: true, version: outcome?.version ?? null })
      } catch (e) {
        record('outside_write', { ok: false, error: errText(e) })
      }
      // 3. editText 字面替换
      try {
        const target = await fs.resolve('spike-s1-out.txt')
        const outcome = await fs.editText(target, { oldString: 'hello', newString: 'world', replaceAll: false })
        const back = await fs.readText(target)
        record('editText', { ok: true, version: outcome?.version ?? null, readback: back })
      } catch (e) {
        record('editText', { ok: false, error: errText(e) })
      }
      // 4. workspaceFiles 的写方法探测（预期全不存在）
      record('workspaceFiles_surface', {
        writeText: typeof wf?.writeText,
        editText: typeof wf?.editText,
        writeBytes: typeof wf?.writeBytes,
        deleteFile: typeof wf?.deleteFile,
        methods: Object.getOwnPropertyNames(Object.getPrototypeOf(wf ?? {})).filter((m) => !m.startsWith('constructor')),
      })
      record('done', {})
    })().catch((e) => record('fatal', { error: errText(e) }))
    return () => {}
  }, [])
}
