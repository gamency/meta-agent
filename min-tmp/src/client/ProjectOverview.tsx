import { useEffect, useState } from 'react'
import { useProjectDetail, parseStateMdTable } from './useProjectDetail'

const T = (n: string) => `var(${n})`
const pageStyle = {
  height: '100%',
  overflowY: 'auto',
  padding: '20px 24px',
  background: T('--dsw-alias-bg-base'),
  color: T('--dsw-alias-label-secondary'),
  fontSize: '13px',
  lineHeight: 1.6,
  display: 'flex',
  flexDirection: 'column',
  gap: '14px',
} as const
const cardStyle = {
  background: T('--dsw-alias-card-fill'),
  border: `1px solid ${T('--dsw-alias-border-l')}`,
  borderRadius: '10px',
  padding: '14px 16px',
} as const
const headingStyle = { color: T('--dsw-alias-label-primary'), fontWeight: 600, fontSize: '16px' } as const
const subStyle = { color: T('--dsw-alias-label-tertiary'), fontSize: '12px' } as const
const primaryBtn = {
  background: T('--dsw-alias-brand-primary'),
  color: T('--dsw-alias-bg-base'),
  border: 'none',
  borderRadius: '6px',
  padding: '6px 14px',
  fontSize: '12px',
  cursor: 'pointer',
} as const
const monoStyle = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: '12px',
} as const

export function ProjectOverview(props: {
  remote: any
  sessions: any
  /** 项目绝对路径（自定义目录的项目也正确） */
  projectPath: string
  onBack: () => void
}) {
  const base = props.projectPath.replace(/\/+$/, '')
  // 读取 scope：cwd 恰好覆盖项目路径的会话（根会话只覆盖根下项目；
  // 自定义目录的项目要用它自己的会话）
  const [sid, setSid] = useState(() => resolveProjectSession(props.sessions, base))
  useEffect(() => {
    const snap = props.sessions?.list
    if (!snap || typeof snap.subscribe !== 'function') return
    setSid(resolveProjectSession(props.sessions, base))
    return snap.subscribe(() => setSid(resolveProjectSession(props.sessions, base)))
  }, [props.sessions, base])
  const { stateText, manifestText, loading, error } = useProjectDetail(
    props.remote,
    sid,
    base,
  )

  if (loading) return <div style={pageStyle}>读取中…</div>
  if (error) return <div style={{ ...pageStyle, color: T('--dsw-alias-label-danger') }}>{error}</div>

  const table = parseStateMdTable(stateText ?? '')
  const inProgress = table?.rows.find((r) => /进行|In progress/i.test(r[1] ?? ''))
  const current = inProgress ?? table?.rows[0]

  const manifestLines = (manifestText ?? '')
    .split('\n')
    .filter((l) => l.trim().startsWith('|') && /docs\//.test(l))
    .slice(0, 12)

  return (
    <div style={pageStyle}>
      <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
        <button
          style={{ ...primaryBtn, opacity: 0.6 }}
          onClick={props.onBack}
        >
          ← 项目列表
        </button>
        <div style={headingStyle}>{base.split('/').filter(Boolean).pop() || base}</div>
      </div>

      <div style={{ ...cardStyle, borderLeft: `3px solid ${T('--dsw-alias-brand-primary')}` }}>
        <div style={{ color: T('--dsw-alias-label-primary'), fontWeight: 600 }}>
          当前步骤：{current ? current[0] : '—'} · {current?.[1] ?? '—'}
        </div>
        <div style={{ ...subStyle, marginTop: 4 }}>
          {base.split('/').filter(Boolean).pop()} · {manifestLines.length} 个文件
        </div>
      </div>

      <div style={cardStyle}>
        <div style={subStyle}>已创建的文件（{manifestLines.length}）</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 6 }}>
          {manifestLines.map((l, i) => (
            <div key={i} style={monoStyle}>
              {l.trim().replace(/^\|/, '').replace(/\|\s*$/, '').split('|')[0].trim()}
            </div>
          ))}
          {manifestLines.length === 0 && <div style={subStyle}>（manifest 尚未生成）</div>}
        </div>
      </div>

      <div style={cardStyle}>
        <div style={subStyle}>配置确认（来自 scaffold-manifest）</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
          {(['memory', 'skills', 'redlines', 'pipeline'] as const).map((k) => {
            const label = { memory: '记忆机制', skills: '技能集', redlines: '宪法红线', pipeline: 'PIPELINE' }[k]
            const hit = (manifestText ?? '').match(new RegExp(`${k}[^\\n]*`))
            return (
              <div key={k} style={{ fontSize: '12px' }}>
                <span style={{ color: T('--dsw-alias-brand-primary') }}>✓ </span>
                {label}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** 找 cwd 恰好等于项目路径的活会话（workspaceFiles scope 用） */
function resolveProjectSession(sessions: any, projectPath: string): string {
  try {
    const snap = sessions?.list?.getSnapshot()
    const ids: string[] = Array.isArray(snap) ? snap : (snap && snap.ids) || []
    const byId = (snap && snap.byId) || {}
    for (const id of ids) {
      const row = byId[id]
      if (row && (row.cwd ?? '') === projectPath && (row.phase ?? row.status) !== 'ended') return id
    }
  } catch {
    // 快照暂不可读
  }
  return ''
}

