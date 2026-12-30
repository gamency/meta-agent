/**
 * M2 slot 注册器 + Client 接线（T1.3 正式 M3 组件内联版——切片 A 交付）。
 *
 * 切片 A（超级团队评审后）：client.js 的手写简化 ProjectListPanel **替换为
 * T1.3 正式 M3 组件逻辑**（五态/errorText 分类/卡片三件套/统计带中位数/
 * partial 优先 empty/Token null ≠ 0）。client.js 是 `window.__ModuleLoader__.load`
 * 工厂形态、无构建工具——m3-project-list.js 是 ESM 导出无法直接 require；
 * **内联正式组件契约**，构建工具就绪后换 import（§9 遗留项）。
 *
 * RPC 接线：gateway 双层信封（响应 {ok, value:<方法返回值>}）——数据在
 * r.value；错误格式 code 在 payload.error.code（Host 抛未捕获异常时）。
 */
window.__ModuleLoader__.load({
  id: 'meta-agent-shell',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    // === 设计 token（UI v2.2 §七）——所有 style 只引用这里，不写裸值 ===

    const T = {
      // 间距：区块 24 / 卡片内 16（§七）
      space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 },
      // 圆角：卡片 10（§七）
      radius: { sm: 4, md: 6, lg: 10, pill: 999 },
      // 字阶：标题 16/600、节点 14/600、说明 12、数据 12 mono（§七）
      font: {
        title:  { fontSize: 16, fontWeight: 600, lineHeight: 1.4 },
        node:   { fontSize: 14, fontWeight: 600, lineHeight: 1.4 },
        body:   { fontSize: 13, fontWeight: 400, lineHeight: 1.5 },
        caption:{ fontSize: 12, fontWeight: 400, lineHeight: 1.4 },
        data:   { fontSize: 12, fontWeight: 400, lineHeight: 1.4,
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' },
      },
      // 色彩语义（§七 + F-05-09）
      color: {
        primary:  'var(--dsw-alias-primary, #247bbf)',
        primarySoft: 'var(--dsw-alias-primary-soft, #e8f2fb)',
        success:  'var(--dsw-alias-success, #1a7f4b)',
        amber:    'var(--dsw-alias-warning, #d9a400)',
        amberBg:  '#fff7e6',
        red:      'var(--dsw-alias-danger, #c00)',
        redBg:    '#fff0f0',
        blue:     'var(--dsw-alias-info, #247bbf)',
        muted:    'var(--dsw-alias-text-secondary, #888)',
        text:     'var(--dsw-alias-text, #1a1a1a)',
        border:   'var(--dsw-alias-border, #e5e5e5)',
        surface:  'var(--dsw-alias-surface, #fff)',
        surfaceSecondary: 'var(--dsw-alias-surface-secondary, #f7f7f7)',
      },
    }

    /** 状态色映射（五态 + 门禁三态 + 环境——§七 色彩语义表）。 */
    const STATE_STYLE = {
      completed:      { color: T.color.primary, bg: T.color.primarySoft },
      in_progress:    { color: T.color.primary, bg: T.color.primarySoft },
      pending:        { color: T.color.amber,   bg: T.color.amberBg },
      rejected:       { color: T.color.red,     bg: T.color.redBg },
      failed:         { color: T.color.red,     bg: T.color.redBg },
      not_started:    { color: T.color.muted,   bg: T.color.surfaceSecondary },
      not_applicable: { color: '#aaa',          bg: '#fafafa' },
      // 10.8：对齐 m7-parse.js toFiveState 的连字符键（not-started/not-applicable）
      'not-started':  { color: T.color.muted,   bg: T.color.surfaceSecondary },
      'not-applicable': { color: '#aaa',        bg: '#fafafa' },
      environment:    { color: T.color.blue,    bg: T.color.primarySoft },
      passed:                  { color: T.color.success, bg: '#eaf7f0' },
      passed_with_reestimate:  { color: T.color.amber,   bg: T.color.amberBg },
    }

    /** 状态点（§七：完成=品牌实心 / 运行中=呼吸脉冲 / 待确认=琥珀脉冲 / 未开始=灰描边 / 驳回=红）。 */
    function StatusDot({ state, size = 8 }) {
      const s = STATE_STYLE[state] ?? STATE_STYLE.not_started
      const pulse = state === 'pending' || state === 'in_progress'
      const hollow = state === 'not_started' || state === 'not_applicable'
        || state === 'not-started' || state === 'not-applicable'
      return h('span', { style: {
        display: 'inline-block', width: size, height: size, borderRadius: '50%',
        background: hollow ? 'transparent' : s.color,
        border: hollow ? `1.5px solid ${s.color}` : 'none',
        marginRight: T.space.xs, flexShrink: 0,
        animation: pulse ? 'ma-pulse 1.6s ease-in-out infinite' : 'none',
      }})
    }

    // 动画 keyframes 注入（查重——只注一次）
    if (typeof document !== 'undefined' && !document.getElementById('ma-anim')) {
      const st = document.createElement('style')
      st.id = 'ma-anim'
      st.textContent =
        '@keyframes ma-pulse { 0%,100%{opacity:1} 50%{opacity:.45} }' +
        '@keyframes ma-skeleton { 0%,100%{opacity:1} 50%{opacity:.4} }'
      document.head.appendChild(st)
    }

    /** 骨架屏（§七：加载态=骨架屏，非转圈/文字）。 */
    function Skeleton({ rows = 4, height = 56 }) {
      return h('div', { style: { padding: T.space.lg } },
        Array.from({ length: rows }, (_, i) => h('div', { key: i, style: {
          height, marginBottom: T.space.md, borderRadius: T.radius.lg,
          background: T.color.surfaceSecondary,
          animation: 'ma-skeleton 1.2s ease-in-out infinite',
        }})))
    }

    // === 正式 M3 组件契约（T1.3 内联）===

    /** 中位数（epoch ms；空/全 null → null——不用均值冒充）。 */
    function median(values) {
      const nums = [...values].filter((x) => x != null)
        .map((x) => (typeof x === 'number' ? x : Date.parse(x)))
        .filter((n) => Number.isFinite(n))
      if (nums.length === 0) return null
      nums.sort((a, b) => a - b)
      const mid = Math.floor(nums.length / 2)
      return nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2
    }

    /** 列表五态 + partial 优先（T1.3 契约——projects 空但有 missing 时归因可见）。 */
    function listViewState(envelope) {
      if (!envelope || envelope.pending) return 'loading'
      if (!envelope.ok) return 'error'
      if (envelope.missing?.length) return 'partial'
      if (!(envelope.data?.projects ?? []).length) return 'empty'
      return 'ok'
    }

    /** 错误态人话（T1.3 errorText——按 code 分类，不一刀切）。 */
    function listErrorText(code) {
      const map = {
        'registry-unavailable': '注册表不可用（未初始化或损坏）',
        'read-failed': '项目列表读取失败',
        'parse-failed': '项目列表解析失败',
        'not-generated': '注册表未生成',
      }
      return map[code] ?? '项目列表加载失败'
    }

    /** 项目卡数据（T1.3 cardFromProject——三件套 + Token null ≠ 0）。 */
    function cardFromProject(p) {
      return {
        id: p.id, name: p.name, path: p.path,
        badge: {
          step: p.currentStep,
          nodeTitle: p.nodeTitle ?? '—',
          state: p.nodeState ?? p.projectState ?? 'empty',
        },
        groupState: p.groupState ?? 'empty',
        progress: { done: p.progress?.done ?? 0, total: p.progress?.total ?? 0 },
        token: p.token ?? null,
        createdAt: p.createdAt ?? null,
        completedAt: p.completedAt ?? null,
        lastDelivered: p.lastDelivered ?? null,
        mainSessionId: p.mainSessionId ?? null, // 9.7：注册表主会话——打开主会话优先用它
      }
    }

    /** 统计带（T1.3 statsFromProjects——中位数不用均值）。 */
    function statsFromProjects(projects) {
      const st = (p) => p.projectState ?? p.state
      const total = projects.length
      const completed = projects.filter((p) => st(p) === 'completed').length
      const running = projects.filter((p) => st(p) === 'in_progress').length
      const rejected = projects.filter((p) => st(p) === 'rejected').length
      const other = projects.filter((p) => !['completed', 'in_progress', 'rejected'].includes(st(p))).length
      const tokenSum = projects.reduce((s, p) => s + (p.token ?? 0), 0)
      const anyToken = projects.some((p) => p.token != null)
      return {
        total, completed, running, rejected, other,
        medianCompletionTime: median(projects.map((p) => p.completedAt)),
        totalToken: anyToken ? tokenSum : null,
        pendingCount: null,
      }
    }

    /** 项目卡 onClick → onSelect(projectPath)——切片 B：点卡进概览。 */
    function ProjectListPanel({ callHost, refreshKey, onSelect }) {
      const [envelope, setEnvelope] = React.useState(null)
      const [inbox, setInbox] = React.useState([]) // R4：待决策项（跨项目门禁）
      const [inboxOpen, setInboxOpen] = React.useState(false)
      React.useEffect(() => {
        let cancelled = false
        callHost('listProjects', {})
          .then((r) => {
            if (cancelled) return
            // gateway 双层信封：数据在 r.value
            const payload = r?.value ?? r
            if (payload?.ok) setEnvelope(payload)
            else {
              // gateway 错误格式：code 在 payload.error.code（Host 抛未捕获异常）
              const code = payload?.code ?? payload?.error?.code
              const msg = payload?.message ?? payload?.error?.message
              setEnvelope({ ok: false, code: code ?? 'unknown', message: msg })
            }
          })
          .catch((e) => {
            if (!cancelled) setEnvelope({ ok: false, code: String(e?.message ?? e) })
          })
      }, [callHost, refreshKey])
      // R4 收件箱数据：项目加载后并行 readGates 聚合（passed_with_reestimate/rejected）
      React.useEffect(() => {
        if (!envelope?.ok) return
        let cancelled = false
        const projects = envelope.data?.projects ?? []
        Promise.all(projects.map((p) =>
          callHost('readGates', { projectPath: p.path })
            .then((r) => {
              if (cancelled) return []
              const payload = r?.value ?? r
              const gates = payload?.ok ? (payload.data?.gates ?? []) : []
              return gates.filter((g) =>
                g.status === 'passed_with_reestimate' || g.status === 'rejected'
              ).map((g) => ({ project: p, gate: g }))
            })
            .catch(() => []),
        )).then((results) => {
          if (!cancelled) setInbox(results.flat().filter(Boolean))
        })
          return () => { cancelled = true }
      }, [callHost, envelope?.ok, refreshKey])
      const state = listViewState(envelope)
      if (state === 'loading' || envelope === null) {
        return h(Skeleton, { rows: 4 })
      }
      if (state === 'error') {
        return h('div', { style: { padding: T.space.xxl, textAlign: 'center' } },
          h('h2', { style: T.font.title }, listErrorText(envelope.code)),
          h('p', { style: { ...T.font.caption, color: T.color.muted } },
            `${String(envelope.message ?? '').slice(0, 80)}`),
          h('button', {
            onClick: () => location.reload(),
            style: {
              marginTop: T.space.lg, padding: `${T.space.sm}px ${T.space.lg}px`,
              borderRadius: T.radius.md, background: T.color.surfaceSecondary,
              border: `1px solid ${T.color.border}`, cursor: 'pointer', ...T.font.node,
            },
          }, '重试'))
      }
      const projects = envelope.data?.projects ?? []
      const stats = statsFromProjects(projects)
      // W3 同口径收口（3.1）：只显示硬错误；not-generated / not-reached 不上顶部
      // （列表页 game4 这种 state.md 未生成——项目卡状态点已表达，不挂黄条）
      const hardMissing = (envelope.missing ?? []).filter(
        (m) => m.code !== 'not-generated' && m.code !== 'not-reached'
      )
      const attribution = state === 'partial' && hardMissing.length > 0
        ? h('div', {
            // 琥珀稀缺性收口：归因是系统提示，不是等人决策→中性灰
            style: { padding: T.space.sm, ...T.font.caption, color: T.color.muted, background: T.color.surfaceSecondary, borderRadius: T.radius.sm },
          },
          `部分数据不可用：${hardMissing.map((m) => m.field ? `${m.code}(${m.field})` : m.code).join('、')}`)
        : null
      if (state === 'empty') {
        return h('div', null,
          [attribution,
            h('div', { style: { padding: T.space.xxl * 2, textAlign: 'center' } },
              h('h2', { style: T.font.title }, '还没有项目'),
              h('p', { style: { ...T.font.caption, color: T.color.muted } }, '新建第一个项目，开始四阶段流水线。'))])
      }
      return h('div', null,
        [
          attribution,
          // R4 待你决策收件箱（统计带琥珀计数 + 点开跨项目清单）
          inbox.length > 0 && h('button', {
            onClick: () => setInboxOpen((v) => !v),
            style: {
              // 琥珀保留——它是"等人决策"（稀缺性收口）
              padding: `${T.space.xs}px ${T.space.sm}px`, ...T.font.caption, cursor: 'pointer',
              background: T.color.amberBg, color: T.color.amber,
              border: `1px solid ${T.color.amber}`, borderRadius: T.radius.sm,
            },
          }, `待你决策 ${inbox.length} ${inboxOpen ? '▲' : '▼'}`),
          h('div', { style: { display: 'flex', gap: T.space.lg, padding: T.space.sm, ...T.font.caption, color: T.color.muted } },
            [
              h('span', { style: T.font.data }, `共 ${stats.total}`),
              h('span', { style: T.font.data }, `完成 ${stats.completed}`),
              h('span', { style: T.font.data }, `运行中 ${stats.running}`),
              h('span', { style: T.font.data }, `驳回 ${stats.rejected}`),
            ]),
          inboxOpen && h('div', {
            style: {
              // 琥珀保留——"待你决策"是等人决策（稀缺性收口）
              margin: `${T.space.xs}px ${T.space.md}px`, padding: T.space.md, borderRadius: T.radius.md,
              background: T.color.amberBg, border: `1px solid ${T.color.amber}`,
            },
          },
            h('div', { style: { ...T.font.node, marginBottom: T.space.sm } }, '待你决策（跨项目）'),
            inbox.length === 0
              ? h('div', { style: { ...T.font.body, color: T.color.muted } }, '暂无待决策项')
              : inbox.map(({ project, gate }) =>
              h('div', {
                key: `${project.id}-${gate.nodeId}`,
                style: {
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  padding: `${T.space.xs}px ${T.space.sm}px`, marginBottom: T.space.xs, ...T.font.body,
                  borderBottom: `1px solid ${T.color.border}`,
                },
              },
                h('div', null,
                  h('strong', { style: T.font.node }, `${project.name} · ${gate.nodeId} 门禁`),
                  h('span', {
                    style: {
                      marginLeft: T.space.sm, ...T.font.caption,
                      color: gate.status === 'rejected' ? T.color.red : T.color.amber,
                    },
                  },
                    gate.status === 'rejected' ? '驳回' : '部分通过（待重估）'),
                  (gate.reestimate ?? []).length > 0 && h('div', {
                    style: { ...T.font.caption, color: T.color.muted, marginTop: T.space.xs },
                  }, `待重估项：${(gate.reestimate ?? []).join('；')}`)),
                h('button', {
                  onClick: () => onSelect?.({
                    ...project, // 9.1-B：补全 currentStep/createdAt（HERO 不为 null）
                    selectedStep: gate.nodeId,
                  }),
                  style: {
                    padding: `${T.space.xs}px ${T.space.sm}px`, borderRadius: T.radius.sm, cursor: 'pointer',
                    background: T.color.primary, color: '#fff',
                    border: 'none', ...T.font.caption,
                  },
                }, '去处理')))),
          // 滚动容器：项目多时超出视口可滚动（用户反馈 game7 因无滚动条看不到）
          h('div', { style: { maxHeight: '60vh', overflowY: 'auto' } },
            projects.map((p) => {
            const c = cardFromProject(p)
            const tokenText = c.token === null ? '—' : String(c.token)
            const pct = c.progress.total > 0 ? Math.round((c.progress.done / c.progress.total) * 100) : 0
            return h('div', {
              key: c.id,
              onClick: () => onSelect?.({ path: c.path, name: c.name, currentStep: c.badge.step, state: c.badge.state, mainSessionId: c.mainSessionId, createdAt: c.createdAt }),
              style: {
                padding: T.space.lg, marginBottom: T.space.md, borderRadius: T.radius.lg, cursor: 'pointer',
                border: `1px solid ${T.color.border}`,
                background: T.color.surface,
              },
            },
            h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
              [
                h('strong', { style: T.font.node }, c.name),
                h('span', { style: { ...T.font.data, color: T.color.muted } }, tokenText),
              ]),
            h('div', { style: { ...T.font.caption, color: T.color.muted, marginTop: T.space.xs, display: 'flex', alignItems: 'center' } },
              h(StatusDot, { state: c.badge.state }),
              `步骤 ${c.badge.step ?? '—'} · ${c.badge.nodeTitle} · `,
              h('span', { style: { color: (STATE_STYLE[c.badge.state] ?? STATE_STYLE.not_started).color } }, c.badge.state)),
            h('div', { style: { marginTop: 8 } },
              [
                h('div', { style: { height: 4, background: T.color.surfaceSecondary, borderRadius: T.radius.sm } },
                  h('div', {
                    style: {
                      width: `${pct}%`, height: '100%',
                        background: T.color.primary, borderRadius: T.radius.sm,
                    },
                  })),
                  h('span', { style: { ...T.font.data, color: T.color.muted } },
                    `${c.progress.done}/${c.progress.total}`),
                  c.lastDelivered != null
                    ? h('div', { style: { ...T.font.caption, color: T.color.muted, marginTop: T.space.xs } },
                        `最近交付：${c.lastDelivered}`)
                    : null,
              ]),
            )
            })
          ),
        ])
    }

    /** 新建项目表单（R2——PRD §7.1 页面 2 字段补全：入口二选一 fresh/takeover +
     * 接手文档位置 + 项目名 + 描述 + 路径 + 交付类型/复杂度 select +
     * 方法论四组件 checkbox + Generate/取消）。 */
    function CreateProjectForm({ callHost, onCreated, onCancel, navigateToSession }) {
      const [state, setState] = React.useState(null) // creating|success|failed
      const [msg, setMsg] = React.useState(null)
      const [mode, setMode] = React.useState('fresh') // 'fresh' | 'takeover'
      async function submit(e) {
        e.preventDefault()
        const fd = new FormData(e.target)
        const name = String(fd.get('name') ?? '')
        const cwd = String(fd.get('cwd') ?? '')
        if (!name || !cwd) {
          setState('failed'); setMsg('项目名和路径都必填'); return
        }
        if (/\//.test(name)) {
          setState('failed'); setMsg('项目名不能包含 /'); return
        }
        // takeover 模式：文档位置必填
        const docPath = String(fd.get('docPath') ?? '')
        if (mode === 'takeover' && !docPath) {
          setState('failed'); setMsg('接手项目必须填文档位置'); return
        }
        setState('creating'); setMsg(null)
        try {
          const r = await callHost('createProject', {
            cwd,
            projectName: name,
            config: {
              schema: 'meta-agent-config/1',
              delivery: String(fd.get('delivery') ?? 'web'),
              complexity: String(fd.get('complexity') ?? 'standard'),
              description: String(fd.get('description') ?? ''), // R2：描述进 config（步骤 1 种子）
              memory: fd.get('memory') !== null,
              skills: fd.get('skills') !== null,
              constitution: fd.get('constitution') !== null,
              pipeline: fd.get('pipeline') !== null,
              ...(mode === 'takeover'
                ? { intake: true, docPath } // §3.4：intake/docPath 平级（不是嵌套对象）
                : {}),
            },
          })
          // gateway 双层信封（同 listProjects）：数据在 r.value
          const payload = r?.value ?? r
          if (payload?.ok) {
            setState('success')
            // stateDetected:false = 轮询超时但项目已登记（state.md 待出现）——
            // 列表能显示，稍后刷新即更新状态（超时 ≠ 失败）
            const stateHint = payload.data?.stateDetected === false
              ? `（state.md 待出现，稍后刷新）` : ''
            setMsg(mode === 'takeover'
              ? `接手项目已登记：${name}（Intake 待执行）${stateHint}`
              : `项目已登记：${name}${stateHint}`)
            // 交互流 v1 交互 2：新建成功 → 跳主会话 Chat tab（交互 2 完整验收）
            const sid = payload.data?.sessionId
            if (sid) navigateToSession?.(sid)
            onCreated?.() // 回列表（成功）
          } else {
            setState('failed')
            const msg2 = payload?.message ?? payload?.error?.message
            setMsg(msg2 ?? `创建失败：${JSON.stringify(payload).slice(0, 120)}`)
          }
        } catch (err) {
          setState('failed'); setMsg(String(err?.message ?? err))
        }
      }
      const inputStyle = {
        width: '100%', padding: T.space.sm,
        border: `1px solid ${T.color.border}`, borderRadius: T.radius.md,
        fontSize: 13, color: T.color.text, background: T.color.surface,
      }
      const labelStyle = { ...T.font.node, display: 'block', marginBottom: T.space.xs }
      const hintStyle = { ...T.font.caption, color: T.color.muted, marginTop: T.space.xs }
      return h('form', { onSubmit: submit, style: { padding: T.space.lg, maxWidth: 720 } },
        // 1. 入口二选一（顶部）
        h('div', { style: { marginBottom: T.space.lg } },
          h('label', { style: { ...T.font.node, display: 'block', marginBottom: T.space.sm } }, '入口选择'),
          h('label', { style: { marginRight: 24 } }, [
            h('input', {
              type: 'radio', name: 'mode', value: 'fresh',
              checked: mode === 'fresh', onChange: () => setMode('fresh'),
            }),
            '  全新项目——从一个 Idea 开始',
          ]),
          h('label', null, [
            h('input', {
              type: 'radio', name: 'mode', value: 'takeover',
              checked: mode === 'takeover', onChange: () => setMode('takeover'),
            }),
            '  接手项目（Intake）——已有文档/代码，需要摄入与补全',
          ])),
        // 2. 接手项目时的文档位置（仅 takeover 显示）
        mode === 'takeover' && h('div', { style: { marginBottom: T.space.lg } },
          h('label', { style: labelStyle }, '项目文档位置 *'),
          h('input', {
            name: 'docPath', placeholder: '目录路径或文件路径（如 /path/to/docs）',
            style: inputStyle, required: true,
          }),
          h('div', { style: hintStyle },
            '支持目录和多个文件路径；填目录时 Intake 自动扫描。若目录已含 docs/state.md，会提示可直接断点续跑。')),
        // 3. 共用字段
        h('div', { style: { marginBottom: T.space.lg } },
          h('label', { style: labelStyle }, '项目名称 *'),
          h('input', { name: 'name', placeholder: '如 meter-app', style: inputStyle, required: true }),
          h('div', { style: hintStyle }, '校验：非空、不含 /')),
        h('div', { style: { marginBottom: T.space.lg } },
          h('label', { style: labelStyle }, '一句话描述'),
          h('textarea', {
            name: 'description', rows: 2,
            placeholder: '一句话描述项目（步骤 1 初始种子）', style: inputStyle,
          })),
        h('div', { style: { marginBottom: T.space.lg } },
          h('label', { style: labelStyle }, '项目路径/目录 *'),
          h('input', { name: 'cwd', placeholder: '如 /w/meter-app', style: inputStyle, required: true })),
        h('div', { style: { marginBottom: T.space.lg, display: 'flex', gap: T.space.xl } },
          h('div', null,
            h('label', { style: labelStyle }, '交付类型'),
            h('select', { name: 'delivery', defaultValue: 'web', style: { padding: T.space.sm } }, [
              h('option', { value: 'backend' }, '纯后端'),
              h('option', { value: 'web' }, 'Web'),
              h('option', { value: 'app' }, 'App'),
              h('option', { value: 'mixed' }, '混合'),
            ])),
          h('div', null,
            h('label', { style: labelStyle }, '复杂度档位'),
            h('select', { name: 'complexity', defaultValue: 'standard', style: { padding: T.space.sm } }, [
              h('option', { value: 'light' }, '轻量'),
              h('option', { value: 'standard' }, '标准（推荐）'),
              h('option', { value: 'full' }, '完整'),
            ]))),
        // 4. 方法论四组件
        h('div', { style: { marginBottom: T.space.lg } },
          h('label', { style: labelStyle }, '方法论配置'),
          ['memory', 'skills', 'constitution', 'pipeline'].map((k) =>
            h('label', { key: k, style: { marginRight: T.space.lg } }, [
              h('input', { type: 'checkbox', name: k, defaultChecked: true }),
              ` ${k}`,
            ]))),
        // 5. 按钮
        h('div', { style: { display: 'flex', gap: T.space.md, marginTop: T.space.xl } },
          h('button', {
            type: 'submit', disabled: state === 'creating',
            style: {
              padding: `${T.space.sm}px ${T.space.lg}px`, borderRadius: T.radius.md, cursor: 'pointer',
              background: T.color.primary, color: '#fff',
              border: 'none', ...T.font.node,
            },
          }, state === 'creating' ? '创建中…' : 'Generate（新建）'),
          h('button', {
            type: 'button', onClick: () => onCancel?.(),
            style: {
              padding: `${T.space.sm}px ${T.space.lg}px`, borderRadius: T.radius.md, cursor: 'pointer',
              background: T.color.surfaceSecondary, border: `1px solid ${T.color.border}`,
            },
          }, '取消')),
        // 状态提示
        state === 'success' && h('div', { style: { color: T.color.success, marginTop: T.space.sm, ...T.font.caption } }, msg),
        state === 'failed' && h('div', { style: { color: T.color.red, marginTop: T.space.sm, ...T.font.caption } }, msg))
    }

    // === 正式 M4 概览组件契约（T1.4 内联——切片 B：点卡进概览）===

    /** 概览三态（同构 T1.3 listViewState）。 */
    function overviewState(envelope) {
      if (!envelope || envelope.pending) return 'loading'
      if (!envelope.ok) return 'error'
      if (envelope.missing?.length) return 'partial'
      return 'ok'
    }

    /** HERO 数据（当前组/节点/状态三件套）。 */
    function heroFrom(data) {
      const hero = data?.hero
      if (!hero) return null
      return {
        groupId: hero.groupId ?? null,
        groupTitle: hero.groupTitle ?? '—',
        nodeStep: hero.nodeStep,
        nodeTitle: hero.nodeTitle ?? '—',
        state: hero.state ?? 'empty',
        methodologyVersion: hero.methodologyVersion ?? null,
        createdAt: hero.createdAt ?? null,
      }
    }

    /** 项目概览面板（M4 契约——HERO + 5 组流程条 + 详情区容器占位）。 */
    function OverviewPanel({ callHost, project, onBack, navigateToSession }) {
      const [envelope, setEnvelope] = React.useState(null)
      React.useEffect(() => {
        let cancelled = false
        callHost('readProjectView', { projectPath: project.path, currentStep: project.currentStep, createdAt: project.createdAt, mainSessionId: project.mainSessionId })
          .then((r) => {
            if (cancelled) return
            const payload = r?.value ?? r
            if (payload?.ok) setEnvelope(payload)
            else setEnvelope({ ok: false, code: payload?.code ?? payload?.error?.code ?? 'unknown' })
          })
          .catch((e) => {
            if (!cancelled) setEnvelope({ ok: false, code: String(e?.message ?? e) })
          })
      // 9.1：依赖补全——入口切换（L1 收件箱/项目卡）project.currentStep/createdAt
      // 变化时重新取数（HERO 不吃旧值）
      }, [callHost, project.path, project.currentStep, project.createdAt, project.mainSessionId])
      const state = overviewState(envelope)
      // 门禁 hooks（必须在 early-return 之前——hooks 顺序跨渲染一致，
      // 否则 loading→ok 时 hooks 数量变化 → React 抛错 → 白页——切片 C/D 事故）
      const [gates, setGates] = React.useState(null)
      const [gatesError, setGatesError] = React.useState(null)
      // 9.4：readGates 的 missing（门禁文件告警——畸形文件名/解析失败可见归因）
      const [gatesMissing, setGatesMissing] = React.useState([])
      // 8.2 本项目待你决策（过滤 gates 中 passed_with_reestimate/rejected——与 L1 跨项目收件箱同源不同层）
      const [projectPending, setProjectPending] = React.useState([])
      React.useEffect(() => {
        let cancelled = false
        callHost('readGates', { projectPath: project.path })
          .then((r) => {
            if (cancelled) return
            const payload = r?.value ?? r
            if (payload?.ok) {
              setGates(payload.data?.gates ?? [])
              setGatesMissing(payload.missing ?? []) // 9.4：门禁文件告警可见归因
              // 8.2 本项目待你决策：过滤 passed_with_reestimate/rejected（同源不同层）
              setProjectPending((payload.data?.gates ?? []).filter(
                (g) => g.status === 'passed_with_reestimate' || g.status === 'rejected'
              ))
              setGatesError(null)
            } else if (payload?.code === 'not-generated') {
              // not-generated = 门禁还没生成（项目刚起，未过门禁）——不是失败，静默
              setGates([])
              setProjectPending([])
              setGatesError(null)
            } else {
              // 非 not-generated 错误不静默（团队评审）——归因条可见
              setGates([])
              setProjectPending([])
              setGatesError(payload?.code ?? payload?.error?.code ?? 'unknown')
            }
          })
          .catch((e) => { if (!cancelled) { setGates([]); setProjectPending([]); setGatesError(String(e?.message ?? e)) } })
      }, [callHost, project.path])
      // 会话发起状态（两按钮分开 state——团队评审：共享 state 点一个另一个也 disabled）
      const [openState, setOpenState] = React.useState(null) // 打开会话：发起中|已发起|失败
      const [openMsg, setOpenMsg] = React.useState(null)
      const [mainSessionId, setMainSessionId] = React.useState(null) // openMainSession 返回的 sessionId（详情区节点对话跳转用）
      const [gateState, setGateState] = React.useState(null) // 发起裁决：发起中|已发起|失败
      const [gateMsg, setGateMsg] = React.useState(null)
      // selectedStep：点子节点切详情区（回看态）——effectiveStep = selectedStep ?? hero.nodeStep
      // 交互流 v1：点子节点看该步详情 / 「← 返回当前步」回当前步
      // 8.1-B：初始化用 project.selectedStep（收件箱去处理传入）——currentStep（真当前步）
      // 传给 readProjectView（HERO 不被污染）
      const [selectedStep, setSelectedStep] = React.useState(project.selectedStep ?? null)
      // expandedGroup：组折叠——null=默认当前组，点组切换展开（同时只展开一组）
      const [expandedGroup, setExpandedGroup] = React.useState(null)
      // W4：顶部栏一行——[← 项目列表] 按钮 + Meta-Agent · <项目名> 标题
      const topBar = h('div', {
        style: {
          display: 'flex', alignItems: 'center', gap: T.space.md,
          padding: `${T.space.md}px ${T.space.lg}px`,
          borderBottom: `1px solid ${T.color.border}`,
        },
      },
        h('button', {
          onClick: onBack,
          style: {
            padding: `${T.space.xs}px ${T.space.sm}px`, borderRadius: T.radius.sm, cursor: 'pointer',
            background: T.color.surfaceSecondary, border: `1px solid ${T.color.border}`,
            ...T.font.caption, color: T.color.text,
          },
        }, '← 项目列表'),
        h('h2', { style: { margin: 0, ...T.font.title } }, `Meta-Agent · ${project.name}`))
      if (state === 'loading' || envelope === null) {
        return h('div', null, [topBar, h(Skeleton, { rows: 4 })])
      }
      if (state === 'error') {
        return h('div', null, [topBar,
          h('div', { style: { padding: T.space.xxl, textAlign: 'center' } },
            h('h2', { style: T.font.title }, `概览加载失败（${envelope.code}）`),
            h('button', {
              onClick: onBack,
              style: {
                marginTop: T.space.lg, padding: `${T.space.sm}px ${T.space.lg}px`,
                borderRadius: T.radius.md, background: T.color.surfaceSecondary,
                border: `1px solid ${T.color.border}`, cursor: 'pointer', ...T.font.node,
              },
            }, '← 返回项目列表'))])
      }
      const data = envelope.data
      const hero = heroFrom(data)
      const groups = data?.groups ?? []
      const nodes = data?.nodes ?? []
      // 10.2：防御性去重（parser 已拦截——这里只防 UI 画两遍，不掩盖数据源错误）
      const seenSteps = new Set()
      const uniqueNodes = nodes.filter((n) => {
        if (seenSteps.has(n.step)) return false
        seenSteps.add(n.step)
        return true
      })
      const nodesDuplicate = nodes.length > uniqueNodes.length
      // effectiveStep：回看态——selectedStep 优先（点过子节点），否则当前步
      const effectiveStep = selectedStep ?? hero?.nodeStep
      // effectiveExpanded：组折叠——expandedGroup 优先（点过组），否则 selectedStep 所在组 > 当前组
      // 8.1-C：收件箱去处理到 step 5 → 默认展开「设计与架构」组（3–7）——流程条和详情区对得上
      const selectedNodeGroup = groups.find((g) => (g.stages ?? []).includes(effectiveStep))
      const effectiveExpanded = expandedGroup ?? selectedNodeGroup?.id ?? hero?.groupId
      // W3：归因收口——只显示硬错误；not-generated / not-reached 不上顶部
      // （未生成在详情区就地琥珀缺件；未走到/未选择是正常状态）
      const hardMissing = (envelope.missing ?? []).filter(
        (m) => m.code !== 'not-generated' && m.code !== 'not-reached'
      )
      const attribution = hardMissing.length > 0
        ? h('div', {
            // 琥珀稀缺性收口：归因是系统提示，不是等人决策→中性灰
            style: { padding: T.space.sm, ...T.font.caption, color: T.color.muted, background: T.color.surfaceSecondary, borderRadius: T.radius.sm, margin: `${T.space.sm}px ${T.space.md}px` },
          },
          `部分数据不可用：${hardMissing.map((m) => m.field ? `${m.code}(${m.field})` : m.code).join('、')}`)
        : null
      // HERO 卡
      const heroCard = hero && h('div', {
        style: {
          padding: T.space.lg, margin: `${T.space.sm}px ${T.space.md}px`, borderRadius: T.radius.lg,
          background: T.color.surfaceSecondary,
        },
      },
        h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
          h('div', null,
            h('div', { style: { ...T.font.caption, color: T.color.muted } }, hero.groupTitle ?? '—'),
            h('div', { style: { ...T.font.title, display: 'flex', alignItems: 'center' } },
              h(StatusDot, { state: hero.state }),
              `步骤 ${hero.nodeStep ?? '—'} · ${hero.nodeTitle} · `,
              h('span', { style: { color: (STATE_STYLE[hero.state] ?? STATE_STYLE.not_started).color } }, hero.state)),
            hero.methodologyVersion
              ? h('div', { style: { ...T.font.caption, color: T.color.muted, marginTop: T.space.xs } },
                  `方法论 ${hero.methodologyVersion}`)
              : null,
            hero.createdAt
              ? h('div', { style: { ...T.font.caption, color: T.color.muted } }, `创建于 ${hero.createdAt}`)
              : null),
          h('button', {
            onClick: () => {
              // 打开主会话（v2.4——「打开会话」= 跳主会话，不创建、不 followup：
              // 节点 ≠ 会话；主会话恒在；可见反馈）
              setOpenState('查找中'); setOpenMsg(null)
              callHost('openMainSession', { projectPath: project.path, mainSessionId: project.mainSessionId })
                .then((r) => {
                  const payload = r?.value ?? r
                  if (payload?.ok) {
                  // 存储 mainSessionId（详情区节点对话跳转用）
                  setMainSessionId(payload.data.sessionId)
                    // v2.4 真跳转：navigateToSession(sessionId)——prop 传入（apply 作用域
                    // 构造——OverviewPanel 闭包无 ctx，团队评审阻塞级修复）
                    try {
                      navigateToSession?.(payload.data.sessionId)
                      setOpenState('已跳转'); setOpenMsg(`主会话 ${payload.data.sessionId}——已跳转到 DSH 原生会话页`)
                    } catch (e) {
                      setOpenState('已找到'); setOpenMsg(`主会话 ${payload.data.sessionId}——导航失败：${String(e?.message ?? e).slice(0, 60)}（请在侧栏 workspaces/${project.name} 手动找）`)
                    }
                  } else {
                    setOpenState('未找到'); setOpenMsg(payload?.message ?? '主会话未找到')
                  }
                })
                .catch((e) => { setOpenState('未找到'); setOpenMsg(String(e?.message ?? e)) })
            },
              disabled: openState === '查找中',
              style: {
                padding: `${T.space.sm}px ${T.space.lg}px`, borderRadius: T.radius.md, cursor: 'pointer',
                background: T.color.primary, color: '#fff', border: 'none', ...T.font.node,
              },
          }, '打开主会话→'),
          openState && h('div', { style: { fontSize: 12, marginTop: 8,
            color: openState === '未找到' ? T.color.red : T.color.success } }, openMsg)))
      // === 流程条：横向 5 组 + 下方横排子节点条（UI v2.2 §二 L2 线框）===
      const currentGroupId = hero?.groupId ?? null

      // 横向组条（W5）——每组一格，组间连接线
      const groupRow = h('div', {
        style: {
          display: 'flex', alignItems: 'center', gap: 0,
          padding: `${T.space.sm}px ${T.space.lg}px`, overflowX: 'auto',
        },
      }, groups.map((g, i) => {
        const expanded = g.id === effectiveExpanded
        const st = STATE_STYLE[g.state] ?? STATE_STYLE.not_started
        const pctText = g.progress && g.progress.total > 0
          ? `${g.progress.done}/${g.progress.total}` : null
        return h('div', { key: g.id, style: { display: 'flex', alignItems: 'center', flex: 1, minWidth: 0 } },
          // 组卡（横排一格）
          h('div', {
            onClick: () => setExpandedGroup(g.id === effectiveExpanded ? currentGroupId : g.id),
            style: {
              flex: 1, display: 'flex', alignItems: 'center', gap: T.space.xs,
              padding: `${T.space.sm}px ${T.space.md}px`,
              borderRadius: T.radius.md, cursor: 'pointer',
              // 展开组琥珀边框；当前组（未展开）品牌蓝边框——两视觉维度叠加
              border: `1px solid ${expanded ? T.color.amber : g.id === currentGroupId ? T.color.primary : T.color.border}`,
              background: expanded ? T.color.amberBg : T.color.surface,
              minWidth: 0,
            },
          },
            h(StatusDot, { state: g.state }),
            h('span', { style: { ...T.font.node, color: st.color, overflow: 'hidden',
                               textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, g.title),
            pctText && h('span', { style: { ...T.font.data, color: T.color.muted, marginLeft: 'auto' } }, pctText),
          ),
          // 组间连接线（除最后一个）
          i < groups.length - 1 && h('div', {
            style: { width: 12, height: 2, background: T.color.border, flexShrink: 0 },
          }),
        )
      }))

      // 展开组的子节点横排条（W1）
      const expandedGroupData = groups.find((g) => g.id === effectiveExpanded)
      const expandedOwnNodes = expandedGroupData
        ? uniqueNodes.filter((n) => (expandedGroupData.stages ?? []).includes(n.step))
        : []
      const nodeRow = expandedGroupData && h('div', {
        style: {
          display: 'flex', gap: T.space.sm, padding: `0 ${T.space.lg}px ${T.space.sm}px`,
          flexWrap: 'wrap',
        },
      }, expandedOwnNodes.map((n) => {
        const st = STATE_STYLE[n.fiveState] ?? STATE_STYLE.not_started
        const isCurrent = n.step === hero?.nodeStep
        const isSelected = n.step === effectiveStep
        return h('div', {
          key: n.step,
          onClick: () => setSelectedStep(n.step), // 点子节点切详情区（回看态）
          style: {
            display: 'flex', alignItems: 'center', gap: T.space.xs,
            padding: `${T.space.xs}px ${T.space.sm}px`,
            borderRadius: T.radius.pill, cursor: 'pointer',
            // 选中态（琥珀）> 当前步（品牌蓝）
            border: `1px solid ${isSelected ? T.color.amber : isCurrent ? T.color.primary : T.color.border}`,
            background: isSelected ? T.color.amberBg : T.color.surface,
          },
        },
          h(StatusDot, { state: n.fiveState, size: 6 }),
          h('span', { style: { ...T.font.caption, color: st.color } },
            `${n.step} · ${n.title}`),
          n.notApplicableReason && h('span', { style: { ...T.font.caption, color: T.color.muted } },
            `（${n.notApplicableReason}）`),
        )
      }))
      // === 切片 C：详情区三个签名组件（DetailRouter 契约内联——按当前步路由）===

      /** parsePrdGrid（D1–D11 网格，缺项 null 琥珀）。 */
      function parsePrdGrid(text) {
        if (typeof text !== 'string' || text.trim() === '') return null
        const byKey = {}
        for (const line of text.split('\n')) {
          let m = line.match(/^\|\s*(D\d+)\s*[^|]*\|\s*(.*?)\s*\|/)
          if (!m) m = line.match(/^##\s*(D\d+)\b/)
          if (m) byKey[m[1]] = m[2] ?? null
        }
        // 5.1：占位符规范化——「—」/「-」/「N/A」/「TBD」是占位不是内容 → null
        // （UI v2.2：缺件琥珀虚线「未生成」——D5 指标未明确应显示琥珀，不是白卡「—」）
        const isPlaceholder = (s) => !s || /^(—|-|N\/A|TBD|待定|空)$/i.test(String(s).trim())
        return PRD_DIMENSIONS.map((label) => {
          const key = label.split(' ')[0]
          const raw = byKey[key] ?? null
          return { key, label, content: isPlaceholder(raw) ? null : raw }
        })
      }

      /** parseTactical（六件套——按标题行匹配防子串误报）。
       * 8.3：允许编号前缀（## 聚合 / ## 1. 聚合——真实文档常用编号小节）；
       * 契约漂移第 6 例：战术技能产出编号标题，parser 只认无编号。 */
      function parseTactical(text) {
        if (typeof text !== 'string' || text.trim() === '') return null
        const found = new Set()
        for (const line of text.split('\n')) {
          for (const piece of TACTICAL_SIX) {
            // 编号前缀可选：## 聚合 或 ## 1. 聚合 都认
            if (new RegExp(`^##\\s*(?:\\d+\\.\\s*)?${piece}`).test(line)) found.add(piece)
          }
        }
        return TACTICAL_SIX.map((piece) => ({
          piece, present: found.has(piece),
          status: found.has(piece) ? 'done' : 'not-generated',
        }))
      }

      /** parseHygiene（九项总表——短键模糊匹配 + 三态归一：fail 红）。 */
      const HYGIENE_ITEMS = [
        '术语一致性', '事件契约交叉核对+六件套完整性门禁', 'R 回链查表',
        '命令覆盖', '跨上下文引用合规', '冲突标严重级', '待决汇总',
        '证据等级核查', '单一事实来源核查',
      ]
      const HYGIENE_KEY_TO_LABEL = {
        '术语一致性': '术语一致性', '事件契约': '事件契约交叉核对+六件套完整性门禁',
        'R 回链': 'R 回链查表', '命令覆盖': '命令覆盖', '跨上下文': '跨上下文引用合规',
        '冲突': '冲突标严重级', '待决': '待决汇总', '证据等级': '证据等级核查',
        '单一事实': '单一事实来源核查',
      }
      function parseHygiene(text) {
        if (typeof text !== 'string' || text.trim() === '') return null
        const byKey = {}
        for (const line of text.split('\n')) {
          const m = line.match(/^\|\s*(.+?)\s*\|\s*(.+?)\s*\|/)
          if (m) {
            const key = Object.keys(HYGIENE_KEY_TO_LABEL).find((k) =>
              m[1].includes(k) || (m[1].length >= 2 && k.includes(m[1].slice(0, 4))))
            if (key) {
              const raw = m[2]
              byKey[key] = /未通过|不通过|阻断|fail|block/i.test(raw) ? 'fail'
                : /整改|部分|待|partial/i.test(raw) ? 'partial'
                : /通过|pass/i.test(raw) ? 'pass' : 'unknown'
            }
          }
        }
        return HYGIENE_ITEMS.map((item) => {
          const key = Object.keys(HYGIENE_KEY_TO_LABEL).find((k) => HYGIENE_KEY_TO_LABEL[k] === item)
          return { item, status: byKey[key] ?? 'not-generated' }
        })
      }

      const PRD_DIMENSIONS = [
        'D1 产品本质', 'D2 战略', 'D3 用户', 'D4 价值',
        'D5 指标', 'D6 竞品', 'D7 边界', 'D8 非功能',
        'D9 假设', 'D10 MVP', 'D11 约束',
      ]
      const TACTICAL_SIX = ['聚合', '状态机', '表结构', '接口契约', '不变量', '规则回链']

      /** parseIntake（切片 E：0T 接手详情区——阶段映射表解析）。
       * intake-report.md 行格式（SPEC-02 §十一）：
       * | 阶段 | 映射状态 | 质量初评 | 证据引用 | 用户裁决 |
       * 映射状态：可信 / 部分 / 缺失 / 存疑。 */
      function parseIntake(text) {
        if (typeof text !== 'string' || text.trim() === '') return null
        const stages = []
        const stats = { trusted: 0, partial: 0, missing: 0, uncertain: 0 }
        for (const line of text.split('\n')) {
          const m = line.match(/^\|\s*(\d+)\s*\|\s*(可信|部分|缺失|存疑)\s*\|\s*([^|]*)\|\s*([^|]*)\|\s*([^|]*)\|/)
          if (m) {
            const status = m[2]
            stats[status === '可信' ? 'trusted' : status === '部分' ? 'partial' : status === '缺失' ? 'missing' : 'uncertain']++
            stages.push({
              step: Number(m[1]), status,
              quality: m[3].trim(), evidence: m[4].trim(), verdict: m[5].trim(),
            })
          }
        }
        return stages.length ? { stages, stats } : null
      }

      /** 详情区路由（按当前步——PRD=1/战术=5/hygiene=6，其他占位）。 */
      function DetailRouter({ step, node, details, onEnterNodeDialog, onOpenSession }) {
        if (step === 1 && details?.prd) {
          // 未生成（exists:false）→ 琥珀「未生成」——不是「解析失败」（PRD §9 归因）
          if (details.prd.exists === false) {
            return h('div', { style: amberStyle }, 'PRD 未生成（琥珀缺件）')
          }
          const grid = parsePrdGrid(details.prd.text)
          if (!grid) return h('div', { style: amberStyle }, 'PRD 解析失败（畸形内容）')
          // 5.1：3 列网格 + 每格维度状态点（已生成=品牌点 / 缺件=琥珀点）
          return h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: T.space.sm } },
            grid.map((cell) => h('div', {
              key: cell.key,
              style: {
                padding: T.space.sm, borderRadius: T.radius.md, ...T.font.caption,
                border: cell.content ? `1px solid ${T.color.border}` : `1px dashed ${T.color.amber}`,
                background: cell.content ? T.color.surface : T.color.amberBg,
              },
            },
              h('div', { style: { display: 'flex', alignItems: 'center', marginBottom: T.space.xs } },
                h(StatusDot, { state: cell.content ? 'completed' : 'pending' }),
                h('span', { style: T.font.node }, cell.label)),
              cell.content
                ? h('div', null, cell.content)
                : h('div', { style: { color: T.color.amber, ...T.font.caption } }, '未生成'))))
        }
        if (step === 5 && details?.tactical) {
          const contexts = details.tactical.contexts ?? []
          if (!contexts.length) {
            // 未生成（contexts 空 + exists:false）→ 琥珀「未生成」
            if (details.tactical.exists === false) {
              return h('div', { style: amberStyle }, '战术设计未生成（琥珀缺件）')
            }
            return h('div', { style: amberStyle }, '战术设计解析失败（畸形内容）')
          }
          return h('div', null,
            contexts.map((c) => {
              const pieces = parseTactical(c.text)
              if (!pieces) return null
              const done = pieces.filter((p) => p.present).length
              return h('div', { key: c.name, style: { marginBottom: T.space.lg } },
                h('div', { style: { ...T.font.node, marginBottom: T.space.xs } }, `${c.name}（${done}/6）`),
                h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: T.space.sm } },
                  pieces.map((p) => h('div', {
                    style: {
                      padding: T.space.sm, borderRadius: T.radius.md, ...T.font.caption,
                      border: p.present ? `1px solid ${T.color.border}` : `1px dashed ${T.color.amber}`,
                      background: p.present ? T.color.surface : T.color.amberBg,
                    },
                  }, `${p.piece} ${p.present ? '✓' : '◆未生成'}`))))
            }))
        }
        if (step === 6 && details?.hygiene) {
          // 未生成（exists:false）→ 琥珀「未生成」——不是解析失败
          if (details.hygiene.exists === false) {
            return h('div', { style: amberStyle }, 'hygiene 报告未生成（琥珀缺件）')
          }
          const items = parseHygiene(details.hygiene.text)
          if (!items) return h('div', { style: amberStyle }, 'hygiene 报告解析失败（畸形内容）')
          return h('div', null,
            items.map((it, i) => {
              const color = it.status === 'fail' ? T.color.red
                : it.status === 'partial' ? T.color.amber
                : it.status === 'pass' ? T.color.success : T.color.text
              return h('div', {
                key: it.item,
                style: {
                  display: 'flex', justifyContent: 'space-between', padding: `${T.space.xs}px ${T.space.sm}px`,
                  ...T.font.body, borderBottom: `1px solid ${T.color.border}`, color,
                },
              },
                h('span', { style: T.font.body }, `${i + 1}. ${it.item}`),
                h('span', { style: T.font.caption },
                  it.status === 'not-generated' ? '未生成'
                    : it.status === 'fail' ? '阻断'
                    : it.status === 'partial' ? '部分'
                    : it.status === 'pass' ? '通过' : it.status))
            }))
        }
        // 切片 E：0T 接手详情区（SPEC-02 §十一——intake-report.md
        // 阶段映射表：0-14 | 映射状态 | 质量初评 | 证据 | 裁决）
        // **step === 0 限制**（截图实锤）：step 2/3/4/7/8/9 无签名节点
        // 落进此分支会显示 0T 文本——0T 只归 step 0（Fresh 显示「无 0T」，
        // Takeover 显示映射表）；其他步落到底部占位。
        if (step === 0 && details?.intake) {
          if (details.intake.exists === false) {
            return h('div', { style: { marginTop: T.space.md, ...T.font.body, color: T.color.muted } },
              '无 0T 接手记录（Fresh 模式）')
          }
          const intake = parseIntake(details.intake.text)
          if (!intake) {
            return h('div', { style: amberStyle }, '0T 接手映射表解析失败（畸形内容）')
          }
          const s = intake.stats
          const statColor = (n) => n > 0 ? T.color.text : T.color.muted
          // 映射状态中文映射 + token 色（可信=绿/部分=琥珀/缺失=红/存疑=灰）
          const STATUS_COLOR = { 可信: T.color.success, 部分: T.color.amber, 缺失: T.color.red, 存疑: T.color.muted }
          return h('div', { style: { marginTop: T.space.md } },
            // 统计条
            h('div', { style: {
              display: 'flex', gap: T.space.lg, padding: `${T.space.xs}px ${T.space.sm}px`, ...T.font.body,
              background: T.color.surfaceSecondary, borderRadius: T.radius.md, marginBottom: T.space.sm,
            } },
            ['可信', '部分', '缺失', '存疑'].map((label, i) => {
              const key = ['trusted', 'partial', 'missing', 'uncertain'][i]
              const n = s[key]
              return h('div', { key: label, style: { color: statColor(n, key) } },
                `${label} ${n}`)
              }),
            ),
            // 映射表
            intake.stages.map((row) =>
            h('div', {
              key: row.step,
              style: {
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: `${T.space.xs}px ${T.space.sm}px`, ...T.font.body,
                borderBottom: `1px solid ${T.color.border}`,
              },
            },
            h('div', { style: { display: 'flex', gap: T.space.lg, alignItems: 'center' } },
              h('strong', { style: T.font.node }, `步骤 ${row.step}`),
              h('span', { style: { color: STATUS_COLOR[row.status] || T.color.text } }, row.status),
            ),
            h('div', { style: { color: T.color.muted, ...T.font.caption } }, row.quality || '—'),
            h('div', { style: { color: T.color.muted, ...T.font.caption } }, row.evidence || '—'),
            row.verdict ? h('div', { style: { color: T.color.amber, ...T.font.caption } }, row.verdict) : null,
            )
          ))
        }
        // 10.3 执行段详情（step 10–14 真实产物摘要——details.execution；
        // 必须在 runs 分支之前，否则 10/11 命中 runs 显示「尚无 runs 记录」）
        if (step >= 10 && step <= 14 && details?.execution) {
          const ex = details.execution
          const tasks = ex.tasks ?? []
          const review = ex.review ?? { exists: false, text: '' }
          const preStyle = {
            ...T.font.caption, color: T.color.text, whiteSpace: 'pre-wrap',
            maxHeight: 220, overflowY: 'auto', background: T.color.surfaceSecondary,
            padding: T.space.sm, borderRadius: T.radius.md,
          }
          if (step === 10) {
            if (!ex.tasksExists) return h('div', { style: amberStyle }, '执行任务清单未生成（docs/backlog/tasks 缺失）')
            if (!tasks.length) return h('div', { style: amberStyle }, '执行任务清单为空')
            // 10.5：任务会话映射（runs.md story 目录 → 会话 label——有匹配才显示按钮）
            const taskSessions = details.taskSessions ?? { byStory: {} }
            return h('div', null,
              tasks.map((t) => {
                const task = t.task
                const matchedSessions = taskSessions.byStory?.[t.id] ?? []
                return h('div', {
                  key: t.id,
                  style: { padding: T.space.sm, marginBottom: T.space.sm, borderRadius: T.radius.md,
                    border: `1px solid ${T.color.border}`, background: T.color.surface },
                },
                  h('div', { style: T.font.node }, `${t.id}${task?.aggregate ? ` · ${task.aggregate}` : ''}`),
                  task?.feature && h('div', { style: { ...T.font.caption, color: T.color.muted } }, `feature: ${task.feature}`),
                  task?.validation_point && Object.keys(task.validation_point).length > 0 && h('div', { style: { ...T.font.caption, color: T.color.muted } },
                    `验证点: ${task.validation_point.kind ?? '—'} / ${task.validation_point.entry ?? '—'}`),
                  task?.dod?.length > 0 && h('div', { style: { ...T.font.caption, color: T.color.muted } },
                    `DoD: ${task.dod.length} 项`),
                  h('div', { style: { ...T.font.caption, color: t.report.exists ? T.color.success : T.color.amber } },
                    t.report.exists ? 'report.md 已生成' : 'report.md 未生成'),
                  // 10.5：进入任务会话（story ID 匹配才显示——诚实）
                  matchedSessions.length > 0 && h('button', {
                    onClick: () => onOpenSession?.(matchedSessions[0].sessionId),
                    style: {
                      marginTop: T.space.xs, padding: `${T.space.xs}px ${T.space.sm}px`,
                      borderRadius: T.radius.sm, cursor: 'pointer',
                      background: T.color.primary, color: '#fff', border: 'none', ...T.font.caption,
                    },
                  }, `进入任务会话（${matchedSessions[0].label}）`)
                )
              }))
          }
          if (step === 11) {
            if (!review.exists) return h('div', { style: amberStyle }, '质量门禁报告未生成（docs/reviews/ddd-consistency-report.md）')
            // 10.5：DDD 一致性校验会话（label 含「DDD 一致性校验」——unmatched 里找）
            const taskSessions = details.taskSessions ?? { byStory: {}, unmatched: [] }
            const dddSession = (taskSessions.unmatched ?? []).find((s) => /DDD 一致性校验/.test(s.label))
            return h('div', null,
              h('div', { style: { ...T.font.node, marginBottom: T.space.xs } }, 'ddd-consistency-report.md'),
              h('pre', { style: preStyle }, review.text.slice(0, 1600)),
              dddSession && h('button', {
                onClick: () => onOpenSession?.(dddSession.sessionId),
                style: {
                  marginTop: T.space.sm, padding: `${T.space.xs}px ${T.space.sm}px`,
                  borderRadius: T.radius.sm, cursor: 'pointer',
                  background: T.color.primary, color: '#fff', border: 'none', ...T.font.caption,
                },
              }, `进入任务会话（${dddSession.label}）`))
          }
          if (step === 12) {
            const evidence = node?.evidence
            if (!evidence || evidence === '—') return h('div', { style: amberStyle }, '构建部署证据未生成（state.md 证据列为空）')
            return h('div', null,
              h('div', { style: T.font.node }, '构建部署摘要'),
              h('div', { style: { ...T.font.body, color: T.color.text } }, `证据：${evidence}`),
              h('div', { style: { ...T.font.caption, color: T.color.muted, marginTop: T.space.xs } },
                '当前无独立构建产物文件；以 state.md 证据列为准（诚实口径，不假造文件）。'))
          }
          if (step === 13) {
            // 10.6：交付基线口径（PRD §7.2——step 13 产出是交付基线，不是执行任务列表；
            // 不复用 step 10 的 tasks + taskSessions 按钮）
            const breakpoint = node?.breakpoint
            const baseline = details.execution?.baseline ?? { exists: false, files: [] }
            const reportDone = tasks.filter((t) => t.report.exists).length
            return h('div', null,
              breakpoint && h('div', { style: { ...T.font.body, marginBottom: T.space.sm } },
                `当前断点：${breakpoint}`),
              h('div', { style: { ...T.font.node, marginBottom: T.space.xs } }, '交付基线'),
              baseline.exists
                ? (baseline.files.length > 0
                    ? h('div', null, baseline.files.map((f) =>
                      h('div', { key: f.name, style: { ...T.font.body, padding: `${T.space.xs}px 0`,
                        borderBottom: `1px solid ${T.color.border}` } }, f.name)))
                    : h('div', { style: amberStyle }, '交付基线目录为空（docs/baseline/）'))
                : h('div', { style: amberStyle }, '交付基线未生成（docs/baseline/ 缺失）'),
              h('div', { style: { ...T.font.caption, color: T.color.muted, marginTop: T.space.sm } },
                `验收依据：任务报告 ${reportDone}/${tasks.length} 已生成（步骤 10 产出摘要）`))
          }
          if (step === 14) {
            if (node?.fiveState === 'not-started') {
              return h('div', { style: { ...T.font.body, color: T.color.muted } }, '反馈回流未开始（state.md 标记 not-started）。')
            }
            // 10.8：feedback-log.md 回流事件摘要（有数据展示，无则证据路径）
            const feedbackLog = details.execution?.feedbackLog
            if (feedbackLog?.exists && feedbackLog.text) {
              // 表格列（真实契约）：| 时间 | 事件 | 回流类型 | 处置 | 证据 |
              // 只跳过表头行（含全部表头关键词）与分隔行；数据行含「阶段」等词不误杀
              const headers = ['时间', '事件', '回流类型', '处置', '证据']
              const events = []
              for (const line of String(feedbackLog.text).split('\n')) {
                const cells = line.split('|').map((c) => c.trim()).filter((c) => c && !/^[:\-]+$/.test(c))
                if (cells.length < 2) continue
                // 表头行：包含全部表头关键词 → 跳过
                if (headers.every((h) => cells.some((c) => c.includes(h)))) continue
                if (cells.length < 4) continue // 至少 事件/类型/处置
                // cells: [时间, 事件, 回流类型, 处置, 证据]——取 事件/类型/处置
                events.push({ event: cells[1], type: cells[2], action: cells[3] })
                if (events.length >= 3) break
              }
              return h('div', null,
                h('div', { style: { ...T.font.node, marginBottom: T.space.xs } }, '反馈回流记录'),
                events.length
                  ? events.map((e, i) => h('div', {
                      key: i,
                      style: { ...T.font.body, padding: `${T.space.xs}px 0`, borderBottom: `1px solid ${T.color.border}` },
                    }, `${e.event} · ${e.type} · ${e.action}`))
                  : h('div', { style: { ...T.font.body, color: T.color.muted } }, 'feedback-log.md 有内容但未解析出事件行。'))
            }
            return h('div', { style: { ...T.font.body, color: T.color.muted } },
              node?.evidence && node.evidence !== '—' ? `反馈回流证据：${node.evidence}` : '反馈回流记录未生成。')
          }
        }
        // R6 节点对话区（交互流 v1 交互 5——runs.md 参与agent 列：subagent
        // 对话按钮；主会话节点 12/13/14 →「无 subagent——主会话执行」；无 runs
        // →「尚无会话」；降级：按钮 title 提示 subagent 位置——subagent 导航 API
        // 待查（subagent 页是 DSH 原生——在主会话页 subagent 列表））
        if (details?.runs) {
          const runsText = details.runs.text
          const agentForStep = (() => {
            if (!runsText) return null
            for (const line of runsText.split('\n')) {
              // **正则修正**（团队评审 Bug 1）：只跳 1 列（runID），捕获第 3 列
              // （参与agent）。原正则跳了 2 列，捕获到第 4 列（输入引用）。
              // runs.md 行：| 阶段 | runID | 参与agent | 输入引用 | 输出引用 | 耗时 |
              const m = line.match(/^\|\s*(\d+)\s*\|[^|]*\|([^|]*)\|/)
              if (m && Number(m[1]) === step) {
                const agents = m[2].split(/[/,，、\s]+/).map((s) => s.trim()).filter(Boolean)
                if (agents.length) return agents
              }
            }
            return null
          })()
          if (agentForStep) {
            return h('div', { style: { marginTop: T.space.md } },
              agentForStep.map((agent) =>
              h('button', {
                key: agent,
                // **onClick**（团队评审 Bug 2）：跳主会话页 + 提示 subagent 位置
                // subagent 对话页是 DSH 原生（在主会话页 subagent 列表）——
                // 通过 OverviewPanel 的回调跳主会话 + 提示。
                onClick: () => onEnterNodeDialog?.(agent, step),
                title: `subagent「${agent}」的对话页在主会话页 subagent 列表（节点 ${step}）`,
                style: {
                  marginRight: T.space.sm, padding: `${T.space.sm}px ${T.space.md}px`, borderRadius: T.radius.md, cursor: 'pointer',
                  background: T.color.surfaceSecondary, border: `1px solid ${T.color.border}`, ...T.font.body,
                },
              }, `进入节点对话（${agent}）`)))
          }
          if ([12, 13, 14].includes(step)) {
            return h('div', { style: { marginTop: T.space.md, ...T.font.body, color: T.color.muted } },
              '无 subagent——主会话执行（构建部署/交付验收/反馈回流）')
          }
          if (runsText && runsText.trim()) {
            return h('div', { style: { marginTop: T.space.md, ...T.font.body, color: T.color.muted } },
              `步骤 ${step} 尚无 runs 记录（过程线未跑）`)
          }
        }
        return h('div', { style: { color: T.color.muted, padding: T.space.md, ...T.font.body } },
          `节点详情待开发（步骤 ${step}）——占位`)
      }

      const amberStyle = { padding: T.space.md, color: T.color.amber, background: T.color.amberBg, borderRadius: T.radius.md, ...T.font.caption }

      // 详情区容器（切片 C：DetailRouter 按当前步路由——PRD/战术/hygiene）
      // W2：标题用选中节点数据（effectiveStep），不用 hero（当前步）数据
      const selectedNode = uniqueNodes.find((n) => n.step === effectiveStep)
      // 回看态：effectiveStep ≠ hero.nodeStep 时显示「← 返回当前步」
      const detailArea = h('div', {
        style: {
          margin: `${T.space.sm}px ${T.space.md}px`, padding: T.space.lg, borderRadius: T.radius.lg,
          border: `1px solid ${T.color.border}`,
        },
      },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
          h('div', { style: { ...T.font.title, display: 'flex', alignItems: 'center' } },
            effectiveStep != null && h(StatusDot, { state: selectedNode?.fiveState }),
            `步骤 ${effectiveStep ?? '—'} · ${selectedNode?.title ?? '—'} · `,
            h('span', { style: { color: (STATE_STYLE[selectedNode?.fiveState] ?? STATE_STYLE.not_started).color } },
              selectedNode?.fiveState ?? 'empty')),
          effectiveStep !== hero?.nodeStep && h('button', {
            onClick: () => setSelectedStep(null), // 回看态：返回当前步
            style: {
              padding: `${T.space.xs}px ${T.space.sm}px`, borderRadius: T.radius.sm, cursor: 'pointer',
              background: T.color.surfaceSecondary, border: `1px solid ${T.color.border}`,
              ...T.font.caption, color: T.color.muted,
            },
          }, '← 返回当前步')),
        // onEnterNodeDialog：进入节点对话按钮回调——跳主会话 + 提示 subagent 位置
        // （navigateToSession 需要 sessionId——存储 openMainSession 返回的）
        h(DetailRouter, {
          step: effectiveStep,
          node: selectedNode,
          details: data?.details ?? {},
          onOpenSession: (sid) => navigateToSession?.(sid), // 10.5：跳任务会话
          onEnterNodeDialog: (agent, nodeStep) => {
            // mainSessionId 依赖顺序（团队评审 #3）：用户直接点「进入节点对话」
            // （runs 按钮）时 mainSessionId 是 null——先调 openMainSession 拿
            // sessionId 再跳，不依赖「先点打开主会话」。
            const doNavigate = (sid) => {
              if (sid) navigateToSession?.(sid)
              setOpenState('已跳转')
              setOpenMsg(`subagent「${agent}」的对话页在主会话页 subagent 列表（节点 ${nodeStep}）`)
            }
            if (mainSessionId) {
              doNavigate(mainSessionId)
            } else {
              // 没 mainSessionId——先调 openMainSession 拿 sessionId
              setOpenState('查找中'); setOpenMsg(null)
              callHost('openMainSession', { projectPath: project.path, mainSessionId: project.mainSessionId })
                .then((r) => {
                  const payload = r?.value ?? r
                  if (payload?.ok) {
                    setMainSessionId(payload.data.sessionId)
                    doNavigate(payload.data.sessionId)
                  } else {
                    setOpenState('未找到'); setOpenMsg(payload?.message ?? '主会话未找到，请先点「打开主会话」')
                  }
                })
                .catch((e) => { setOpenState('未找到'); setOpenMsg(String(e?.message ?? e)) })
            }
          },
        }))
      // 门禁块（切片 D：T3.2 门禁回显——三态染色 + 待重估项 + 发起裁决会话；
      // 外壳不写 verdict——「发起裁决会话」跳 DSH 原生会话）
      // 8.1-A：门禁用 effectiveStep 匹配（不是 hero.nodeStep——选中子节点时
      // 要显示选中步的门禁）；去掉 gates[0] fallback——匹配不到=无门禁块（诚实）
      const currentGate = gates?.find((g) => String(g.nodeId) === String(effectiveStep ?? '')) ?? null
      // 门禁三态色（F-05-09）：passed=绿 / passed_with_reestimate=琥珀 / rejected=红
      const gateColor = (STATE_STYLE[currentGate?.status] ?? { color: T.color.text }).color
      // 9.1-A：门禁块条件用 currentGate（不是 gates?.length——选中无门禁节点
      // 要隐藏门禁块，不是显示「— 门禁 unknown」）
      const gateBlock = currentGate
        ? h('div', {
            style: {
              margin: `${T.space.sm}px ${T.space.md}px`, padding: T.space.lg, borderRadius: T.radius.lg,
              border: `1px solid ${T.color.border}`,
            },
          },
            h('div', { style: { ...T.font.title, marginBottom: T.space.sm } }, '门禁'),
            h('div', {
              style: {
                display: 'flex', justifyContent: 'space-between', padding: `${T.space.xs}px ${T.space.sm}px`,
                ...T.font.body, color: gateColor,
              },
            },
              h('span', { style: T.font.node }, `${currentGate?.nodeId ?? '—'} 门禁`),
              h('span', { style: T.font.caption },
                currentGate?.status === 'passed' ? '通过'
                  : currentGate?.status === 'passed_with_reestimate' ? '部分通过（待重估）'
                  : currentGate?.status === 'rejected' ? '驳回'
                  : currentGate?.status ?? 'unknown')),
            (currentGate?.reestimate ?? []).length > 0 && h('div', {
              style: { ...T.font.caption, color: T.color.amber, marginTop: T.space.sm },
            },
              `待重估项：${currentGate.reestimate.join('；')}`),
            // 9.4：观察项（passed 时灰字——已通过不是待决策，不染琥珀）
            (currentGate?.candidateItems ?? []).length > 0 && h('div', {
              style: { ...T.font.caption, color: T.color.muted, marginTop: T.space.xs },
            },
              `观察项：${currentGate.candidateItems.join('；')}`),
          h('button', {
            onClick: () => {
                // 9.3 发起裁决——外壳只发起不裁决：向主会话 followup 结构化裁决
                // 请求（agent 用 ask_user_question 弹三态选择，用户选择后 agent 落盘
                // verdict——外壳不写）。回看态（effectiveStep < hero.nodeStep）先确认
                // 下游影响（重裁决触发回滚/产物失效）
                const isReviewingPast = effectiveStep != null && hero?.nodeStep != null &&
                  Number(effectiveStep) < Number(hero.nodeStep)
                if (isReviewingPast && !window.confirm(
                  `项目已推进到步骤 ${hero.nodeStep}。对步骤 ${effectiveStep} 重新裁决可能触发回滚/下游产物失效，确认发起？`
                )) return
                setGateState('准备中'); setGateMsg(null)
                callHost('startGateAdjudication', {
                  projectPath: project.path,
                  mainSessionId: project.mainSessionId,
                  nodeId: effectiveStep,
                  gateStatus: currentGate?.status,
                  gateReason: currentGate?.reason ?? '',
                  reestimateItems: currentGate?.reestimate ?? [],
                  rollbackTo: currentGate?.rollbackTo ?? null,
                }).then((r) => {
                  const payload = r?.value ?? r
                  if (payload?.ok) {
                    // 真跳转（裁决请求已发——agent 在主会话弹 ask_user_question）
                    try {
                      navigateToSession?.(payload.data.sessionId)
                      setGateState('已发送'); setGateMsg(`已向主会话发送裁决请求（步骤 ${effectiveStep} 门禁）`)
                    } catch (e) {
                      setGateState('已发送'); setGateMsg(`已发送裁决请求，但导航失败：${String(e?.message ?? e).slice(0, 60)}`)
                    }
                  } else {
                    setGateState('未发送'); setGateMsg(payload?.message ?? '裁决请求发送失败')
                  }
                }).catch((e) => {
                  setGateState('未发送'); setGateMsg(String(e?.message ?? e))
                })
            },
              // 9.4：发送成功后禁用（防重复 followup）——文案「已发送，等待裁决」
              disabled: gateState === '准备中' || gateState === '已发送',
              style: {
                marginTop: T.space.lg, padding: `${T.space.sm}px ${T.space.lg}px`, borderRadius: T.radius.md, cursor: 'pointer',
                background: T.color.primary, color: '#fff', border: 'none', ...T.font.node,
              },
          }, gateState === '准备中' ? '发送中…'
            : gateState === '已发送' ? '已发送，等待裁决'
            : '发起裁决→'))
        : null

      return h('div', null,
        [topBar, attribution,
          gatesError && h('div', {
            style: { padding: T.space.sm, ...T.font.caption, color: T.color.red, background: T.color.redBg, borderRadius: T.radius.sm, margin: `${T.space.sm}px ${T.space.md}px` },
          }, `门禁读取失败：${String(gatesError).slice(0, 100)}`),
          // 9.4：门禁文件告警（畸形文件名/解析失败——可见归因）
          gatesMissing.length > 0 && h('div', {
            style: { padding: T.space.sm, ...T.font.caption, color: T.color.muted,
              background: T.color.surfaceSecondary, borderRadius: T.radius.sm,
              margin: `${T.space.sm}px ${T.space.md}px` },
          }, `门禁文件告警：${gatesMissing.map((m) => m.field ? `${m.code}(${m.field})` : m.code).join('、')}`),
          // 10.2：state.md 节点重复归因（parser 已拦截——防御性提示修复数据源）
          nodesDuplicate && h('div', {
            style: { padding: T.space.sm, ...T.font.caption, color: T.color.red,
              background: T.color.redBg, borderRadius: T.radius.sm,
              margin: `${T.space.sm}px ${T.space.md}px` },
          }, `state.md 节点重复（步骤 ${[...seenSteps].length} 个唯一 / ${nodes.length} 行）——请修复 docs/state.md，每步必须唯一`),
          heroCard,
          // 8.2 本项目待你决策（同源不同层：L1 跨项目全局 / 概览本项目）
          // 提取为独立变量——隔离渲染错误
          (() => {
            if (!projectPending?.length) return null
            return h('div', {
              style: {
                margin: `${T.space.sm}px ${T.space.md}px`, padding: T.space.md,
                borderRadius: T.radius.md,
                background: T.color.amberBg, border: `1px solid ${T.color.amber}`,
              },
            },
              h('div', { style: { ...T.font.node, color: T.color.amber, marginBottom: T.space.xs } },
                `本项目待你决策 ${projectPending.length}`),
              projectPending.map((g) =>
                h('div', {
                  key: `${g.nodeId}-${g.status}`,
                  style: {
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    padding: `${T.space.xs}px ${T.space.sm}px`, ...T.font.body,
                    borderBottom: `1px solid ${T.color.border}`,
                  },
                },
                h('div', null,
                  h('strong', { style: { marginRight: T.space.xs } }, `${g.nodeId} 门禁`),
                  h('span', { style: { color: g.status === 'rejected' ? T.color.red : T.color.amber } },
                    g.status === 'rejected' ? '驳回' : '部分通过（待重估）'),
                  (g.reestimate ?? []).length > 0 && h('div', {
                    style: { ...T.font.caption, color: T.color.muted, marginTop: T.space.xs },
                  }, `待重估项：${g.reestimate.join('；')}`)),
                  h('button', {
                    onClick: () => setSelectedStep(g.nodeId),
                    style: {
                      padding: `${T.space.xs}px ${T.space.sm}px`, borderRadius: T.radius.sm, cursor: 'pointer',
                      background: T.color.primary, color: '#fff', border: 'none', ...T.font.caption,
                    },
                  }, '查看')))
            )
          })(),
          groupRow, // 横向 5 组流程条
          nodeRow, // 展开组子节点横排条
          detailArea, gateBlock])
    }

    /** 主面板（R1——视图三态：list | create | overview；L1 项目列表结构：
     * 顶部栏（标题 + 「+ 新建项目」按钮）→ 统计带 → 项目卡列表——**默认视图无表单**；
     * 点「+ 新建项目」→ 表单视图（顶部栏变「返回项目列表」）；点卡 → 概览）。 */
    function MainPanel({ callHost, navigateToSession }) {
      const [refreshKey, setRefreshKey] = React.useState(0)
      const [view, setView] = React.useState({ mode: 'list', project: null }) // list | create | overview

      // 概览视图（点卡进——退路形态）
      if (view.mode === 'overview' && view.project) {
        return h(OverviewPanel, {
          callHost,
          project: view.project,
          navigateToSession,
          onBack: () => setView({ mode: 'list', project: null }),
        })
      }

      // 新建表单视图（点「+ 新建项目」进——表单独立视图，不和列表同时渲染）
      if (view.mode === 'create') {
        return h('div', null,
          // 顶部栏：标题 + 返回
          h('div', {
            style: {
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: `${T.space.md}px ${T.space.lg}px`, borderBottom: `1px solid ${T.color.border}`,
            },
          },
          h('h2', { style: { margin: 0, ...T.font.title } }, 'Meta-Agent'),
          h('button', {
            onClick: () => setView({ mode: 'list', project: null }),
            style: {
              padding: `${T.space.sm}px ${T.space.lg}px`, borderRadius: T.radius.md, cursor: 'pointer',
              background: T.color.surfaceSecondary, border: `1px solid ${T.color.border}`,
            },
          }, '← 返回项目列表')),
          h(CreateProjectForm, {
            callHost,
            navigateToSession,
            onCreated: () => {
              setRefreshKey((k) => k + 1)
              setView({ mode: 'list', project: null }) // 成功后回列表
            },
            onCancel: () => setView({ mode: 'list', project: null }), // 取消回列表
          }))
      }

      // 项目列表视图（默认）——L1 结构：顶部栏（标题 + 「+ 新建项目」按钮）
      return h('div', null,
        // 顶部栏
        h('div', {
          style: {
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: `${T.space.md}px ${T.space.lg}px`, borderBottom: `1px solid ${T.color.border}`,
          },
        },
          h('h2', { style: { margin: 0, ...T.font.title } }, 'Meta-Agent'),
          h('button', {
            onClick: () => setView({ mode: 'create', project: null }),
            style: {
              padding: `${T.space.sm}px ${T.space.lg}px`, borderRadius: T.radius.md, cursor: 'pointer',
              background: T.color.primary, color: '#fff',
              border: 'none', ...T.font.node,
            },
          }, '+ 新建项目')),
        // 项目卡列表（默认视图——无表单）
        h(ProjectListPanel, {
          callHost, refreshKey,
          onSelect: (project) => setView({ mode: 'overview', project }),
        }))
    }

    return {
      inject: ['slots', 'connection', 'uiWorkspace'], // uiWorkspace：Client 导航
      // （ctx.uiWorkspace.openSession(sessionId)——DSH 原生会话页跳转）
      apply(ctx) {
        // Host RPC 调用器（ctx.connection.rpc——meta-agent-min 同款通道）。
        // gateway 约定：args = 具名参数对象——createProject(input) 的 wire
        // 参数是 { input: {...} }（不是裸 args）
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
        }, () => {
          // navigateToSession：ctx.uiWorkspace.openSession（apply 作用域可用——OverviewPanel
          // 闭包无 ctx——prop 传下去，团队评审阻塞级修复）
          const navigateToSession = (sessionId) => ctx.uiWorkspace?.openSession(sessionId)
          return h(MainPanel, { callHost, navigateToSession })
        }))
      },
    }
  },
})
