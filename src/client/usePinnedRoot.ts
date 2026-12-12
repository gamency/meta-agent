import { useEffect, useState } from 'react'

export interface PinnedRoot {
  /** workspace 根（钉住，不随当前会话漂移） */
  root: string
  /** cwd 恰好等于 root 的会话 id（workspaceFiles 调用用它做 scope） */
  sessionId: string
}

/**
 * 钉住 workspace 根：Generate 创建的项目会话 cwd 是项目目录本身，
 * 若跟着"当前会话"漂移，列表/概览都会读错层级。根 = 活会话中段数
 * 最少的 cwd（原始根会话）；钉住后仅在根会话消失时重解析。
 */
export function usePinnedRoot(sessions: any): PinnedRoot {
  const [pinned, setPinned] = useState<PinnedRoot>(() => resolveRoot(sessions))
  useEffect(() => {
    const snap = sessions?.list
    if (!snap || typeof snap.subscribe !== 'function') return
    return snap.subscribe(() => {
      setPinned((prev) => {
        if (hasSessionWithCwd(sessions, prev.root)) return prev
        return resolveRoot(sessions)
      })
    })
  }, [sessions])
  return pinned
}

/** 活会话中 cwd 段数最少者 = workspace 根；回退第一个活会话的 cwd */
function resolveRoot(sessions: any): PinnedRoot {
  try {
    const snap = sessions?.list?.getSnapshot()
    const ids: string[] = Array.isArray(snap) ? snap : (snap && snap.ids) || []
    const byId = (snap && snap.byId) || {}
    let best: { id: string; cwd: string; segments: number } | null = null
    let fallback = ''
    for (const id of ids) {
      const row = byId[id]
      if (!row || (row.phase ?? row.status) === 'ended') continue
      const cwd = row.cwd ?? ''
      if (!cwd) continue
      if (!fallback) fallback = cwd
      const segments = cwd.split('/').filter(Boolean).length
      if (!best || segments < best.segments) best = { id, cwd, segments }
    }
    const chosen = best ?? (fallback ? { id: '', cwd: fallback, segments: 0 } : null)
    if (!chosen) return { root: '', sessionId: '' }
    return { root: chosen.cwd, sessionId: chosen.id }
  } catch {
    return { root: '', sessionId: '' }
  }
}

/** 仍有活会话的 cwd 恰好等于 root */
function hasSessionWithCwd(sessions: any, root: string): boolean {
  if (!root) return false
  try {
    const snap = sessions?.list?.getSnapshot()
    const ids: string[] = Array.isArray(snap) ? snap : (snap && snap.ids) || []
    const byId = (snap && snap.byId) || {}
    for (const id of ids) {
      const row = byId[id]
      if (!row || (row.phase ?? row.status) === 'ended') continue
      if ((row.cwd ?? '') === root) return true
    }
  } catch {
    // 快照暂不可读 → 视为仍存在
  }
  return true
}
