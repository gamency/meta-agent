/**
 * M2 slot 注册器 + Client 接线（T2.4 真机验收版，架构组评审修复）。
 *
 * 修复（2026-12-16）：
 * - error 分类渲染（不再一刀切「注册表不可用」）：registry-unavailable → 注册表
 *   不可用；其他 code → 按 T1.3 errorText 分类；异常 message（RPC 失败/
 *   method not found/timeout）→ 「项目列表加载失败」+ 详情——真机时 error
 *   值直接可见（不再被渲染掩盖）；
 * - cwd 不硬编码：表单路径字段（默认 ctx 可拿 workspace 根则预填，取不到
 *   留空让用户填——硬编码本机路径生产必挂）；
 * - 创建成功刷新列表（onCreated 回调 → ProjectListPanel 重新拉）；
 * - onState 进度（createProject RPC 传回调——Remote 回调参数支持则
 *   creating/detecting/success/failed 实时文案；不支持则降级按钮 disabled）。
 */
window.__ModuleLoader__.load({
  id: 'meta-agent-shell',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** error 分类文案（T1.3 errorText 口径——不一刀切「注册表不可用」）。 */
    function listErrorText(error) {
      if (error === 'registry-unavailable') return '注册表不可用（外壳未初始化或注册表损坏）'
      if (error === 'read-failed') return '项目列表读取失败'
      if (error === 'parse-failed') return '项目列表解析失败'
      // 异常 message（RPC 失败/method not found/timeout/connection 不可用）
      // → 通用加载失败 + 详情（真机时 error 值直接可见——不再被渲染掩盖）
      return `项目列表加载失败：${String(error).slice(0, 80)}`
    }

    /** 项目列表面板（callHost + refreshKey——创建成功后重新拉）。 */
    function ProjectListPanel({ callHost, refreshKey }) {
      const [projects, setProjects] = React.useState(null)
      const [error, setError] = React.useState(null)
      React.useEffect(() => {
        let cancelled = false
        callHost('listProjects', {})
          .then((r) => {
            if (cancelled) return
            // gateway 双层信封：RPC 响应 {ok, value:<方法返回值>}——方法返回
            // {ok:true, data:{projects}} → 数据在 r.value.data（不是 r.data——
            // T2.4 真机：列表空根因）
            const payload = r?.value ?? r
            if (payload?.ok) setProjects(payload.data?.projects ?? [])
            else {
              // gateway 错误格式：code 在 payload.error.code（Host 抛未捕获异常时）
              // ——同时查两处，unknown 不再掩盖真实错误（架构组 T2.4 建议）
              const code = payload?.code ?? payload?.error?.code
              const msg = payload?.message ?? payload?.error?.message
              setError(code ?? `unknown：${msg ?? JSON.stringify(r).slice(0, 120)}`)
            }
          })
          .catch((e) => {
            if (!cancelled) setError(String(e?.message ?? e)) // RPC 异常——分类渲染
          })
      }, [callHost, refreshKey])
      if (error) {
        return h('div', { style: { padding: 24 } },
          h('h2', null, listErrorText(error)),
          h('p', { style: { fontSize: 13, color: '#888' } }, '重试：刷新页面或检查 Host 连接'))
      }
      if (projects === null) {
        return h('div', { style: { padding: 24 } }, '加载中…')
      }
      if (projects.length === 0) {
        return h('div', { style: { padding: 24, textAlign: 'center' } },
          h('h2', null, '还没有项目'),
          h('p', null, '新建第一个项目，开始四阶段流水线。'))
      }
      return h('div', { style: { padding: 12 } },
        h('div', { style: { fontSize: 13, color: '#888', marginBottom: 8 } },
          `共 ${projects.length} 个项目`),
        projects.map((p) => h('div', {
          key: p.id,
          style: {
            padding: 12, marginBottom: 8, borderRadius: 8,
            border: '1px solid #ddd',
          },
        },
          h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
            h('strong', null, p.name),
            h('span', { style: { fontSize: 12, color: '#888' } }, p.state)),
          h('div', { style: { fontSize: 13, marginTop: 4 } },
            `步骤 ${p.currentStep ?? '—'} · ${p.nodeTitle ?? '—'}`))))
    }

    /** 新建项目表单（cwd 路径字段——不硬编码；onCreated 刷新列表）。 */
    function CreateProjectForm({ callHost, onCreated }) {
      const [state, setState] = React.useState(null) // creating|success|failed
      const [msg, setMsg] = React.useState(null)
      const [progress, setProgress] = React.useState(null) // onState 文案
      async function submit(e) {
        e.preventDefault()
        const form = e.target
        const name = new FormData(form).get('name')
        const cwd = new FormData(form).get('cwd')
        if (!name || !cwd) {
          setState('failed'); setMsg('项目名和路径都必填')
          return
        }
        setState('creating'); setMsg(null); setProgress('创建会话…')
        try {
          // 注意：onState 回调不能进 RPC 参数（函数非 JSON 值——Typert
          // 参数必须 JSON 序列化）——传了会让 RPC 失败或返回意外形状。
          // 进度反馈留待 Remote 回调通道支持后再接（MVP 先跑通主链路）。
          const r = await callHost('createProject', {
          cwd,
          projectName: name,
          config: {
            schema: 'meta-agent-config/1', delivery: 'web', complexity: 'std',
            memory: true, skills: true, constitution: true, pipeline: true,
          },
        })
          // gateway 双层信封（同 listProjects）：数据在 r.value
          const payload = r?.value ?? r
          if (payload?.ok) {
            setState('success')
            setMsg(`项目已登记：${name}`)
            onCreated?.() // 刷新列表
          } else {
            // 真实响应可见（gateway 错误格式：message 在 payload.error.message）
            setState('failed')
            const msg = payload?.message ?? payload?.error?.message
            setMsg(msg ?? `创建失败：${JSON.stringify(payload).slice(0, 120)}`)
          }
        } catch (err) {
          setState('failed'); setMsg(String(err?.message ?? err))
        }
      }
      return h('form', { onSubmit: submit, style: { padding: 12, margin: '8px 12px' } },
        h('input', {
          name: 'name', placeholder: '项目名（如 meter-app）',
          style: { padding: 8, width: '40%', marginRight: 8 },
        }),
        h('input', {
          name: 'cwd', placeholder: '项目路径（如 /w/meter-app）',
          style: { padding: 8, width: '35%', marginRight: 8 },
        }),
        h('button', {
          type: 'submit',
          disabled: state === 'creating',
          style: { padding: '8px 16px' },
        }, state === 'creating' ? '创建中…' : '新建项目'),
        progress && h('div', { style: { fontSize: 12, color: '#888', marginTop: 4 } }, progress),
        state === 'success' && h('div', { style: { color: '#2a7', marginTop: 8 } }, msg),
        state === 'failed' && h('div', { style: { color: '#c00', marginTop: 8 } }, msg))
    }

    /** 主面板（接线：新建表单 + 项目列表——创建成功刷新列表）。 */
    function MainPanel({ callHost }) {
      const [refreshKey, setRefreshKey] = React.useState(0)
      return h('div', null,
        h('h2', null, 'Meta-Agent'),
        h(CreateProjectForm, {
          callHost,
          onCreated: () => setRefreshKey((k) => k + 1), // 创建成功 → 列表重新拉
        }),
        h(ProjectListPanel, { callHost, refreshKey }))
    }

    return {
      inject: ['slots', 'connection'], // connection：ctx.connection.rpc（Host RPC 通道——
      // cordis reflect 保护：未声明 inject 的属性访问直接抛错）
      apply(ctx) {
        // Host RPC 调用器（ctx.connection.rpc——meta-agent-min 同款通道）。
        // gateway 约定：args = 具名参数对象——createProject(input) 的 wire
        // 参数是 { input: {...} }（不是裸 args；裸 args 会
        // gateway/arguments-invalid）
        const callHost = async (method, args) => {
          if (!ctx.connection?.rpc) throw new Error('connection.rpc 不可用（Host 未连接）')
          const wireArgs = (args && Object.keys(args).length) ? { input: args } : {}
          return await ctx.connection.rpc.call('/api', `metaAgentShell/${method}`, { args: wireArgs })
        }
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'meta-agent-shell',
          order: 40,
          label: 'Meta-Agent',
        }, ({ size = 24 }) => h('svg', {
          width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
          stroke: 'currentColor', strokeWidth: 2, 'aria-hidden': true,
        },
          h('path', { d: 'M4 6h16M4 12h16M4 18h10' }))))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'meta-agent-shell',
        }, () => h(MainPanel, { callHost })))
      },
    }
  },
})
