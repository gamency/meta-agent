/**
 * workspace-overview — 段 1 唯一页(SPEC-05 §二/§三)。
 *
 * 数据契约(冻结清单):
 *   - docs/state.md     表格行:阶段/状态/断点描述/证据引用 → 阶段进度
 *   - docs/DECISIONS.md 表行:日期/决策ID/决策/依据/来源/影响文档 → 最近 N 条(recovered/new 染色)
 *   - docs/memory/runs.md 表行:阶段/runID/参与agent/输入引用/输出引用/耗时/备注 → 最近 run
 *
 * 读取:workspace 路径参数(props,可选覆盖会话 cwd)→ Client Remote
 * (dsh-api-workspace-files read,分页)只读读取;零写操作(SPEC-04 红线)。
 *
 * 注意:浏览器制品(client.js)无法 require 本文件(本地模块不在模块表),
 * 故 client.js 内联同一组件;本文件是可读源码与契约注释的权威形态。
 */
import { useState, useEffect, useMemo, useCallback } from 'react'

export const FILES = {
  state: 'docs/state.md',
  decisions: 'docs/DECISIONS.md',
  runs: 'docs/memory/runs.md',
}

/** Parse the first markdown table: { header, rows } with trimmed cells. */
export function parseMdTable(lines) {
  const start = lines.findIndex((l) => l.trim().startsWith('|'))
  if (start === -1) return null
  const splitRow = (line) => line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|\s*$/, '')
    .split('|')
    .map((c) => c.trim())
  const header = splitRow(lines[start])
  const rows = []
  for (let i = start + 2; i < lines.length; i++) {
    const line = lines[i]
    if (!line.trim().startsWith('|')) break
    rows.push(splitRow(line))
  }
  return rows.length ? { header, rows } : null
}

/** Read one workspace file fully, page by page (Host caps each page). */
export async function readTextFile(remote, sessionId, path, signal) {
  const parts = []
  let offset = 1
  for (;;) {
    const res = await remote.workspaceFiles.read(sessionId, path, { offset }, signal)
    if (!res || res.ok !== true) {
      const err = res && res.error
      return { ok: false, error: (err && (err.message || err.code || JSON.stringify(err))) || 'unknown' }
    }
    parts.push(res.value.text)
    if (res.value.eof) return { ok: true, text: parts.join('\n') }
    if (res.value.lines <= 0) return { ok: false, error: 'empty-page' }
    offset += res.value.lines
  }
}

export function statusTone(status) {
  const s = (status || '').trim()
  if (s === '完成' || s === 'Done') return 'done'
  if (s.includes('进行') || s.includes('In progress')) return 'running'
  if (s === '未开始' || s === 'Not started') return 'pending'
  return 'neutral'
}

export function WorkspaceOverviewPage(props) {
  const { t, remote, sessionId, workspacePath } = props
  const [data, setData] = useState({ state: null, decisions: null, runs: null })
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')

  const load = useCallback(() => {
    if (!sessionId || !workspacePath) return () => {}
    let cancelled = false
    const ctrl = new AbortController()
    setStatus('loading')
    setError('')
    const base = workspacePath.replace(/\/+$/, '')
    Promise.all([
      readTextFile(remote, sessionId, `${base}/${FILES.state}`, ctrl.signal),
      readTextFile(remote, sessionId, `${base}/${FILES.decisions}`, ctrl.signal),
      readTextFile(remote, sessionId, `${base}/${FILES.runs}`, ctrl.signal),
    ]).then(([state, decisions, runs]) => {
      if (cancelled) return
      const failures = [state, decisions, runs].filter((r) => !r.ok)
      if (failures.length) {
        setStatus('failed')
        setError(failures.map((f) => f.error).join('; '))
        return
      }
      setData({
        state: parseMdTable(state.text.split('\n')),
        decisions: parseMdTable(decisions.text.split('\n')),
        runs: parseMdTable(runs.text.split('\n')),
      })
      setStatus('ready')
    }).catch((e) => {
      if (!cancelled) { setStatus('failed'); setError(String(e)) }
    })
    return () => { cancelled = true; ctrl.abort() }
  }, [sessionId, workspacePath, remote])

  useEffect(() => { const dispose = load(); return dispose }, [load])

  const stages = useMemo(() => {
    const table = data.state
    if (!table) return null
    return table.rows.map((cells) => ({
      stage: cells[0] || '',
      status: cells[1] || '',
      breakpoint: cells[2] || '',
      evidence: cells[3] || '',
    }))
  }, [data.state])

  const decisions = useMemo(() => {
    const table = data.decisions
    if (!table) return null
    return table.rows.slice(-8).reverse().map((cells) => ({
      date: cells[0] || '', id: cells[1] || '', decision: cells[2] || '',
      basis: cells[3] || '', source: cells[4] || '', docs: cells[5] || '',
    }))
  }, [data.decisions])

  const runs = useMemo(() => {
    const table = data.runs
    if (!table) return null
    return table.rows.slice(-6).reverse().map((cells) => ({
      stage: cells[0] || '', runId: cells[1] || '', agents: cells[2] || '',
      duration: cells[6] || '',
    }))
  }, [data.runs])

  return { stages, decisions, runs, status, error }
}
