/**
 * T1.5 详情区三签名组件单测（修复轮：断言值指向权威出处原文）。
 * 运行：node --test src/pages/m4-detail.test.js
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PRD_DIMENSIONS, TACTICAL_SIX, HYGIENE_ITEMS,
  parsePrdGrid, parseTactical, parseHygiene, createDetails,
} from './m4-detail.js'
import { createOverview } from './m4-overview.js'

/** 构造 PRD fixture（表格行 + 标题行两种格式）。 */
const PRD_TEXT = [
  '| D1 产品本质 | 电力交易 |',
  '| D5 指标 | 北极星：网损率 |',
].join('\n')

const TACTICAL_TEXT = [
  '# 读数管理 战术设计',
  '## 聚合',
  '## 状态机',
  '## 表结构',
].join('\n')

const HYGIENE_TEXT = [
  '| 术语一致性 | 通过 |',
  '| R 回链查表 | 待整改 |',
  '| 冲突标严重级 | 阻断 |',
].join('\n')

test('PRD_DIMENSIONS：UI §十一 节点 1 线框原文（11 标签全对）', () => {
  assert.deepEqual(PRD_DIMENSIONS, [
    'D1 产品本质', 'D2 战略', 'D3 用户', 'D4 价值',
    'D5 指标', 'D6 竞品', 'D7 边界', 'D8 非功能',
    'D9 假设', 'D10 MVP', 'D11 约束',
  ])
  // 场景种子/规则种子/复杂度路由不在 D1-D11 内（PRD §7.1）
  assert.ok(!PRD_DIMENSIONS.some((d) => /场景种子|规则种子|复杂度路由/.test(d)))
})

test('TACTICAL_SIX：UI §十一 节点 5 原文（聚合/状态机/表结构/接口契约/不变量/规则回链）', () => {
  assert.deepEqual(TACTICAL_SIX, ['聚合', '状态机', '表结构', '接口契约', '不变量', '规则回链'])
})

test('HYGIENE_ITEMS：PIPELINE §二 阶段 6 九项原文', () => {
  assert.equal(HYGIENE_ITEMS.length, 9)
  assert.deepEqual(HYGIENE_ITEMS, [
    '术语一致性',
    '事件契约交叉核对+六件套完整性门禁',
    'R 回链查表',
    '命令覆盖',
    '跨上下文引用合规',
    '冲突标严重级',
    '待决汇总',
    '证据等级核查',
    '单一事实来源核查',
  ])
})

test('parsePrdGrid：D1 标签是「产品本质」（权威值），缺项 null', () => {
  const grid = parsePrdGrid(PRD_TEXT)
  assert.equal(grid.length, 11)
  assert.equal(grid[0].label, 'D1 产品本质') // 权威标签，非发明的「目标用户」
  assert.equal(grid[0].content, '电力交易')
  assert.equal(grid[1].content, null) // D2 缺
  // 表格行格式（D5 内容在同格）
  assert.equal(grid[4].content, '北极星：网损率') // D5
})

test('parseTactical：按标题行匹配（「重试策略」不误判）', () => {
  const pieces = parseTactical(TACTICAL_TEXT)
  assert.equal(pieces.length, 6)
  assert.equal(pieces[0].present, true) // 聚合
  assert.equal(pieces[1].present, true) // 状态机
  assert.equal(pieces[2].present, true) // 表结构
  assert.equal(pieces[3].present, false) // 接口契约缺
  // 子串误报防御：正文含「约束条件」不算「约束」命中（本例无 ## 约束标题）
  const tricky = parseTactical('# x\n## 聚合\n正文：重试策略与约束条件\n')
  assert.equal(tricky[0].present, true)
  assert.equal(tricky[5].present, false) // 规则回链缺（正文子串不命中）
})

test('parseHygiene：九项 + 三态归一（阻断→fail 红）', () => {
  const items = parseHygiene(HYGIENE_TEXT)
  assert.equal(items.length, 9)
  assert.equal(items[0].status, 'pass') // 术语一致性 通过
  assert.equal(items[2].status, 'partial') // R 回链 待整改
  assert.equal(items[5].status, 'fail') // 冲突标严重级 阻断 → fail（红）
  assert.equal(items[3].status, 'not-generated') // 命令覆盖缺
})

test('parsePrdGrid：标题行格式——内容取下一非空行（标签不当内容）', () => {
  const heading = [
    '## D1 产品本质',
    '电力交易是本质',
    '## D2 战略',
    '区域扩张',
  ].join('\n')
  const grid = parsePrdGrid(heading)
  assert.equal(grid[0].content, '电力交易是本质') // 下一行内容，不是「产品本质」标签
  assert.equal(grid[1].content, '区域扩张')
})

test('parseHygiene：第二项模糊匹配（真实表格第一列不带 +六件套）+ 未通过先判 fail', () => {
  // 真实表格第一列写「事件契约交叉核对」（不带 +六件套完整性门禁）
  const text = [
    '| 术语一致性 | 通过 |',
    '| 事件契约交叉核对 | 未通过 |', // 第二项——精确匹配会失配；「未通过」→ fail 不是 pass
    '| R 回链查表 | 通过 |',
  ].join('\n')
  const items = parseHygiene(text)
  assert.equal(items.length, 9)
  assert.equal(items[0].status, 'pass')
  assert.equal(items[1].status, 'fail') // 第二项匹配上（模糊）+ 未通过 → fail（红）
  assert.equal(items[2].status, 'pass')
  assert.equal(items[4].status, 'not-generated') // 跨上下文引用合规缺
})

test('空/畸形输入 → null（组件渲染琥珀，不崩）', () => {
  assert.equal(parsePrdGrid(''), null)
  assert.equal(parsePrdGrid(null), null)
  assert.equal(parseTactical(''), null)
  assert.equal(parseHygiene(''), null)
})

/** fake React：模拟组件机制（h 函数组件即执行）。 */
function fakeReact() {
  const calls = []
  const h = (type, props, ...children) => {
    if (typeof type === 'function') return type({ ...props, children })
    calls.push({ type, props: props ?? {}, children: children.flat() })
    return { type, props, children }
  }
  return { createElement: h, calls }
}

test('接线（Overview → DetailRouter）：概览详情区渲染 PRD 内容（非占位）', () => {
  const { createElement: h, calls } = fakeReact()
  const Overview = createOverview({ createElement: h })
  const envelope = {
    ok: true,
    data: {
      hero: { groupId: 'g2-product-def', groupTitle: '产品定义', nodeStep: 1, nodeTitle: 'PRD 收敛', state: 'in_progress' },
      groups: [], nodes: [],
      details: { prd: { text: PRD_TEXT, exists: true } },
    },
  }
  Overview({ envelope, projectName: 'meter-app' })
  const texts = JSON.stringify(calls)
  assert.match(texts, /D1 产品本质/) // 权威标签渲染
  assert.match(texts, /电力交易/) // 真实内容
  assert.doesNotMatch(texts, /详情组件未接线/) // 不是占位
})

test('接线（Overview → DetailRouter）：战术多上下文 + hygiene 阻断红', () => {
  const { createElement: h, calls } = fakeReact()
  const Overview = createOverview({ createElement: h })
  const envelope = {
    ok: true,
    data: {
      hero: { groupId: 'g3-design-arch', groupTitle: '设计与架构', nodeStep: 5, nodeTitle: '战术 DDD', state: 'in_progress' },
      groups: [], nodes: [],
      details: {
        tactical: { contexts: [{ name: '读数管理', text: TACTICAL_TEXT }] },
      },
    },
  }
  Overview({ envelope, projectName: 'meter-app' })
  const texts = JSON.stringify(calls)
  assert.match(texts, /读数管理（3\/6）/) // 多上下文聚合行
  assert.match(texts, /表结构 ✓/)
  assert.match(texts, /接口契约 ◆未生成/) // 缺件琥珀
})

test('接线（Overview → DetailRouter）：hygiene 九项渲染 + 阻断红', () => {
  const { createElement: h, calls } = fakeReact()
  const Overview = createOverview({ createElement: h })
  const envelope = {
    ok: true,
    data: {
      hero: { groupId: 'g4-hygiene', groupTitle: '上下文治理', nodeStep: 6, nodeTitle: '上下文治理', state: 'in_progress' },
      groups: [], nodes: [],
      details: { hygiene: { text: HYGIENE_TEXT, exists: true } },
    },
  }
  Overview({ envelope, projectName: 'meter-app' })
  const texts = JSON.stringify(calls)
  assert.match(texts, /术语一致性/)
  assert.match(texts, /R 回链查表/) // PIPELINE 权威项名
  assert.match(texts, /单一事实来源核查/) // 第九项
  assert.match(texts, /阻断/) // fail 红
})

test('组件工厂：无 React 抛错', () => {
  assert.throws(() => createDetails(null), /requires React/)
})
