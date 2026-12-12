/**
 * meta-agent-shell v4 — 页面流架构(PRD §7.1 规格,owner 定调)。
 * 页面 1 项目列表(空态+项目卡) / 页面 2 新建一屏表单(Generate→session.create+轮询跳转)
 * / 页面 3 项目概览(HERO+步进条+文件清单+配置确认)。
 * 数据:workspaces.jsonl 注册表 + 各项目 docs/state.md + scaffold-manifest.md(只读)。
 * 色彩语义:●品牌 ◆琥珀 ■红 ○灰。
 */
window.__ModuleLoader__.load({
  id: '@local/meta-agent-shell',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useMemo } = React

    const NS = 'meta-agent-shell'
    const REGISTRY_PATH = '/mnt/ai-storage/dsh/state/superagent/workspaces.jsonl'
    const STEPS = ['Bootstrap', 'PRD 收敛', 'UI 原型', '事件风暴', '战略 DDD', '战术 DDD', '上下文治理', '架构 Backbone', 'Task Packaging', '切片', '执行', '质量门禁', '构建部署', '交付验收']

    const zh = {
      'shell.title': 'Meta-Agent',
      'new.project': '新建项目',
      'empty': '还没有项目。点击右上角「新建项目」开始。',
      'new.title': '新建项目',
      'new.back': '返回',
      'f.name': '项目名称', 'f.desc': '一句话描述(原始想法)',
      'f.delivery': '交付类型', 'f.delivery.web': 'Web 前后端', 'f.delivery.backend': '纯后端', 'f.delivery.app': 'App', 'f.delivery.mixed': '混合',
      'f.complexity': '复杂度档位', 'f.complexity.light': '轻量', 'f.complexity.std': '标准', 'f.complexity.full': '完整',
      'f.complexity.hint': '根据描述推荐「标准」,可手动改',
      'f.cfg': '方法论配置(默认全选,可取消)',
      'cfg.memory': '记忆机制:L0/L1/L2+DECISIONS', 'cfg.skills': '技能集:6 个方法论技能',
      'cfg.redlines': '宪法红线:通用四条', 'cfg.pipeline': 'PIPELINE:14 步标准流',
      'f.cwd': '工作目录(只读)',
      'gen.create': 'Generate', 'gen.creating': '正在创建项目…(会话打开,agent 执行 bootstrap)',
      'ov.title': '项目概览', 'ov.hero': '当前步骤', 'ov.files': '已创建的文件', 'ov.cfg': '配置确认',
      'ov.skip': '跳过(用户取消)', 'ov.openSession': '打开会话',
      'loading': '读取中…', 'failed': '读取失败',
    }
    const en = {
      'shell.title': 'Meta-Agent',
      'new.project': 'New Project',
      'empty': 'No projects yet. Click "New Project" to start.',
      'new.title': 'New Project', 'new.back': 'Back',
      'f.name': 'Project name', 'f.desc': 'One-line idea',
      'f.delivery': 'Delivery type', 'f.delivery.web': 'Web front+back', 'f.delivery.backend': 'Backend only', 'f.delivery.app': 'App', 'f.delivery.mixed': 'Mixed',
      'f.complexity': 'Complexity', 'f.complexity.light': 'Light', 'f.complexity.std': 'Standard', 'f.complexity.full': 'Full',
      'f.complexity.hint': 'Recommends "Standard" for this description; adjustable',
      'f.cfg': 'Methodology config (all selected by default)',
      'cfg.memory': 'Memory: L0/L1/L2 + DECISIONS', 'cfg.skills': 'Skills: 6 methodology skills',
      'cfg.redlines': 'Red lines: four universal', 'cfg.pipeline': 'PIPELINE: 14-step standard',
      'f.cwd': 'Working directory (read-only)',
      'gen.create': 'Generate', 'gen.creating': 'Creating project… (session opens, agent runs bootstrap)',
      'ov.title': 'Project Overview', 'ov.hero': 'Current step', 'ov.files': 'Created files', 'ov.cfg': 'Config confirmed',
      'ov.skip': 'Skipped (user unchecked)', 'ov.openSession': 'Open session',
      'loading': 'Loading…', 'failed': 'Read failed',
    }

    function format(tpl, params) {
      if (params === undefined) return tpl
      return tpl.replace(/\{(\w+)\}/g, (m, n) => Object.prototype.hasOwnProperty.call(params, n) ? String(params[n]) : m)
    }
    function bindLocale(bind) { return (key, params) => format(bind(key), params) }
    function splitRow(line) {
      return line.trim().replace(/^\|/, '').replace(/\|\s*$/, '').split('|').map((c) => c.trim())
    }
    function parseMdTable(lines) {
      const start = lines.findIndex((l) => l.trim().startsWith('|'))
      if (start === -1) return null
      const header = splitRow(lines[start])
      const rows = []
      for (let i = start + 2; i < lines.length; i++) {
        if (!lines[i].trim().startsWith('|')) break
        rows.push(splitRow(lines[i]))
      }
      return rows.length ? { header, rows } : null
    }
    async function readTextFile(remote, sessionId, path, signal) {
      const parts = []
      let offset = 1
      for (;;) {
        const res = await remote.workspaceFiles.read(sessionId, path, { offset }, signal)
        if (!res || res.ok !== true) return { ok: false }
        parts.push(res.value.text)
        if (res.value.eof) return { ok: true, text: parts.join('\n') }
        if (res.value.lines <= 0) return { ok: false }
        offset += res.value.lines
      }
    }

    // 目录列举(workspaceFiles.list,已验证)
    async function listDir(remote, sessionId, dir, signal) {
      const res = await remote.workspaceFiles.list(sessionId, dir, signal)
      if (!res || res.ok !== true) return []
      const entries = (res.value && (res.value.entries || res.value.files)) || []
      return entries.map((e) => (typeof e === 'string' ? e : e.name || e.path)).filter(Boolean)
    }

    const T = (n) => `var(${n})`
    const pageStyle = { height: '100%', overflowY: 'auto', padding: '20px 24px', background: T('--dsw-alias-bg-base'), color: T('--dsw-alias-label-secondary'), fontSize: '13px', lineHeight: 1.6, display: 'flex', flexDirection: 'column', gap: '14px' }
    const cardStyle = { background: T('--dsw-alias-card-fill'), border: `1px solid ${T('--dsw-alias-border-l')}`, borderRadius: '10px', padding: '14px 16px' }
    const headingStyle = { color: T('--dsw-alias-label-primary'), fontWeight: 600, fontSize: '16px' }
    const subStyle = { color: T('--dsw-alias-label-tertiary'), fontSize: '12px' }
    const monoStyle = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '12px' }
    const inputStyle = { flex: 1, background: T('--dsw-alias-bg-base'), border: `1px solid ${T('--dsw-alias-border-l')}`, borderRadius: '6px', color: T('--dsw-alias-label-primary'), padding: '6px 8px', fontSize: '12px' }
    const primaryBtn = { background: T('--dsw-alias-brand-primary'), color: T('--dsw-alias-bg-base'), border: 'none', borderRadius: '6px', padding: '6px 14px', fontSize: '12px', cursor: 'pointer' }

    function PanelIcon() {
      return h('svg', { width: 20, height: 20, viewBox: '0 0 36 36', fill: 'none', 'aria-hidden': true, style: { display: 'block' } }, [
        h('rect', { key: 'f', x: 4, y: 4, width: 28, height: 28, rx: 7, stroke: 'currentColor', strokeWidth: 2 }),
        h('rect', { key: 'b1', x: 10, y: 11, width: 9, height: 3, rx: 1.5, fill: 'currentColor' }),
        h('rect', { key: 'b2', x: 10, y: 17, width: 15, height: 3, rx: 1.5, fill: 'currentColor', opacity: 0.75 }),
        h('rect', { key: 'b3', x: 10, y: 23, width: 6, height: 3, rx: 1.5, fill: 'currentColor', opacity: 0.5 }),
      ])
    }

    // ---- 页面 2:新建一屏表单 ----
    function NewProjectPage(props) {
      const t = props.t
      const [name, setName] = useState('')
      const [desc, setDesc] = useState('')
      const [delivery, setDelivery] = useState('web')
      const [complexity, setComplexity] = useState('std')
      const [cfg, setCfg] = useState({ memory: true, skills: true, redlines: true, pipeline: true })
      const [creating, setCreating] = useState(false)
      const [done, setDone] = useState(false)
      const toggle = (k) => setCfg({ ...cfg, [k]: !cfg[k] })
      const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))])

      const submit = async () => {
        if (!name.trim()) return
        setCreating(true)
        const lines = [
          `在 ${props.workspaceRoot || '<workspace 根>'} 新建项目「${name}」并执行 Bootstrap(步骤 0)。`,
          `一句话描述(步骤 1 种子): ${desc || '(无)'}`,
          `交付类型: ${t('f.delivery.' + delivery)};复杂度: ${t('f.complexity.' + complexity)}`,
          `方法论配置(用户已确认): 记忆机制=${cfg.memory ? '✓' : '✗'} 技能集=${cfg.skills ? '✓' : '✗'} 宪法=${cfg.redlines ? '✓' : '✗'} PIPELINE=${cfg.pipeline ? '✓' : '✗'}`,
          `创建 workspace 文件夹 + docs 骨架 + state.md(含 bootstrapConfig) + scaffold-manifest;完成后登记注册表。`,
        ]
        try {
          const sessApi = (props.remote && props.remote.session) || props.sessions
          if (!sessApi || typeof sessApi.create !== 'function') throw new Error('no-session-api')
          // 关键:cwd=workspace 根,agent 在该根下建项目文件夹
          const res = await withTimeout(sessApi.create({ cwd: props.workspaceRoot || undefined }), 8000)
          const sid = (res && res.sessionId) || ''
          if (!sid) throw new Error('no-session-id')
          if (typeof sessApi.prompt === 'function') await withTimeout(sessApi.prompt(sid, lines.join('\n')), 8000)
          setDone(true)
          // 轮询:state.md 出现后自动跳项目概览(DoD ③)
          const tick = setInterval(async () => {
            try {
              const st = await readTextFile(props.remote, sid, `${props.workspaceRoot}/${name}/docs/state.md`)
              if (st.ok) {
                clearInterval(tick)
                props.onProjectReady && props.onProjectReady({ name, path: `${props.workspaceRoot}/${name}`, sessionId: sid })
              }
            } catch (e) { /* 重试 */ }
          }, 3000)
          setTimeout(() => clearInterval(tick), 120000)
        } catch (e) {
          setCreating(false)
          setCopyFallback(lines.join('\n'))
        }
      }
      const [copyFallback, setCopyFallback] = useState('')

      return h('div', { style: { ...pageStyle, maxWidth: '640px' } }, [
        h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center' } }, [
          h('button', { style: { ...primaryBtn, opacity: 0.6 }, onClick: () => props.onBack() }, t('new.back')),
          h('div', { style: headingStyle }, t('new.title')),
        ]),
        h('div', { style: cardStyle, display: 'flex', flexDirection: 'column', gap: 8 }, [
          h('label', { style: { display: 'flex', flexDirection: 'column', gap: 4 } }, [
            h('span', { style: subStyle }, t('f.name') + ' *'),
            h('input', { style: inputStyle, value: name, onChange: (e) => setName(e.target.value) }),
          ]),
          h('label', { style: { display: 'flex', flexDirection: 'column', gap: 4 } }, [
            h('span', { style: subStyle }, t('f.desc')),
            h('textarea', { style: { ...inputStyle, minHeight: 60, resize: 'vertical' }, value: desc, onChange: (e) => setDesc(e.target.value) }),
          ]),
        ]),
        h('div', { style: cardStyle, display: 'flex', flexDirection: 'column', gap: 8 }, [
          h('div', { style: subStyle }, t('f.delivery')),
          h('div', { style: { display: 'flex', gap: 12 } },
            [['web', 'f.delivery.web'], ['backend', 'f.delivery.backend'], ['app', 'f.delivery.app'], ['mixed', 'f.delivery.mixed']].map(([v, lk]) =>
              h('label', { key: v, style: { display: 'flex', gap: 4, alignItems: 'center', fontSize: '12px' } }, [
                  h('input', { type: 'radio', name: 'delivery', checked: delivery === v, onChange: () => setDelivery(v) }),
                  h('span', null, t(lk)),
                ]))),
          h('div', { style: subStyle }, t('f.complexity')),
          h('div', { style: { display: 'flex', gap: 12 } },
            [['light', 'f.complexity.light'], ['std', 'f.complexity.std'], ['full', 'f.complexity.full']].map(([v, lk]) =>
              h('label', { key: v, style: { display: 'flex', gap: 4, alignItems: 'center', fontSize: '12px' } }, [
                  h('input', { type: 'radio', name: 'complexity', checked: complexity === v, onChange: () => setComplexity(v) }),
                  h('span', null, t(lk)),
                ]))),
          h('div', { style: subStyle }, t('f.complexity.hint')),
        ]),
        h('div', { style: cardStyle, display: 'flex', flexDirection: 'column', gap: 6 }, [
          h('div', { style: subStyle }, t('f.cfg')),
          h('label', { style: { display: 'flex', gap: 6, alignItems: 'center', fontSize: '12px' } }, [
            h('input', { type: 'checkbox', checked: cfg.memory, onChange: () => toggle('memory') }), h('span', null, t('cfg.memory'))]),
          h('label', { style: { display: 'flex', gap: 6, alignItems: 'center', fontSize: '12px' } }, [
            h('input', { type: 'checkbox', checked: cfg.skills, onChange: () => toggle('skills') }), h('span', null, t('cfg.skills'))]),
          h('label', { style: { display: 'flex', gap: 6, alignItems: 'center', fontSize: '12px' } }, [
            h('input', { type: 'checkbox', checked: cfg.redlines, onChange: () => toggle('redlines') }), h('span', null, t('cfg.redlines'))]),
          h('label', { style: { display: 'flex', gap: 6, alignItems: 'center', fontSize: '12px' } }, [
            h('input', { type: 'checkbox', checked: cfg.pipeline, onChange: () => toggle('pipeline') }), h('span', null, t('cfg.pipeline'))]),
        ]),
        h('div', { style: subStyle }, `${t('f.cwd')}: ${props.workspaceRoot || '—'}`),
        creating
          ? h('div', { style: { color: T('--dsw-alias-brand-primary'), fontWeight: 600 } }, t('gen.creating'))
          : done ? h('div', { style: { color: T('--dsw-alias-brand-primary'), fontWeight: 600 } }, '✓ ' + t('gen.creating').replace('…', '——会自动跳转到项目概览'))
            : copyFallback ? h('div', { style: cardStyle }, [
                h('div', { style: subStyle }, '直连失败——复制以下指令到新会话执行:'),
                h('pre', { style: { ...monoStyle, whiteSpace: 'pre-wrap' } }, copyFallback),
              ]) : null,
        h('div', { style: { display: 'flex', justifyContent: 'flex-end' } },
          h('button', { style: primaryBtn, onClick: submit, disabled: creating || !!name === false }, t('gen.create'))),
      ])
    }

    // ---- 页面 3:项目概览(HERO+步进条+文件清单+配置确认)----
    // 步骤详情分发(任务 1):按 currentStep 分发,步骤 1 完整实现,其余占位
    function StepDetail(props) {
      const [complexity, setComplexity] = useState(null)
      const [prd, setPrd] = useState(null)
      const [gates, setGates] = useState([])
      const [status, setStatus] = useState('loading')
      const [showPreview, setShowPreview] = useState(false)
      const step = props.currentStep
      useEffect(() => {
        let alive = true
        const ctrl = new AbortController()
        const base = props.project.path.replace(/\/+$/, '')
        ;(async () => {
          try {
            // 1) 复杂度路由
            const cr = await readTextFile(props.remote, props.sessionId, `${base}/docs/complexity-route.json`, ctrl.signal)
            if (cr.ok) { try { setComplexity(JSON.parse(cr.text)) } catch (e) {} }
            // 2) PRD 产出:docs/prd/ 最新版本
            const prdList = await listDir(props.remote, props.sessionId, `${base}/docs/prd`, ctrl.signal)
            const md = prdList.filter((f) => f.endsWith('.md')).sort().reverse()[0]
            if (md) {
              const prdText = await readTextFile(props.remote, props.sessionId, `${base}/docs/prd/${md}`, ctrl.signal)
              if (prdText.ok) setPrd({ fileName: md, content: prdText.text })
            }
            // 3) 门禁决策:docs/gates/ 按 step 过滤
            const gateFiles = await listDir(props.remote, props.sessionId, `${base}/docs/gates`, ctrl.signal)
            const parsed = []
            for (const f of gateFiles.filter((x) => x.endsWith('.json'))) {
              const gt = await readTextFile(props.remote, props.sessionId, `${base}/docs/gates/${f}`, ctrl.signal)
              if (gt.ok) { try { parsed.push(JSON.parse(gt.text)) } catch (e) {} }
            }
            parsed.sort((a, b) => (b.decidedAt || '').localeCompare(a.decidedAt || ''))
            setGates(parsed.filter((g) => g.step === step))
            setStatus('ready')
          } catch (e) { if (alive) setStatus('failed') }
        })()
        return () => { alive = false; ctrl.abort() }
      }, [props.project.path, props.sessionId, step])

      if (step !== 1) {
        return h('div', { style: cardStyle }, [
          h('div', { style: { ...subStyle, fontWeight: 600 } }, `步骤 ${step}`),
          h('div', { style: subStyle, marginTop: 4 }, '该步骤详情尚未实现(步骤 1 已完整支持)'),
        ])
      }
      if (status === 'loading') return h('div', { style: cardStyle }, [h('div', { style: subStyle }, '读取步骤产出…')])
      if (status === 'failed') return h('div', { style: cardStyle }, [h('div', { style: subStyle }, '读取步骤产出失败')])

      const latestGate = gates[0] || null
      const verdictStyle = (v) => {
        if (v === 'passed') return { color: T('--dsw-alias-brand-primary'), fontWeight: 600 }
        if (v === 'passed_with_reestimate') return { color: 'var(--dsw-alias-warning, #f59e0b)', fontWeight: 600 }
        if (v === 'rejected') return { color: 'var(--dsw-alias-state-error-primary, #e5484d)', fontWeight: 600 }
        return {}
      }
      const complexityLabel = (l) => ({ light: '轻量', standard: '标准', full: '完整' })[l] || l || '—'

      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } }, [
        // HERO(步骤详情)
        h('div', { style: { ...cardStyle, borderLeft: `3px solid ${T('--dsw-alias-brand-primary')}` } }, [
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, [
            h('div', { style: { color: T('--dsw-alias-label-primary'), fontWeight: 600 } }, `步骤 1 · PRD 收敛 · 进行中`),
            h('button', { style: { ...primaryBtn, alignSelf: 'center' }, onClick: () => props.onOpenSession && props.onOpenSession() }, '进入会话 →'),
          ]),
          h('div', { style: { ...subStyle, marginTop: 8 } },
            `复杂度:${complexity ? complexityLabel(complexity.level) : '未判定'} · PRD:${prd ? prd.fileName : '尚无产出'} · 门禁:${latestGate ? latestGate.verdict : '未决策'}`),
        ]),
        // 两栏:复杂度 + PRD
        h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 } }, [
          h('div', { style: cardStyle }, [
            h('div', { style: subStyle }, '复杂度档位'),
            h('div', { style: { marginTop: 8, display: 'flex', alignItems: 'center', gap: 8 } }, [
              complexity ? h('span', { style: { padding: '2px 10px', borderRadius: '999px', background: T('--dsw-alias-brand-primary'), color: T('--dsw-alias-bg-base'), fontSize: '12px', fontWeight: 600 } }, complexityLabel(complexity.level)) : h('span', { style: subStyle }, '尚未判定——会话中 agent 给出建议'),
              complexity && complexity.overridden ? h('span', { style: subStyle }, '(用户已推翻)') : null,
            ]),
            complexity ? h('div', { style: { ...subStyle, marginTop: 10 } }, `建议理由:${complexity.reason || '—'}`) : null,
          ]),
          h('div', { style: cardStyle }, [
            h('div', { style: subStyle }, 'PRD 产出'),
            prd
              ? [h('div', { style: { ...monoStyle, marginTop: 8, color: T('--dsw-alias-label-primary') } }, `📄 ${prd.fileName}`),
                 h('button', { key: 'pv', style: { ...primaryBtn, marginTop: 10 }, onClick: () => setShowPreview((v) => !v) }, showPreview ? '收起预览' : '预览')]
              : [h('div', { style: { ...subStyle, marginTop: 8 } }, '尚无 PRD 产出——会话中访谈完成后写盘')],
          ]),
        ]),
        // PRD 预览区
        showPreview && prd ? h('div', { style: cardStyle }, [
          h('div', { style: subStyle }, `预览:${prd.fileName}`),
          h('pre', { style: { ...monoStyle, marginTop: 8, maxHeight: 280, overflowY: 'auto', whiteSpace: 'pre-wrap', background: T('--dsw-alias-bg-base'), padding: 10, borderRadius: 6, border: `1px solid ${T('--dsw-alias-border-l')}` } },
            prd.content.split('\n').slice(0, 60).join('\n') + (prd.content.split('\n').length > 60 ? '\n…' : '')),
        ]) : null,
        // 门禁决策
        h('div', { style: cardStyle }, [
          h('div', { style: subStyle }, 'PRD 基线门禁'),
          latestGate ? h('div', { style: { marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 } }, [
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } }, [
              h('span', { style: { width: 8, height: 8, borderRadius: 4, background: verdictStyle(latestGate.verdict).color || T('--dsw-alias-label-primary') } }),
              h('span', { style: verdictStyle(latestGate.verdict) }, latestGate.verdict),
              h('span', { style: subStyle }, `· ${latestGate.decidedAt || ''}`),
            ]),
            latestGate.verdict === 'passed_with_reestimate' && latestGate.reestimateItems && latestGate.reestimateItems.length
              ? h('div', { style: { ...subStyle } }, `待重估项:${latestGate.reestimateItems.join(' · ')}`)
              : null,
            latestGate.verdict === 'rejected'
              ? h('div', { style: { ...subStyle } }, `回退至步骤 ${latestGate.rollbackTo ?? '—'}${latestGate.reason ? `,理由:${latestGate.reason}` : ''}`)
              : null,
          ]) : h('div', { style: { ...subStyle, marginTop: 8 } }, '尚未做门禁决策——会话中完成访谈后 agent 发起三态决策'),
        ]),
      ])
    }

    function ProjectOverviewPage(props) {
      const t = props.t
      const [stateRows, setStateRows] = useState(null)
      const [manifest, setManifest] = useState(null)
      const [status, setStatus] = useState('loading')
      useEffect(() => {
        let alive = true
        const ctrl = new AbortController()
        const base = props.project.path.replace(/\/+$/, '')
        Promise.all([
          readTextFile(props.remote, props.sessionId, `${base}/docs/state.md`, ctrl.signal),
          readTextFile(props.remote, props.sessionId, `${base}/docs/scaffold-manifest.md`, ctrl.signal),
        ]).then(([st, man]) => {
          if (!alive) return
          if (st.ok) {
            const tbl = parseMdTable(st.text.split('\n'))
            if (tbl) setStateRows(tbl.rows)
          }
          if (man.ok) setManifest(man.text)
          setStatus('ready')
        }).catch(() => { if (alive) setStatus('failed') })
        return () => { alive = false; ctrl.abort() }
      }, [props.project.path])

      if (status === 'loading') return h('div', { style: pageStyle }, t('loading'))
      if (status === 'failed') return h('div', { style: pageStyle }, t('failed'))

      const current = stateRows && stateRows.find((r) => /进行|In progress|in_progress/.test(r[1] || ''))
      const files = manifest ? manifest.split('\n').filter((l) => /docs\//.test(l) && l.trim().startsWith('|')).length : 0
      const currentStep = current ? (current[0].includes('Bootstrap') ? 0 : current[0].includes('PRD') ? 1 : 2) : 0

      return h('div', { style: pageStyle }, [
        h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center' } }, [
          h('button', { style: { ...primaryBtn, opacity: 0.6 }, onClick: () => props.onBack() }, '← ' + t('shell.title')),
          h('div', { style: headingStyle }, props.project.name),
        ]),
        // 步骤详情(任务 1+4:按 currentStep 分发)
        h(StepDetail, { t: props.t, remote: props.remote, sessionId: props.sessionId, project: props.project, currentStep, onOpenSession: props.onOpenSession }),
        // 步进条
        h('div', { style: cardStyle }, [
          h('div', { style: subStyle, marginBottom: 6 }, '流程'),
          h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 4 } },
            STEPS.map((s, i) => h('span', {
              key: s,
              style: {
                padding: '2px 8px', borderRadius: '999px', fontSize: '11px',
                background: current && current[0].includes(s.slice(0, 3)) ? T('--dsw-alias-card-fill') : 'transparent',
                border: `1px solid ${current && current[0].includes(s.slice(0, 3)) ? T('--dsw-alias-brand-primary') : T('--dsw-alias-border-l')}`,
                color: current && current[0].includes(s.slice(0, 3)) ? T('--dsw-alias-brand-primary') : T('--dsw-alias-label-tertiary'),
                fontWeight: current && current[0].includes(s.slice(0, 3)) ? 600 : 400,
              },
            }, `${i}${s}`))),
        ]),
        // 文件清单 + 配置确认
        h('div', { style: { display: 'flex', gap: 14 } }, [
          h('div', { style: { ...cardStyle, flex: 1 } }, [
            h('div', { style: subStyle }, `${t('ov.files')} (${files})`),
            manifest ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2 } },
              manifest.split('\n').filter((l) => /docs\//.test(l) && l.trim().startsWith('|')).slice(0, 10).map((l, i) =>
                h('div', { key: i, style: monoStyle }, splitRow(l)[0]))) : null,
          ]),
          h('div', { style: { ...cardStyle, flex: 1 } }, [
            h('div', { style: subStyle }, t('ov.cfg')),
            h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
              [['memory', '记忆机制'], ['skills', '技能集'], ['redlines', '宪法'], ['pipeline', 'PIPELINE']].map(([k, label]) =>
                h('div', { key: k, style: { fontSize: '12px' } }, [
                  h('span', { style: { color: T('--dsw-alias-brand-primary') } }, '✓ '),
                  h('span', null, label),
                ]))),
          ]),
        ]),
      ])
    }

    // ---- 外壳主页:页面路由(列表/新建/概览)----
    function ShellPage(props) {
      const t = props.t
      const [view, setView] = useState('list')
      const [project, setProject] = useState(null)
      const [projects, setProjects] = useState(null)
      const [status, setStatus] = useState('loading')
      const [regErr, setRegErr] = useState('')

      useEffect(() => {
        let alive = true
        const rows = props.listSessions()
        if (!rows.length) { setStatus('noSession'); return () => {} }
        const sid = rows[0].id
        const ctrl = new AbortController()
        ;(async () => {
          try {
            // 注册表:多会话兜底
            let reg = []
            let regErr = ''
            for (const trySid of [sid, ...rows.map((r) => r.id).filter((id) => id !== sid)]) {
              const rr = await readTextFile(props.remote, trySid, REGISTRY_PATH, ctrl.signal)
              if (rr.ok) {
                reg = rr.text.split('\n').filter((l) => l.trim())
                  .map((l) => { try { return JSON.parse(l) } catch (e) { return null } }).filter(Boolean)
                break
              }
              regErr = rr.error || 'read-failed'
            }
            if (regErr) setRegErr(regErr)
            // 项目粒度:注册表 ∪ workspace 扫描(含 docs/state.md 的目录)
            const seen = new Set()
            const merged = []
            const pushProj = (path, name) => {
              const key = (path || '').replace(/\/+$/, '')
              if (key && !seen.has(key)) { seen.add(key); merged.push({ path, name: name || (key.split('/').pop() || key) }) }
            }
            reg.forEach((p) => pushProj(p.path, p.name))
            const roots = []
            rows.forEach((r) => { const cwd = (r.cwd || r.workspaceRoot || '').replace(/\/+$/, ''); if (cwd && !roots.includes(cwd)) roots.push(cwd) })
            setProjects(merged)
            setStatus('ready')
            // workspace 扫描回填
            for (const root of roots) {
              const subs = await listDir(props.remote, sid, root)
              const found = []
              for (const s of subs) {
                const full = `${root}/${s}`.replace(/\/+$/, '')
                const st = await readTextFile(props.remote, sid, `${full}/docs/state.md`, ctrl.signal)
                if (st.ok) found.push({ path: full, name: s })
              }
              if (alive && found.length) setProjects((arr) => (arr || []).concat(found.filter((f) => !seen.has(f.path.replace(/\/+$/, '')))))
            }
          } catch (e) {
            if (alive) setStatus('failed')
          }
        })()
        return () => { alive = false; ctrl.abort() }
      }, [])

      const projectCards = useMemo(() => {
        if (!projects) return []
        return projects
      }, [projects])

      const openProject = (p) => { setProject(p); setView('overview') }

      return h('div', { style: { display: 'flex', height: '100%', background: T('--dsw-alias-bg-base') } }, [
        h('div', { style: { width: 220, borderRight: `1px solid ${T('--dsw-alias-border-l')}`, padding: '12px 8px', display: 'flex', flexDirection: 'column', gap: 12 } }, [
          h('button', { style: primaryBtn, onClick: () => setView('list') }, `＋ ${t('new.project')}`),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2 } },
            (projects || []).map((p, i) => h('div', {
              key: p.path || i,
              style: { padding: '6px 10px', borderRadius: '6px', color: T('--dsw-alias-label-secondary'), fontSize: '12px', cursor: 'pointer' },
              onClick: () => openProject(p),
            }, p.name || p.path))),
        ]),
        h('div', { style: { flex: 1, minWidth: 0, overflowY: 'auto' } }, [
          view === 'new' ? h(NewProjectPage, {
            t, remote: props.remote, sessions: props.sessions,
            workspaceRoot: props.workspaceRoot,
            onBack: () => setView('list'),
            onProjectReady: (p) => { setProject(p); setView('overview'); setProjects((arr) => (arr || []).concat([p])) },
          }) : null,
          view === 'overview' && project ? h(ProjectOverviewPage, {
            t, project, remote: props.remote, sessionId: project.sessionId || '',
            onBack: () => setView('list'),
            onOpenSession: () => props.openSession && props.openSession(),
          }) : null,
          view === 'list' ? [
            regErr ? h('div', { key: 'regerr', style: { ...cardStyle, color: 'var(--dsw-alias-state-error-primary, #e5484d)', fontSize: '12px' } }, `注册表读取失败:${regErr}(项目列表依赖扫描,注册表项目不可见)`) : null,
            status === 'ready' && (projects || []).length === 0
              ? h('div', { style: { ...pageStyle, alignItems: 'center', justifyContent: 'center' } }, [
                  h('div', { style: { color: T('--dsw-alias-label-primary'), fontWeight: 600, fontSize: 16 } }, t('empty')),
                  h('button', { style: { ...primaryBtn, marginTop: 12 }, onClick: () => setView('new') }, `＋ ${t('new.project')}`),
                ])
              : h('div', { style: pageStyle }, [
                  h('div', { style: headingStyle }, t('shell.title')),
                  h('div', { style: { display: 'flex', flexDirection: 'column', gap: 12 } },
                    (projects || []).map((p, i) => h('div', {
                      key: p.path || i,
                      style: { ...cardStyle, cursor: 'pointer' },
                      onClick: () => openProject(p),
                    }, [
                      h('div', { style: { color: T('--dsw-alias-label-primary'), fontWeight: 600, fontSize: 14 } }, p.name || p.path),
                      h('div', { style: subStyle }, p.stage || p.ts || ''),
                    ]))),
                ]),
            status === 'noSession' ? h('div', { style: pageStyle }, t('loading')) : null,
            status === 'failed' ? h('div', { style: pageStyle }, t('failed')) : null,
            status === 'loading' ? h('div', { style: pageStyle }, t('loading')) : null,
          ] : null,
        ]),
      ])
    }

    return {
      inject: ['slots', 'locale', 'remote', 'sessions'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'meta-agent-shell: locale')
        const t = bindLocale(ctx.locale.bind(NS))
        return ctx.effect(() => {
          const disposeMain = ctx.slots.inject('main', () => ctx.slots.register({
            name: 'main',
            key: 'meta-agent-shell',
            locale: NS,
            inject: () => ({
              remote: ctx.remote,
              sessions: ctx.sessions,
              workspaceRoot: '/mnt/ai-storage/dsh/state/superagent',
              listSessions: () => {
                const snap = ctx.sessions.list.getSnapshot()
                const rows = Array.isArray(snap) ? snap : (snap && snap.rows) || []
                return rows.length ? rows : []
              },
              openSession: () => {},
            }),
          }, (props) => ShellPage({ ...props, t })))
          const disposeSidebar = ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist',
            id: 'meta-agent-shell',
            order: 20,
            locale: NS,
            label: () => t('shell.title'),
          }, PanelIcon))
          return () => {
            if (typeof disposeMain === 'function') disposeMain()
            if (typeof disposeSidebar === 'function') disposeSidebar()
          }
        }, 'meta-agent-shell: registrations')
      },
    }
  },
})
