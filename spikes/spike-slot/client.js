window.__ModuleLoader__.load({
  id: 'spike-slot',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** sidebar.panellist 条目：面板图标行。 */
    function SpikePanelIcon({ size = 24, active }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 2, 'aria-hidden': true,
      }, h('circle', { cx: 12, cy: 12, r: 3 }))
    }

    /** main keyed slot：面板本体。 */
    function SpikePanelPage() {
      return h('div', { style: { padding: 16, fontFamily: 'sans-serif' } },
        h('h2', null, 'Spike Slot'), h('p', null, 'sidebar.panellist + main 配对注册成功（S3）。'))
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'spike-slot',
          order: 90,
          label: 'Spike Slot',
        }, SpikePanelIcon))
        try {
          ctx.slots.inject('main', () => ctx.slots.register({
            name: 'main',
            key: 'spike-slot',
          }, SpikePanelPage))
        } catch (e) {
          console.warn('spike-slot: main slot registration failed:', e?.message ?? e)
        }
      },
    }
  },
})
