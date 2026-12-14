/**
 * M2 slot 注册器（Client 侧）。
 *
 * 范式（S3 实证）：sidebar.panellist 是 root-scoped list 席位，直接
 * `ctx.slots.inject('sidebar.panellist', ...)` 注册条目；条目 id 与
 * keyed slot 'main' 的 key 配对渲染主面板。无需先 inject 'sidebar'。
 *
 * 本阶段（批次 0）：空白占位面板；批次 1 起由 src/pages/* 填充真实视图。
 */
window.__ModuleLoader__.load({
  id: 'meta-agent-shell',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** 侧栏图标行（S3 范式：收 {size, active}）。 */
    function PanelIcon({ size = 24 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 2, 'aria-hidden': true,
      },
      h('path', { d: 'M4 6h16M4 12h16M4 18h10' }))
    }

    /** 主面板占位（批次 1 起替换为 M3/M4 视图）。 */
    function BlankPanel() {
      return h('div', { style: { padding: 24, fontFamily: 'sans-serif' } },
        h('h2', null, 'Meta-Agent'),
        h('p', null, '骨架阶段：面板占位。批次 1 填充项目列表与概览。'))
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'meta-agent-shell',
          order: 40,
          label: 'Meta-Agent',
        }, PanelIcon))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'meta-agent-shell',
        }, BlankPanel))
      },
    }
  },
})
