import { useEffect, useState } from 'react'

export interface ProjectMeta {
  name: string
  /** 项目绝对路径（概览读取用） */
  path: string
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
 * 项目来源两合并：
 * 1. workspace 根下子目录扫描（有 docs/state.md 的算项目）
 * 2. sidebar workspaces 服务注册项（自定义目录创建的项目在此可见）
 */
export function useProjects(
  remote: any,
  rootSessionId: string,
  root: string,
  workspaces: any,
  sessions: any,
) {
  const [projects, setProjects] = useState<ProjectMeta[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const ac = new AbortController()
    ;(async () => {
      try {
        const metas: ProjectMeta[] = []
        // 来源 1：根扫描
        if (rootSessionId && root) {
          try {
            const listingRes = await remote.workspaceFiles.list(rootSessionId, '.', ac.signal)
            if (listingRes && listingRes.ok === true) {
              const listing = listingRes.value as {
                entries: Array<{ name: string; type: string }>
              }
              const dirs = listing.entries.filter((e) => e.type === 'directory')
              for (const dir of dirs) {
                if (ac.signal.aborted) return
                const stateText = await readTextFile(
                  remote,
                  rootSessionId,
                  `${root}/${dir.name}/docs/state.md`,
                  ac.signal,
                )
                if (stateText) {
                  metas.push({
                    name: dir.name,
                    path: `${root}/${dir.name}`,
                    ...parseStateMd(stateText),
                  })
                }
              }
            }
          } catch (e) {
            // 根扫描失败（根会话不可读）→ 仅靠 workspaces 来源
          }
        }
        // 来源 2：sidebar workspaces 注册项
        try {
          const items = workspaces?.list?.getSnapshot?.()?.items
          if (Array.isArray(items)) {
            // 找到各项目 workspace 下的会话（cwd == workspace.path）做读取 scope
            const snap = sessions?.list?.getSnapshot?.() as any
            const ids: string[] = Array.isArray(snap) ? snap : (snap && snap.ids) || []
            const byId = (snap && snap.byId) || {}
            for (const item of items) {
              if (ac.signal.aborted) return
              if (!item?.path) continue
              const projectPath = String(item.path).replace(/[\\/]+$/, '')
              const name = item.displayTitle || projectPath.split('/').filter(Boolean).pop() || projectPath
              if (metas.some((m) => m.path === projectPath)) continue // 与根扫描去重
              // 找 cwd == projectPath 的会话做读取 scope
              let sid = ''
              for (const id of ids) {
                const row = byId[id]
                if (row && (row.cwd ?? '') === projectPath && (row.phase ?? row.status) !== 'ended') {
                  sid = id
                  break
                }
              }
              if (!sid) continue // 无会话的项目 workspace 不展示
              const stateText = await readTextFile(remote, sid, `${projectPath}/docs/state.md`, ac.signal)
              metas.push({
                name,
                path: projectPath,
                ...(stateText ? parseStateMd(stateText) : { currentStep: '—', stepStatus: '—' }),
              })
            }
          }
        } catch {
          // workspaces 服务不可用 → 仅靠根扫描
        }
        setProjects(metas)
      } catch (e) {
        if (!ac.signal.aborted) setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (!ac.signal.aborted) setLoading(false)
      }
    })()

    return () => ac.abort()
  }, [remote, rootSessionId, root, workspaces, sessions])

  return { projects, loading, error }
}

/** 从 state.md 的 markdown 表格提取「进行中」阶段与状态 */
function parseStateMd(text: string): Omit<ProjectMeta, 'name' | 'path'> {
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
