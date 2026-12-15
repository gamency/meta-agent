/**
 * M4 项目概览视图（Client 侧）——T1.4 实现（骨架）。
 *
 * 契约（技术设计文档 §2/§3.1，T1.4）：
 * - **M4 消费 `readProjectView`（单项目视图模型，T1.2），不是 `listProjects`**
 *   （那是列表视图模型，T1.3 的）——别混；
 * - HERO 卡：当前组/当前节点/状态/methodologyVersion/创建时间/打开会话入口；
 * - 流程条（两级，5 组）：组级 state + progress（**分母已是适用节点数**——
 *   M7 口径，M4 不重算）；默认只展开当前组（同时只展开一组）；
 * - 子节点五态：未开始/进行中/完成/不适用（notApplicableReason 悬停原因）/
 *   驳回回退；当前节点高亮；
 * - 详情区容器：默认展示 currentStep；点其他节点 → 切换为该节点只读回看，
 *   顶部出现「← 返回当前步」（PRD §7.1 节点详情态）；
 * - 面包屑：项目列表 ← 项目名；
 * - 三态（加载/空/错误）+ 部分失败归因条（T1.3 口径同构）。
 *
 * 纯函数（groupBar / nodeRow / heroFrom / overviewState）导出供单测；
 * React 组件经 `createOverview(React)` 工厂注入（闭包持有 React）。
 */
import { formatDuration } from '../shared/duration.js'

export const OVERVIEW_VIEW_SCHEMA_VERSION = 1

/** 概览三态 + 部分失败（同构 T1.3 listViewState）。 */
export function overviewState(envelope) {
  if (!envelope || envelope.pending) return 'loading'
  if (!envelope.ok) return 'error'
  if (envelope.missing?.length) return 'partial'
  return 'ok'
}

/** HERO 数据（单项目视图模型的 data → HERO 渲染模型；纯函数）。 */
export function heroFrom(data) {
  const hero = data?.hero
  if (!hero) return null
  return {
    groupTitle: hero.groupTitle ?? '—',
    nodeStep: hero.nodeStep,
    nodeTitle: hero.nodeTitle ?? '—',
    state: hero.state ?? 'empty',
  }
}

/** 组流程条渲染模型（组级 state + progress；progress 分母已是适用节点数）。 */
export function groupBar(group) {
  return {
    id: group.id,
    title: group.title,
    state: group.state,
    progress: group.progress, // {done, total}——M7 aggregateGroup 口径，不重算
  }
}

/** 子节点行渲染模型（五态 + notApplicableReason 悬停原因）。 */
export function nodeRow(node) {
  return {
    step: node.step,
    title: node.title,
    fiveState: node.fiveState,
    notApplicableReason: node.notApplicableReason ?? null,
    isCurrent: node.isCurrent ?? false,
  }
}

/** 节点标记（当前/回看）——回看态（非 currentStep 的节点被点开时 true）。
 * view 已是 data（hero 直接在 view 上）。 */
export function isReviewing(view, selectedStep) {
  return selectedStep != null && selectedStep !== view?.hero?.nodeStep
}

/** 项目概览组件工厂（浏览器侧：client.js 传 ModuleLoader 的 React）。 */
export function createOverview(React) {
  if (!React?.createElement) throw new Error('createOverview requires React.createElement')
  const h = React.createElement

  function Breadcrumb({ projectName }) {
    return h('div', {
      style: { fontSize: 13, color: 'var(--dsw-alias-text-secondary, #888)', padding: '8px 12px' },
    },
      h('span', { onClick: () => {}, style: { cursor: 'pointer' } }, '项目列表'),
      h('span', null, ' ← '),
      h('strong', null, projectName ?? '项目'))
  }

  function Hero({ hero, projectName, onOpenSession }) {
    return h('div', {
      style: {
        padding: 16, margin: '8px 12px', borderRadius: 12,
        background: 'var(--dsw-alias-surface-secondary, #f5f5f5)',
      },
    },
      h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
        h('div', null,
          h('div', { style: { fontSize: 13, color: '#888' } }, hero?.groupTitle ?? '—'),
          h('div', { style: { fontSize: 18, fontWeight: 600 } },
            `步骤 ${hero?.nodeStep ?? '—'} · ${hero?.nodeTitle ?? '—'} · ${hero?.state ?? 'empty'}`)),
        h('button', {
          onClick: onOpenSession,
          style: {
            padding: '8px 16px', borderRadius: 8, cursor: 'pointer',
            background: 'var(--dsw-alias-primary, #247bbf)', color: '#fff', border: 'none',
          },
        }, '打开会话→')))
  }

  /** 组行（两级流程条第一级；当前组展开子节点）。 */
  function GroupRow({ group, expanded, onToggle, nodes, onSelectNode }) {
    const pct = group.progress && group.progress.total > 0
      ? Math.round((group.progress.done / group.progress.total) * 100) : null
    return h('div', {
      key: group.id,
      style: { margin: '4px 12px', padding: '8px 12px', borderRadius: 8, cursor: 'pointer',
        border: '1px solid var(--dsw-alias-border, #ddd)',
        background: expanded ? 'var(--dsw-alias-surface-secondary, #f5f5f5)' : 'var(--dsw-alias-surface, #fff)' },
      onClick: () => onToggle(group.id),
    },
      h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
        h('strong', null, group.title),
        h('span', { style: { fontSize: 12, color: '#888' } }, group.state)),
      pct != null && h('div', { style: { height: 4, background: '#eee', borderRadius: 2, marginTop: 6 } },
        h('div', {
          style: {
            width: `${pct}%`, height: '100%',
            background: 'var(--dsw-alias-primary, #247bbf)', borderRadius: 2,
          },
        })),
      expanded && h('div', { style: { marginTop: 8 } },
        nodes.map((n) => h(NodeRow, {
          key: n.step,
          node: n,
          isCurrent: n.step === n.currentStep,
          reviewing: n.step !== n.currentStep,
          onSelect: () => onSelectNode(n.step),
        }))))
  }

  /** 子节点行（五态 + 不适用原因悬停 + 当前高亮 + 回看标记）。 */
  function NodeRow({ node, isCurrent, reviewing, onSelect }) {
    const reason = node.notApplicableReason
      ? `（${node.notApplicableReason}）` : ''
    return h('div', {
      onClick: onSelect,
      style: {
        padding: '6px 10px', margin: '2px 0', borderRadius: 6, cursor: 'pointer',
        borderLeft: isCurrent ? '3px solid var(--dsw-alias-primary, #247bbf)' : '3px solid transparent',
        background: reviewing ? '#fffbe6' : 'transparent',
      },
    },
      h('span', null, `步骤 ${node.step} · ${node.title} · ${node.fiveState}${reason}`),
      reviewing && h('span', { style: { fontSize: 11, color: '#888', marginLeft: 8 } }, '回看'))
  }

  /** 详情区容器（T1.5 填三个签名组件内容；回看态顶部「← 返回当前步」）。
   * view 已是 data（Overview 传入 envelope.data）。 */
  function DetailArea({ view, selectedStep }) {
    const reviewing = isReviewing(view, selectedStep)
    const node = (view?.nodes ?? []).find((n) => n.step === selectedStep)
    return h('div', { style: { margin: '8px 12px', padding: 16, borderRadius: 12,
      border: '1px solid var(--dsw-alias-border, #ddd)' } },
      reviewing && h('button', {
        onClick: () => {},
        style: { marginBottom: 12, cursor: 'pointer', background: 'none', border: 'none',
          color: 'var(--dsw-alias-primary, #247bbf)', padding: 0 },
      }, '← 返回当前步'),
      node
        ? h('div', null, [
            h('div', { style: { fontSize: 16, fontWeight: 600 } },
              `步骤 ${node.step} · ${node.title} · ${node.fiveState}`),
            h('div', { style: { fontSize: 13, color: '#888', marginTop: 8 } },
              '详情区内容（T1.5：PRD/战术/hygiene 三个签名组件）'),
          ])
        : h('div', { style: { color: '#888' } }, '选择节点查看详情'))
  }

  function Overview({ envelope, projectName, expandedGroup, onToggleGroup, selectedStep, onSelectNode, onOpenSession }) {
    const state = overviewState(envelope)
    if (state === 'loading') return h('div', { style: { padding: 12 } },
      Array.from({ length: 5 }, (_, i) => h('div', {
        key: i, style: { height: 48, marginBottom: 8, borderRadius: 8, background: '#eee' } })))
    if (state === 'error') {
      const code = envelope.code
      return h('div', { style: { padding: 48, textAlign: 'center' } },
        h('h2', null, `项目概览加载失败（${code}）`),
        h('button', { onClick: () => {}, style: { marginTop: 12 } }, '重试'))
    }
    const view = envelope.data
    const hero = heroFrom(view)
    const groups = (view.groups ?? []).map(groupBar)
    const currentGroupId = hero?.groupId
    const attribution = state === 'partial' && envelope.missing?.length
      ? h('div', {
          style: { padding: 8, fontSize: 12, color: '#888', background: '#fffbe6', borderRadius: 4, margin: '8px 12px' },
        }, `部分数据不可用：${envelope.missing.map((m) => m.field ? `${m.code}(${m.field})` : m.code).join('、')}`)
      : null
    return h('div', null,
      [h(Breadcrumb, { projectName }),
        attribution,
        h(Hero, { hero, projectName, onOpenSession }),
        h('div', { style: { fontSize: 13, color: '#888', padding: '4px 12px' } }, '流程条（两级，5 组）'),
        groups.map((g) => h(GroupRow, {
          key: g.id,
          group: g,
          expanded: g.id === currentGroupId || expandedGroup === g.id,
          onToggle: onToggleGroup,
          nodes: (view.nodes ?? []).filter((n) => g.stages?.includes(n.step)).map((n) => ({ ...nodeRow(n), currentStep: hero?.nodeStep })),
          onSelectNode,
        })),
        h(DetailArea, { view, selectedStep })])
  }

  return Overview
}
