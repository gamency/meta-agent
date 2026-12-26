import { useProjects } from './useProjects'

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

export function ProjectList(props: {
  remote: any
  sessionId: string
  root: string
  workspaces: any
  sessions: any
  onNew: () => void
  onOpen: (name: string, path: string) => void
}) {
  const { projects, loading, error } = useProjects(
    props.remote,
    props.sessionId,
    props.root,
    props.workspaces,
    props.sessions,
  )

  return (
    <div style={pageStyle}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={headingStyle}>Meta-Agent</div>
        <button style={primaryBtn} onClick={props.onNew}>＋ 新建项目</button>
      </div>

      {loading && <div style={subStyle}>读取中…</div>}
      {error && (
        <div style={{ ...subStyle, color: T('--dsw-alias-label-danger') }}>
          读取失败：{error}
        </div>
      )}

      {!loading && !error && projects.length === 0 && (
        <div style={{ marginTop: 48, textAlign: 'center', color: T('--dsw-alias-label-tertiary') }}>
          <p>还没有项目。</p>
          <p>点击右上角「新建项目」开始。</p>
        </div>
      )}

      {projects.map((p) => (
        <div
          key={p.path}
          style={{ ...cardStyle, cursor: 'pointer' }}
          onClick={() => props.onOpen(p.name, p.path)}
        >
          <div style={{ color: T('--dsw-alias-label-primary'), fontWeight: 600, fontSize: '14px' }}>
            {p.name}
          </div>
          <div style={{ ...subStyle, marginTop: 4 }}>
            步骤 {p.currentStep} · {p.stepStatus}
          </div>
        </div>
      ))}
    </div>
  )
}
