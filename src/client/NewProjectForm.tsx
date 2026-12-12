import { useState } from 'react'

const T = (n: string) => `var(${n})`
const cardStyle = {
  background: T('--dsw-alias-card-fill'),
  border: `1px solid ${T('--dsw-alias-border-l')}`,
  borderRadius: '10px',
  padding: '14px 16px',
} as const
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

const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T> =>
  Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))])

export function NewProjectForm(props: {
  remote: any
  connection: any
  pickDirectory: () => Promise<string | null>
  workspaceRoot: string
  onBack: () => void
  onCreated: (name: string) => void
}) {
  // workspace 根由 App 钉住传入（Generate 的项目会话 cwd 会漂移，不能跟当前会话）
  const workspaceRoot = props.workspaceRoot
  const [name, setName] = useState('')
  const [parentDir, setParentDir] = useState(workspaceRoot)
  const [description, setDescription] = useState('')
  const [delivery, setDelivery] = useState('web')
  const [complexity, setComplexity] = useState('std')
  const [cfg, setCfg] = useState({ memory: true, skills: true, redlines: true, pipeline: true })
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const pickDir = async () => {
    try {
      const picked = await props.pickDirectory()
      if (picked) setParentDir(String(picked).replace(/[\\/]+$/, ''))
    } catch {
      setError('目录选择不可用')
    }
  }

  const submit = async () => {
    if (!name.trim()) {
      setError('项目名称必填')
      return
    }
    if (/[/\\]/.test(name)) {
      setError('项目名称不能包含斜杠')
      return
    }
    if (!workspaceRoot) {
      setError('当前会话没有 workspace 根（cwd 为空），无法创建项目。请先打开一个带 workspace 的会话。')
      return
    }
    setCreating(true)
    setError(null)
    const projectName = name.trim()
    // 父目录：用户选择优先（未选 = workspace 根）
    const finalParent = parentDir || workspaceRoot
    const args = {
      projectName,
      description,
      deliveryType: delivery,
      complexity,
      config: cfg,
      parentDir: finalParent,
      workspaceRoot,
    }
    const bootstrapPrompt = [
      `在 ${finalParent} 新建项目「${projectName}」并执行 Bootstrap（步骤 0）。`,
      `一句话描述（步骤 1 种子）：${description || '（未提供）'}`,
      `交付类型：${delivery}；复杂度档位：${complexity}`,
      `方法论配置（用户已确认）：记忆机制=${cfg.memory ? '✓' : '✗'} 技能集=${cfg.skills ? '✓' : '✗'} 宪法=${cfg.redlines ? '✓' : '✗'} PIPELINE=${cfg.pipeline ? '✓' : '✗'}`,
      '请创建项目目录骨架：docs/state.md（markdown 表格：阶段/状态/断点/证据，首行含 bootstrapConfig）+ docs/scaffold-manifest.md（已创建文件清单），完成后输出完成摘要。',
    ].join('\n')
    try {
      let sid = ''
      // 首选 host RPC（metaAgentMin/createProject，需 DSH 重启后加载 host 半边）
      if (props.connection && typeof props.connection.rpc?.call === 'function') {
        try {
          const res = await withTimeout(
            props.connection.rpc.call('/api', 'metaAgentMin/createProject', { args: { input: args } }),
            60000,
          )
          // RemoteResult 信封：{ ok: true, value } | { ok: false, error }
          const resAny = res as any
          const value = resAny && resAny.ok === true ? resAny.value : null
          if (value && (value.sessionId || value.id)) {
            sid = String(value.sessionId ?? value.id)
          } else {
            throw new Error((resAny && resAny.error?.message) || 'host RPC 返回异常')
          }
        } catch (err) {
          // host RPC 不可用（插件未加载/端点未认领）→ 回退 client 直连
          if (typeof console !== 'undefined') console.error('[meta-agent-min] host RPC failed:', err)
          sid = await createViaSessions(projectName, bootstrapPrompt)
        }
      } else {
        sid = await createViaSessions(projectName, bootstrapPrompt)
      }
      if (!sid) throw new Error('会话创建失败：未返回会话 id')
      props.onCreated(projectName)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setCreating(false)
    }
  }

  /** 回退路径：client 侧 remote.session.create + prompt（已验证 API） */
  async function createViaSessions(projectName: string, prompt: string): Promise<string> {
    // remote.session.create 是 sessionController.create 的 wire 面
    // （gate-spike 已验证：返回 { sessionId }）
    const remoteCreate = props.remote?.session?.create
    if (typeof remoteCreate !== 'function') throw new Error('remote.session.create 不可用')
    const res = await withTimeout(remoteCreate({ cwd: parentDir || workspaceRoot }), 15000)
    // RemoteResult 信封：{ ok: true, value: { sessionId } } | { ok: false, error }
    const resAny = res as any
    const value = resAny && resAny.ok === true ? resAny.value : resAny
    const sid = (value && (value.sessionId ?? value.id)) || ''
    if (!sid) throw new Error('会话创建失败：未返回会话 id')
    // prompt 投指令（sessionController.prompt wire 面）
    const remotePrompt = props.remote?.session?.prompt
    if (typeof remotePrompt === 'function') {
      await withTimeout(remotePrompt(sid, prompt), 15000).catch(() => {})
    }
    return sid
  }

  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: '20px 24px', maxWidth: '640px', display: 'flex', flexDirection: 'column', gap: '14px', background: T('--dsw-alias-bg-base'), color: T('--dsw-alias-label-secondary'), fontSize: '13px', lineHeight: 1.6 }}>
      <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
        <button style={{ ...primaryBtn, opacity: 0.6 }} onClick={props.onBack}>← 返回</button>
        <div style={{ color: T('--dsw-alias-label-primary'), fontWeight: 600, fontSize: '16px' }}>新建项目</div>
      </div>

      <div style={cardStyle}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={subStyle}>项目名称 *</span>
          <input
            style={{ flex: 1, background: T('--dsw-alias-bg-base'), border: `1px solid ${T('--dsw-alias-border-l')}`, borderRadius: '6px', color: T('--dsw-alias-label-primary'), padding: '6px 8px', fontSize: '12px' }}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="meter-app"
          />
        </label>
        <div style={{ ...subStyle, marginTop: 6 }}>
          将创建为 {parentDir || workspaceRoot}/{name || '<项目名>'}/
        </div>
      </div>

      <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={subStyle}>项目存储目录</div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            style={{ flex: 1, background: T('--dsw-alias-bg-base'), border: `1px solid ${T('--dsw-alias-border-l')}`, borderRadius: '6px', color: T('--dsw-alias-label-primary'), padding: '6px 8px', fontSize: '12px' }}
            value={parentDir || workspaceRoot}
            readOnly
          />
          <button style={{ ...primaryBtn, opacity: 0.8 }} onClick={pickDir}>选择目录…</button>
          <button
            style={{ ...primaryBtn, opacity: 0.6 }}
            onClick={() => setParentDir(workspaceRoot)}
            disabled={!parentDir || parentDir === workspaceRoot}
          >
            默认
          </button>
        </div>
        <div style={subStyle}>留默认 = 当前 workspace 根；可选择任意目录作为项目存储空间</div>
      </div>

      <div style={cardStyle}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={subStyle}>一句话描述</span>
          <textarea
            style={{ background: T('--dsw-alias-bg-base'), border: `1px solid ${T('--dsw-alias-border-l')}`, borderRadius: '6px', color: T('--dsw-alias-label-primary'), padding: '6px 8px', fontSize: '12px', minHeight: 60, resize: 'vertical' }}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
          />
        </label>
      </div>

      <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={subStyle}>交付类型</div>
        <div style={{ display: 'flex', gap: 12 }}>
          {([['web', 'Web 前后端'], ['backend', '纯后端'], ['app', 'App'], ['mixed', '混合']] as const).map(([v, label]) => (
            <label key={v} style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: '12px' }}>
              <input type="radio" name="delivery" checked={delivery === v} onChange={() => setDelivery(v)} />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <div style={subStyle}>复杂度档位</div>
        <div style={{ display: 'flex', gap: 12 }}>
          {([['light', '轻量'], ['std', '标准'], ['full', '完整']] as const).map(([v, label]) => (
            <label key={v} style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: '12px' }}>
              <input type="radio" name="complexity" checked={complexity === v} onChange={() => setComplexity(v)} />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </div>

      <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={subStyle}>方法论配置（默认全选，可取消）</div>
        {(['memory', 'skills', 'redlines', 'pipeline'] as const).map((k) => {
          const label = { memory: '记忆机制：L0/L1/L2+DECISIONS', skills: '技能集：6 个方法论技能', redlines: '宪法红线：通用四条', pipeline: 'PIPELINE：14 步标准流' }[k]
          return (
            <label key={k} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: '12px' }}>
              <input type="checkbox" checked={cfg[k]} onChange={() => setCfg({ ...cfg, [k]: !cfg[k] })} />
              <span>{label}</span>
            </label>
          )
        })}
      </div>

      {error && <div style={{ ...subStyle, color: T('--dsw-alias-label-danger') }}>{error}</div>}
      {creating && <div style={{ color: T('--dsw-alias-brand-primary'), fontWeight: 600 }}>正在创建…（会话打开，agent 执行 bootstrap）</div>}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
        <button style={{ ...primaryBtn, opacity: 0.6 }} onClick={props.onBack} disabled={creating}>取消</button>
        <button style={primaryBtn} onClick={submit} disabled={creating}>{creating ? '正在创建…' : 'Generate'}</button>
      </div>
    </div>
  )
}
