/**
 * duration 工具 + M4 概览单测（T1.4 验收）。
 * 运行：node --test src/shared/duration.test.js src/pages/m4-overview.test.js
 * （duration 用例在本文件内同测；duration.test.js 单文件可后续拆出）
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatDuration, formatDurationDays, MS_PER_DAY } from '../shared/duration.js'
import {
  overviewState, heroFrom, groupBar, nodeRow, isReviewing, createOverview,
} from './m4-overview.js'

test('formatDuration：毫秒 → 人话（天粒度 "N.N 天"）', () => {
  assert.equal(formatDuration(0), '0s')
  assert.equal(formatDuration(30 * 1000), '30s')
  assert.equal(formatDuration(5 * 60 * 1000), '5m')
  assert.equal(formatDuration(3 * 60 * 60 * 1000), '3h')
  assert.equal(formatDuration(6.2 * MS_PER_DAY), '6.2 天')
  assert.equal(formatDuration(1 * MS_PER_DAY), '1.0 天')
})

test('formatDuration：null/非法/负数 → —（无数据不假装）', () => {
  assert.equal(formatDuration(null), '—')
  assert.equal(formatDuration(undefined), '—')
  assert.equal(formatDuration(NaN), '—')
  assert.equal(formatDuration(-1000), '—')
})

test('formatDurationDays：不足一天 → null（不显示误导的 0.1 天）', () => {
  assert.equal(formatDurationDays(6.2 * MS_PER_DAY), '6.2 天')
  assert.equal(formatDurationDays(0.5 * MS_PER_DAY), null)
  assert.equal(formatDurationDays(null), null)
})

/** fixture 单项目视图模型（readProjectView 信封，T1.2 形态）。 */
const view = {
  schemaVersion: 1, ok: true,
  data: {
    hero: {
      groupId: 'g3-design-arch', groupTitle: '设计与架构',
      nodeStep: 5, nodeTitle: '战术 DDD', state: 'in_progress',
    },
    groups: [
      { id: 'g1-prep', title: '准备', state: 'completed', progress: { done: 1, total: 1 } },
      { id: 'g2-product-def', title: '产品定义', state: 'completed', progress: { done: 2, total: 2 } },
      { id: 'g3-design-arch', title: '设计与架构', state: 'in_progress', progress: { done: 2, total: 5 } },
      { id: 'g4-slicing', title: '拆解切片', state: 'not-started', progress: { done: 0, total: 2 } },
      { id: 'g5-delivery', title: '开发交付', state: 'empty', progress: null },
    ],
    nodes: [
      { step: 0, title: 'Bootstrap', twoState: 'completed', fiveState: 'completed' },
      { step: 1, title: 'PRD 收敛', twoState: 'completed', fiveState: 'completed' },
      { step: 2, title: 'UI 原型', twoState: 'completed', fiveState: 'completed' },
      { step: 3, title: '事件风暴', twoState: 'completed', fiveState: 'completed' },
      { step: 4, title: '战略 DDD', twoState: 'completed', fiveState: 'completed' },
      { step: 5, title: '战术 DDD', twoState: 'in_progress', fiveState: 'in_progress' },
      { step: 6, title: '上下文治理', twoState: 'not-started', fiveState: 'not-started' },
      { step: 7, title: '架构 Backbone', twoState: 'not-started', fiveState: 'not-started' },
      { step: 8, title: 'Task Packaging', twoState: 'not-started', fiveState: 'not-started' },
      { step: 9, title: '切片', twoState: 'not-started', fiveState: 'not-started' },
    ],
    files: null, config: null,
  },
  missing: [],
}
const envelope = { schemaVersion: 1, ok: true, data: view.data, missing: [] }

test('overviewState：loading / error / partial / ok', () => {
  assert.equal(overviewState({ pending: true }), 'loading')
  assert.equal(overviewState({ ok: false, code: 'not-generated' }), 'error')
  assert.equal(overviewState({ ok: true, data: view.data, missing: [{ code: 'x' }] }), 'partial')
  assert.equal(overviewState(envelope), 'ok')
  assert.equal(overviewState(undefined), 'loading')
})

test('heroFrom：当前组/节点/状态三件套', () => {
  const hero = heroFrom(view.data)
  assert.equal(hero.groupTitle, '设计与架构')
  assert.equal(hero.nodeStep, 5)
  assert.equal(hero.nodeTitle, '战术 DDD')
  assert.equal(hero.state, 'in_progress')
  assert.equal(heroFrom(null), null)
})

test('groupBar：progress 透传（M7 aggregateGroup 口径，M4 不重算）', () => {
  const g = groupBar(view.data.groups[2])
  assert.equal(g.id, 'g3-design-arch')
  assert.equal(g.state, 'in_progress')
  assert.deepEqual(g.progress, { done: 2, total: 5 }) // 分母是适用节点数
  const empty = groupBar(view.data.groups[4])
  assert.equal(empty.progress, null) // 无节点组 progress null
})

test('nodeRow：五态 + notApplicableReason 悬停原因', () => {
  const n = nodeRow({ step: 2, title: 'UI 原型', fiveState: 'not-applicable', notApplicableReason: 'skipped-optional' })
  assert.equal(n.fiveState, 'not-applicable')
  assert.equal(n.notApplicableReason, 'skipped-optional')
  const plain = nodeRow({ step: 1, title: 'PRD 收敛', fiveState: 'completed' })
  assert.equal(plain.notApplicableReason, null)
})

test('isReviewing：回看态（非当前步被点开）', () => {
  assert.equal(isReviewing(view.data, 5), false) // 当前步
  assert.equal(isReviewing(view.data, 3), true) // 回看
  assert.equal(isReviewing(view.data, null), false)
})

/** fake React：模拟组件机制——h(FunctionComponent, props) 执行组件体，记录嵌套调用。 */
function fakeReact() {
  const calls = []
  const h = (type, props, ...children) => {
    if (typeof type === 'function') return type({ ...props, children })
    calls.push({ type, props: props ?? {}, children: children.flat() })
    return { type, props, children }
  }
  return { createElement: h, calls }
}

test('组件渲染（fakeReact）：HERO + 5 组流程条 + 详情区', () => {
  const { createElement: h, calls } = fakeReact()
  const Overview = createOverview({ createElement: h })
  Overview({ envelope, projectName: 'meter-app' })
  const texts = JSON.stringify(calls)
  assert.match(texts, /设计与架构/)
  assert.match(texts, /战术 DDD/)
  assert.match(texts, /项目列表/)
  assert.match(texts, /准备/) // 5 组都在
  assert.match(texts, /开发交付/)
  assert.match(texts, /选择节点查看详情/)
})

test('组件渲染（fakeReact）：回看态「← 返回当前步」出现', () => {
  const { createElement: h, calls } = fakeReact()
  const Overview = createOverview({ createElement: h })
  Overview({ envelope, projectName: 'meter-app', selectedStep: 3 })
  const texts = JSON.stringify(calls)
  assert.match(texts, /← 返回当前步/)
  assert.match(texts, /步骤 3 · 事件风暴 · completed/)
})

test('组件渲染（fakeReact）：错误态按 code 渲染', () => {
  const { createElement: h, calls } = fakeReact()
  const Overview = createOverview({ createElement: h })
  Overview({ envelope: { ok: false, code: 'not-generated' }, projectName: 'x' })
  assert.match(JSON.stringify(calls), /项目概览加载失败（not-generated）/)
  assert.match(JSON.stringify(calls), /重试/)
})

test('组件工厂：无 React 抛错', () => {
  assert.throws(() => createOverview(null), /requires React/)
})
