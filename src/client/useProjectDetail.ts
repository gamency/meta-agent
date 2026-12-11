import { useEffect, useState } from 'react'

/** 同 useProjects：RemoteResult 信封解包 + 分页拼接 */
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

export function useProjectDetail(remote: any, sessionId: string, project: string) {
  const [stateText, setStateText] = useState<string | null>(null)
  const [manifestText, setManifestText] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const ac = new AbortController()
    ;(async () => {
      try {
        const [st, man] = await Promise.all([
          readTextFile(remote, sessionId, `${project}/docs/state.md`, ac.signal),
          readTextFile(remote, sessionId, `${project}/docs/scaffold-manifest.md`, ac.signal),
        ])
        setStateText(st)
        setManifestText(man)
      } catch (e) {
        if (!ac.signal.aborted) setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (!ac.signal.aborted) setLoading(false)
      }
    })()
    return () => ac.abort()
  }, [remote, sessionId, project])

  return { stateText, manifestText, loading, error }
}

/** state.md markdown 表格解析（同 useProjects） */
export function parseStateMdTable(text: string): { header: string[]; rows: string[][] } | null {
  const lines = text.split('\n')
  const start = lines.findIndex((l) => l.trim().startsWith('|'))
  if (start === -1) return null
  const splitRow = (line: string) =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|\s*$/, '')
      .split('|')
      .map((c) => c.trim())
  const header = splitRow(lines[start])
  const rows: string[][] = []
  for (let i = start + 2; i < lines.length; i++) {
    if (!lines[i].trim().startsWith('|')) break
    rows.push(splitRow(lines[i]))
  }
  return rows.length ? { header, rows } : null
}
