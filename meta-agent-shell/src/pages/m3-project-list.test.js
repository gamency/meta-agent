/**
 * M3 项目列表单测（T1.3 验收 + 修复轮）。
 * 运行：node --test src/pages/m3-project-list.test.js
 *
 * 视图层通过（fixture）：构造 listProjects 假返回（3 种卡 + 空态 + F1 + 部分失败）；
 * 真实注册表串联待 T2.4。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  median, listViewState, errorText, cardFromProject, statsFromProjects,
  createProjectList,
} from './m3-project-list.js'

/** fixture 项目（§3.1 列表视图模型：projectState 项目级 / nodeState 节点级分离）。 */
const projects = [
  {
    id: 'p1', name: 'meter-app', path: '/w/meter-app',
    currentStep: 5, nodeTitle: '战术 DDD', nodeState: 'in_progress',
    projectState: 'in_progress',
    groupState: 'in_progress', progress: { done: 4, total: 5 },
    token: 12000, createdAt: '2026-12-01T00:00:00Z', completedAt: null,
    lastDelivered: null,
  },
  {
    id: 'p2', name: 'billing-api', path: '/w/billing-api',
    currentStep: 14, nodeTitle: '反馈回流', nodeState: 'completed',
    projectState: 'completed',
    groupState: 'completed', progress: { done: 5, total: 5 },
    token: 30000, createdAt: '2026-11-20T00:00:00Z', completedAt: '2026-12-10T00:00:00Z',
    lastDelivered: 'v1.2.0 交付',
  },
  {
    id: 'p3', name: 'legacy-port', path: '/w/legacy',
    currentStep: 3, nodeTitle: '事件风暴', nodeState: 'rejected',
    projectState: 'rejected',
    groupState: 'rejected', progress: { done: 2, total: 5 },
    token: null, createdAt: '2026-12-12T00:00:00Z', completedAt: null,
    lastDelivered: null,
  },
]

test('listViewState：loading / empty / error / partial / ok 五态（partial 优先）', () => {
  assert.equal(listViewState({ pending: true }), 'loading')
  assert.equal(listViewState({ ok: true, data: { projects: [] } }), 'empty')
  assert.equal(listViewState({ ok: true, data: { projects: [] }, missing: [{ code: 'x' }] }), 'partial')
  assert.equal(listViewState({ ok: false, code: 'registry-unavailable' }), 'error')
  assert.equal(listViewState({ ok: true, data: { projects } }), 'ok')
  assert.equal(listViewState(undefined), 'loading')
})

test('F1 与空态语义分开：registry-unavailable → errorText 人话', () => {
  assert.match(errorText('registry-unavailable'), /注册表不可用/)
  assert.match(errorText('read-failed'), /读取失败/)
  assert.match(errorText('unknown-code'), /加载失败/) // 未知码兜底
})

test('项目卡：nodeState 进 badge（节点态），projectState 不进卡片', () => {
  const c1 = cardFromProject(projects[0])
  assert.equal(c1.badge.state, 'in_progress')
  assert.equal(c1.badge.step, 5)
  assert.equal(c1.badge.nodeTitle, '战术 DDD')
  assert.equal(c1.token, 12000)
  assert.equal(c1.lastDelivered, null) // hover 隐藏
  const c2 = cardFromProject(projects[1])
  assert.equal(c2.badge.state, 'completed')
  assert.equal(c2.lastDelivered, 'v1.2.0 交付')
  const c3 = cardFromProject(projects[2])
  assert.equal(c3.badge.state, 'rejected')
  assert.equal(c3.token, null) // null ≠ 0（PRD §9）
})

test('卡片缺字段兜底：不崩、缺省 null/—', () => {
  const c = cardFromProject({ id: 'x', name: 'y', path: '/z' })
  assert.equal(c.badge.step, undefined)
  assert.equal(c.badge.nodeTitle, '—')
  assert.equal(c.progress.total, 0)
  assert.equal(c.token, null)
})

test('统计带：completed/running 按 projectState（不是节点态）', () => {
  // 关键回归：当前节点 completed 但项目 in_progress → 不计入 completed
  const nodeDoneProjectRunning = [{
    id: 'a', projectState: 'in_progress', nodeState: 'completed',
    completedAt: null, token: null,
  }, projects[1]] // billing-api 项目 completed
  const s = statsFromProjects(nodeDoneProjectRunning)
  assert.equal(s.total, 2)
  assert.equal(s.completed, 1) // 只有 billing-api——「节点完成但项目没完成」不算
  assert.equal(s.running, 1)
  assert.equal(s.pendingCount, null) // 数据源待 T2.x，不发明
})

test('统计带：total/completed/running 与源一致', () => {
  const s = statsFromProjects(projects)
  assert.equal(s.total, 3)
  assert.equal(s.completed, 1)
  assert.equal(s.running, 1)
})

test('median：ISO 字符串不 NaN（T1.3 阻塞修复）', () => {
  // 真实数据 completedAt 是 ISO 字符串——直接 a-b 排序会 NaN
  const iso = ['2026-10-01T00:00:00Z', '2026-12-01T00:00:00Z', '2026-11-01T00:00:00Z']
  const m = median(iso)
  assert.equal(Number.isNaN(m), false) // 不 NaN
  assert.equal(m, Date.parse('2026-11-01T00:00:00Z')) // 中位数 = 11 月
})

test('统计带：medianCompletionTime 是耗时（PRD §7.6 效率，不是绝对时间戳）', () => {
  // createdAt 相同、completedAt 差 2 天/4 天 → 中位数 3 天（毫秒）
  const DAY = 24 * 60 * 60 * 1000
  const two = [
    { projectState: 'completed', createdAt: '2026-12-01T00:00:00Z', completedAt: '2026-12-03T00:00:00Z', token: null },
    { projectState: 'completed', createdAt: '2026-12-01T00:00:00Z', completedAt: '2026-12-05T00:00:00Z', token: null },
  ]
  const s = statsFromProjects(two)
  assert.equal(s.medianCompletionTime, 3 * DAY) // 耗时 3 天，不是日期
  // 缺 createdAt/completedAt → null（无数据不假装）
  assert.equal(statsFromProjects([{ projectState: 'completed', createdAt: null, completedAt: null }]).medianCompletionTime, null)
})

test('统计带：rejected 分类 + other 兜底（total 对得上，不留无主数字）', () => {
  const s = statsFromProjects(projects)
  assert.equal(s.rejected, 1) // p3
  assert.equal(s.other, 0)
  assert.equal(s.total, s.completed + s.running + s.rejected + s.other) // 3 = 1+1+1+0
  // 第四种状态（paused）→ other 兜底，total 仍对得上
  const withPaused = [...projects, { id: 'p4', projectState: 'paused', token: null }]
  const s2 = statsFromProjects(withPaused)
  assert.equal(s2.other, 1)
  assert.equal(s2.total, 4)
  assert.equal(s2.total, s2.completed + s2.running + s2.rejected + s2.other)
})

test('nodeState 缺失 fallback state → warn 留痕（不静默降级）', () => {
  const origWarn = console.warn
  const warnings = []
  console.warn = (msg) => warnings.push(msg)
  try {
    const c = cardFromProject({ id: 'x', name: 'y', path: '/z', state: 'in_progress' })
    assert.equal(c.badge.state, 'in_progress') // fallback 生效
    assert.equal(warnings.length, 1)
    assert.match(warnings[0], /nodeState 缺失/)
  } finally {
    console.warn = origWarn
  }
  // 新数据 nodeState 在位 → 不 warn
  console.warn = (msg) => warnings.push(msg)
  cardFromProject(projects[0])
  console.warn = origWarn
  assert.equal(warnings.length, 1)
})

test('median：数字 / 偶数 case / 空 / 全 null', () => {
  assert.equal(median([10, 20, 30, 40]), 25) // 偶数取中间两值平均
  assert.equal(median([10, 20, 30]), 20)
  assert.equal(median([]), null)
  assert.equal(median([null, null]), null)
  assert.equal(median([5]), 5)
})

test('统计带：totalToken 全 null → null，有值求和', () => {
  assert.equal(statsFromProjects([{ token: null }, { token: null }]).totalToken, null)
  assert.equal(statsFromProjects([{ token: 100 }, { token: null }, { token: 200 }]).totalToken, 300)
})

/** fake React：模拟组件机制——h(FunctionComponent, props) 执行组件体
 * （记录嵌套 h 调用），h('div', ...) 记录调用（组件渲染测试）。 */
function fakeReact() {
  const calls = []
  const h = (type, props, ...children) => {
    if (typeof type === 'function') return type(props ?? {}, ...children) // 渲染函数组件
    calls.push({ type, props: props ?? {}, children: children.flat() })
    return { type, props, children }
  }
  return { createElement: h, calls }
}

test('组件渲染（fakeReact）：空态含 onboarding 文案、错误态含 errorText', () => {
  const react = fakeReact()
  const ProjectList = createProjectList(react)
  // 空态
  ProjectList({ envelope: { ok: true, data: { projects: [] } }, onCreate: () => {} })
  const texts = JSON.stringify(react.calls)
  assert.match(texts, /还没有项目/)
  assert.match(texts, /新建项目/)
  // 错误态（F1）
  react.calls.length = 0
  ProjectList({ envelope: { ok: false, code: 'registry-unavailable', message: 'boom' }, onRetry: () => {} })
  assert.match(JSON.stringify(react.calls), /注册表不可用/)
  assert.match(JSON.stringify(react.calls), /重试/)
})

test('组件渲染（fakeReact）：项目卡渲染 + key + 统计带', () => {
  const react = fakeReact()
  const ProjectList = createProjectList(react)
  ProjectList({ envelope: { ok: true, data: { projects } }, onSelect: () => {} })
  const texts = JSON.stringify(react.calls)
  assert.match(texts, /meter-app/)
  assert.match(texts, /战术 DDD/)
  assert.match(texts, /共 3/)
  assert.match(texts, /完成 1/)
  // key 存在（React 警告防御）
  const cardWrappers = react.calls.filter((c) => c.type === 'div' && c.props.key != null)
  assert.ok(cardWrappers.length >= 3)
})

test('partial 归因条：code + field（用户可定位）', () => {
  const react = fakeReact()
  const ProjectList = createProjectList(react)
  ProjectList({
    envelope: {
      ok: true, data: { projects: [] },
      missing: [{ code: 'not-generated', field: 'docs/state.md' }],
    },
  })
  assert.match(JSON.stringify(react.calls), /not-generated\(docs\/state\.md\)/)
})

test('组件工厂：无 React 抛错（不静默渲染）', () => {
  assert.throws(() => createProjectList(null), /requires React/)
  const Component = createProjectList({ createElement: () => null })
  assert.equal(typeof Component, 'function')
})
