/**
 * M3 项目列表单测（T1.3 验收）。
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

/** fixture 项目（§3.1 列表视图模型）。 */
const projects = [
  {
    id: 'p1', name: 'meter-app', path: '/w/meter-app',
    currentStep: 5, nodeTitle: '战术 DDD', state: 'in_progress',
    groupState: 'in_progress', progress: { done: 4, total: 5 },
    token: 12000, createdAt: '2026-12-01T00:00:00Z', completedAt: null,
    lastDelivered: null,
  },
  {
    id: 'p2', name: 'billing-api', path: '/w/billing-api',
    currentStep: 14, nodeTitle: '反馈回流', state: 'completed',
    groupState: 'completed', progress: { done: 5, total: 5 },
    token: 30000, createdAt: '2026-11-20T00:00:00Z', completedAt: '2026-12-10T00:00:00Z',
    lastDelivered: 'v1.2.0 交付',
  },
  {
    id: 'p3', name: 'legacy-port', path: '/w/legacy',
    currentStep: 3, nodeTitle: '事件风暴', state: 'rejected',
    groupState: 'rejected', progress: { done: 2, total: 5 },
    token: null, createdAt: '2026-12-12T00:00:00Z', completedAt: null,
    lastDelivered: null,
  },
]

test('listViewState：loading / empty / error / partial / ok 五态', () => {
  assert.equal(listViewState({ pending: true }), 'loading')
  assert.equal(listViewState({ ok: true, data: { projects: [] } }), 'empty')
  assert.equal(listViewState({ ok: false, code: 'registry-unavailable' }), 'error')
  assert.equal(listViewState({ ok: true, data: { projects: [] }, missing: [{ code: 'x' }] }), 'partial')
  assert.equal(listViewState({ ok: true, data: { projects } }), 'ok')
  assert.equal(listViewState(undefined), 'loading')
})

test('F1 与空态语义分开：registry-unavailable → errorText 人话', () => {
  assert.match(errorText('registry-unavailable'), /注册表不可用/)
  assert.match(errorText('read-failed'), /读取失败/)
  assert.match(errorText('unknown-code'), /加载失败/) // 未知码兜底
})

test('项目卡：进行中/完成/驳回回退 三种 + Token null → null（显示 —）', () => {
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

test('统计带：total/completed/running 与源一致', () => {
  const s = statsFromProjects(projects)
  assert.equal(s.total, 3)
  assert.equal(s.completed, 1)
  assert.equal(s.running, 1)
  assert.equal(s.pendingCount, null) // 数据源待 T2.x，不发明
})

test('统计带：中位数（偶数 case——不用均值冒充）', () => {
  // 4 个完成时间：10, 20, 30, 40 → 中位数 (20+30)/2=25，均值 25 相同但语义不同
  const four = [
    { state: 'completed', completedAt: 10, token: null },
    { state: 'completed', completedAt: 20, token: null },
    { state: 'completed', completedAt: 30, token: null },
    { state: 'completed', completedAt: 40, token: null },
  ]
  assert.equal(statsFromProjects(four).medianCompletionTime, 25)
  // 奇数 case：10, 20, 30 → 20
  assert.equal(statsFromProjects([{ completedAt: 10 }, { completedAt: 20 }, { completedAt: 30 }]).medianCompletionTime, 20)
  // 全 null → null（无数据不假装）
  assert.equal(statsFromProjects([{ completedAt: null }, { completedAt: null }]).medianCompletionTime, null)
})

test('统计带：totalToken 全 null → null，有值求和', () => {
  assert.equal(statsFromProjects([{ token: null }, { token: null }]).totalToken, null)
  assert.equal(statsFromProjects([{ token: 100 }, { token: null }, { token: 200 }]).totalToken, 300)
})

test('median：空数组 / 全 null → null', () => {
  assert.equal(median([]), null)
  assert.equal(median([null, null]), null)
  assert.equal(median([5]), 5)
})

test('组件工厂：无 React 抛错（不静默渲染）；注入后返回组件', () => {
  assert.throws(() => createProjectList(null), /requires React/)
  const fakeReact = { createElement: () => null }
  const Component = createProjectList(fakeReact)
  assert.equal(typeof Component, 'function')
  // 组件渲染前未注入即直接 import 纯函数路径不受影响（node 测试只导纯函数）
})
