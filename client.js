/**
 * gate-spike — 门禁决策三态验证 client。
 * 主链路(已验证原语):human 三态决策(ask_user_question,agent 触发)→ agent 写盘决策文件 → 外壳只读消费。
 * aside 面板:读决策文件回显三态 + 「触发决策流」按钮(打开会话发起 ask_user_question)。
 */
window.__ModuleLoader__.load({
  id: '@local/gate-spike',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect } = React

    const NS = 'gate-spike'
    // SOP 约定:门禁决策文件在项目 docs/gates/ 下(append-only,gateId 不可覆盖)
    const GATES_GLOB = 'docs/gates/*.json'

    const zh = {
      'panel.title': '门禁决策',
      'panel.sub': '三态决策记录:通过/部分通过/驳回(只读)',
      'panel.loading': '读取决策…',
      'panel.none': '暂无决策记录——去会话发起门禁决策(SOP 三态)',
      'panel.trigger': '去会话发起决策',
      'panel.triggerHint': '门禁决策在会话内发起(ask_user_question 三态),决策写 docs/gates/ 后此处回显',
      'verdict.passed': '通过',
      'verdict.passed_with_reestimate': '部分通过(需重估)',
      'verdict.rejected': '驳回',
      'reason.label': '理由',
      'rollback.label': '回退至',
      'group.latest': '最近决策',
    }
    const en = {
      'panel.title': 'Gate Decisions',
      'panel.sub': 'Three-state records: pass / pass-with-reestimate / reject (read-only)',
      'panel.loading': 'Reading decisions…',
      'panel.none': 'No decisions yet — start one in a session (SOP three-state)',
      'panel.trigger': 'Start decision in session',
      'panel.triggerHint': 'Gate decisions fire inside sessions (ask_user_question); written to docs/gates/ and echoed here',
      'verdict.passed': 'Passed',
      'verdict.passed_with_reestimate': 'Passed with reestimate',
      'verdict.rejected': 'Rejected',
      'reason.label': 'Reason',
      'rollback.label': 'Rollback to',
      'group.latest': 'Latest decisions',
    }

    function format(template, params) {
      if (params === undefined) return template
      return template.replace(/\{(\w+)\}/g, (m, name) =>
        Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : m)
    }
    function bindLocale(bind) { return (key, params) => format(bind(key), params) }

    async function readTextFile(remote, sessionId, path, signal) {
      const parts = []
      let offset = 1
      for (;;) {
        const res = await remote.workspaceFiles.read(sessionId, path, { offset }, signal)
        if (!res || res.ok !== true) return { ok: false, error: 'read-failed' }
        parts.push(res.value.text)
        if (res.value.eof) return { ok: true, text: parts.join('\n') }
        if (res.value.lines <= 0) return { ok: false, error: 'empty-page' }
        offset += res.value.lines
      }
    }
    // 目录列举:docs/gates/ 下的门禁文件(workspaceFiles.list 已验证)
    async function listGates(remote, sessionId, cwd, signal) {
      const res = await remote.workspaceFiles.list(sessionId, `${cwd.replace(/\/+$/, '')}/docs/gates`, signal)
      if (!res || res.ok !== true) return []
      const entries = (res.value && (res.value.entries || res.value.files)) || []
      return entries.map((e) => (typeof e === 'string' ? e : e.name || e.path)).filter((n) => n.endsWith('.json'))
    }

    const T = (name) => `var(${name})`
    const pageStyle = { padding: '14px 16px', background: T('--dsw-alias-bg-base'), color: T('--dsw-alias-label-secondary'), fontSize: '13px', lineHeight: 1.6, display: 'flex', flexDirection: 'column', gap: '12px' }
    const cardStyle = { background: T('--dsw-alias-card-fill'), border: `1px solid ${T('--dsw-alias-border-l')}`, borderRadius: '10px', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '8px' }
    const headingStyle = { color: T('--dsw-alias-label-primary'), fontWeight: 600, fontSize: '14px' }
    const subStyle = { color: T('--dsw-alias-label-tertiary'), fontSize: '12px' }
    const primaryBtn = { background: T('--dsw-alias-brand-primary'), color: T('--dsw-alias-bg-base'), border: 'none', borderRadius: '6px', padding: '6px 12px', fontSize: '12px', cursor: 'pointer' }

    function PanelIcon() {
      return h('svg', { width: 20, height: 20, viewBox: '0 0 36 36', fill: 'none', 'aria-hidden': true, style: { display: 'block' } }, [
        h('path', { key: 'p', d: 'M18 4 L31 10 V20 C31 27 25 31 18 33 C11 31 5 27 5 20 V10 Z', stroke: 'currentColor', strokeWidth: 2 }),
        h('path', { key: 'c', d: 'M12 18 L16 22 L24 14', stroke: 'currentColor', strokeWidth: 2 }),
      ])
    }

    function GateSpikePanel(props) {
      const t = props.t
      const [groups, setGroups] = useState(null) // { step: [decisions...] } 按步骤分组
      const [status, setStatus] = useState('loading')
      useEffect(() => {
        let alive = true
        const rows = props.listSessions()
        const row = rows.find((r) => r.id === props.sessionId) || rows[0]
        if (!row) { setStatus('none'); return () => {} }
        const cwd = (row.cwd || row.workspaceRoot || '')
        if (!cwd) { setStatus('none'); return () => {} }
        const ctrl = new AbortController()
        ;(async () => {
          const files = await listGates(props.remote, row.id, cwd, ctrl.signal)
          if (!alive) return
          if (!files.length) { setStatus('empty'); return }
          const parsed = []
          await Promise.all(files.map(async (f) => {
            const res = await readTextFile(props.remote, row.id, `${cwd.replace(/\/+$/, '')}/docs/gates/${f}`, ctrl.signal)
            if (res.ok) { try { parsed.push(JSON.parse(res.text)) } catch (e) {} }
          }))
          if (!alive) return
          // 按步骤分组,组内按时间倒序(最新在前)
          const g = {}
          parsed.forEach((d) => {
            const key = d.stepName || d.step || '其他'
            ;(g[key] = g[key] || []).push(d)
          })
          Object.values(g).forEach((arr) => arr.sort((a, b) => (b.decidedAt || '').localeCompare(a.decidedAt || '')))
          setGroups(g)
          setStatus('ready')
        })().catch(() => { if (alive) setStatus('none') })
        return () => { alive = false; ctrl.abort() }
      }, [])

      const verdictStyle = (v) => {
        if (v === 'passed') return { color: T('--dsw-alias-brand-primary'), fontWeight: 600 }
        if (v === 'passed_with_reestimate') return { color: 'var(--dsw-alias-warning, #f59e0b)', fontWeight: 600 }
        if (v === 'rejected') return { color: 'var(--dsw-alias-state-error-primary, #e5484d)', fontWeight: 600 }
        return {}
      }

      return h('div', { style: pageStyle }, [
        h('div', { style: headingStyle }, t('panel.title')),
        h('div', { style: subStyle }, t('panel.sub')),
        status === 'loading'
          ? h('div', { style: subStyle }, t('panel.loading'))
          : status === 'empty' || status === 'none'
            ? h('div', { style: subStyle }, t('panel.none'))
            : h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
                Object.entries(groups).map(([stepName, arr]) => h('div', { key: stepName, style: cardStyle }, [
                  h('div', { style: { ...subStyle, fontWeight: 600, color: T('--dsw-alias-label-secondary') } }, stepName),
                  arr.slice(0, 3).map((d, i) => h('div', { key: d.gateId || i, style: { display: 'flex', flexDirection: 'column', gap: 2, padding: '4px 0', borderTop: i === 0 ? 'none' : `1px solid ${T('--dsw-alias-border-l')}` } }, [
                    h('div', { style: verdictStyle(d.verdict) }, t('verdict.' + d.verdict)),
                    d.reestimateItems && d.reestimateItems.length
                      ? h('div', { style: subStyle }, `${t('reason.label')}: ${d.reestimateItems.join(' · ')}`)
                      : null,
                    d.rollbackTo != null
                      ? h('div', { style: subStyle }, `${t('rollback.label')} ${d.rollbackTo}`)
                      : null,
                    d.reason ? h('div', { style: subStyle }, `${t('reason.label')}: ${d.reason}`) : null,
                    h('div', { style: { ...subStyle, fontSize: '11px' } }, d.decidedAt || '—'),
                  ])),
                ]))),
        // 触发按钮:打开会话由 agent 发起 ask_user_question(SOP 三态,写盘走 agent 写工具)
        h('button', {
          style: { ...primaryBtn, marginTop: 4 },
          onClick: () => {
            const rows = props.listSessions()
            if (rows.length && props.openSession) props.openSession(rows[0].id)
            else if (rows.length && props.remote && props.remote.session && props.remote.session.create) {
              // 无会话时:直连创建会话(已验证 API),会话内 agent 发起决策流
              props.remote.session.create({}).then((res) => {
                const sid = res && res.sessionId
                if (sid && props.openSession) props.openSession(sid)
              }).catch(() => {})
            }
          },
        }, t('panel.trigger')),
        h('div', { style: subStyle }, t('panel.triggerHint')),
      ])
    }

    return {
      inject: ['slots', 'locale', 'remote', 'sessions'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'gate-spike: locale')
        const t = bindLocale(ctx.locale.bind(NS))
        return ctx.effect(() => {
          const disposeAside = ctx.slots.inject('conversation.chat.aside', () => ctx.slots.register({
            name: 'conversation.chat.aside',
            id: 'gate-spike',
            order: 30,
            locale: NS,
            inject: () => ({
              remote: ctx.remote,
              listSessions: () => {
                const snap = ctx.sessions.list.getSnapshot()
                const rows = Array.isArray(snap) ? snap : (snap && snap.rows) || []
                return rows.length ? rows : []
              },
              openSession: (sid) => {
                // 打开会话:DSH 原生导航——外壳只触发,会话页由 DSH 渲染
                try { ctx.sessions.open && ctx.sessions.open(sid) } catch (e) {}
              },
            }),
          }, (props) => h(GateSpikePanel, { t, ...props, openSession: (sid) => { try { ctx.sessions.open && ctx.sessions.open(sid) } catch (e) {} } })))
          const disposeSidebar = ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist',
            id: 'gate-spike',
            order: 40,
            locale: NS,
            label: () => t('panel.title'),
          }, PanelIcon))
          return () => {
            if (typeof disposeAside === 'function') disposeAside()
            if (typeof disposeSidebar === 'function') disposeSidebar()
          }
        }, 'gate-spike: registrations')
      },
    }
  },
})
