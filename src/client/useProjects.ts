import { useEffect, useState } from 'react'

export interface ProjectMeta {
  name: string
  currentStep: string
  stepStatus: string
}

/** RemoteResult 信封解包：{ ok: true, value } | { ok: false, error }；按 lines/eof 分页拼接 */
async function readTextFile(
  remote: any,
  sessionId: string,
  path: string,
  signal?: AbortSignal,
): Promise<string | null> {
  let offset = 1
  for (;;) {
    const res = await remote.workspaceFiles.read(sessionId, path, { offset }, signal)
    if (!res || res.ok !== true) return null
    const value = res.value as { text: string; eof: boolean; lines: number }
    if (value.eof) return value.text
    if (value.lines <= 0) return null
    offset += value.lines
  }
}

/**
 * 扫描会话 workspace 根（list 用相对根 ''）下的子目录，
 * 对每个子目录尝试读 docs/state.md，读到的算项目。
 */
export function useProjects(remote: any, sessionId: string) {
  const [projects, setProjects] = useState<ProjectMeta[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const ac = new AbortController()
    ;(async () => {
      try {
        const listingRes = await remote.workspaceFiles.list(sessionId, '.', ac.signal)
        if (!listingRes || listingRes.ok !== true) {
          throw new Error(`workspace 根目录列举失败 (sessionId=${sessionId}, resp=${JSON.stringify(listingRes)?.slice(0, 200)})`)
        }
        const listing = listingRes.value as {
          entries: Array<{ name: string; type: string }>
        }
        const dirs = listing.entries.filter((e) => e.type === 'directory')

        const metas: ProjectMeta[] = []
        for (const dir of dirs) {
          if (ac.signal.aborted) return
          const stateText = await readTextFile(
            remote,
            sessionId,
            `${dir.name}/docs/state.md`,
            ac.signal,
          )
          if (stateText) {
            metas.push({ name: dir.name, ...parseStateMd(stateText) })
          }
        }
        setProjects(metas)
      } catch (e) {
      if (!ac.signal.aborted) {
        setError(e instanceof Error ? e.message : String(e))
        if (typeof console !== 'undefined') console.error('[meta-agent-min] useProjects failed:', e)
      }
      } finally {
        if (!ac.signal.aborted) setLoading(false)
      }
    })()

    return () => ac.abort()
  }, [remote, sessionId])

  return { projects, loading, error }
}

/** 从 state.md 的 markdown 表格提取「进行中」阶段与状态 */
function parseStateMd(text: string): Omit<ProjectMeta, 'name'> {
  const lines = text.split('\n')
  const start = lines.findIndex((l) => l.trim().startsWith('|'))
  if (start === -1) return { currentStep: '—', stepStatus: '—' }
  const splitRow = (line: string) =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|\s*$/, '')
      .split('|')
      .map((c) => c.trim())
  const header = splitRow(lines[start])
  const stageIdx = header.findIndex((h) => /阶段|stage/i.test(h))
  const statusIdx = header.findIndex((h) => /状态|status/i.test(h))
  const rows: string[][] = []
  for (let i = start + 2; i < lines.length; i++) {
    if (!lines[i].trim().startsWith('|')) break
    rows.push(splitRow(lines[i]))
  }
  const inProgress = rows.find((r) => /进行|In progress/i.test(r[statusIdx] ?? ''))
  const current = inProgress ?? rows[0]
  return {
    currentStep: current?.[stageIdx] ?? '—',
    stepStatus: inProgress ? (inProgress[statusIdx] ?? '') : (rows[0]?.[statusIdx] ?? ''),
  }
}
