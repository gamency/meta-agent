/**
 * T1.5 详情区三签名组件单测。
 * 运行：node --test src/pages/m4-detail.test.js
 *
 * fixture：PRD/战术/hygiene 文档内容为**构造 fixture**（fixture 项目尚未产出
 * 这些文档——诚实标注）；缺件琥珀 + 不崩为验收重点。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PRD_DIMENSIONS, TACTICAL_SIX, HYGIENE_ITEMS,
  parsePrdGrid, parseTactical, parseHygiene, createDetails,
} from './m4-detail.js'

/** 构造 PRD fixture（D1/D3/D7 有内容，其余缺）。 */
const PRD_TEXT = [
  '| D1 目标用户 | 电力用户 |',
  '| D3 范围边界 | MVP 三省 |',
  '| D7 复杂度路由 | std |',
].join('\n')

const TACTICAL_TEXT = [
  '# 战术设计',
  '## 事件清单',
  '## 命令清单',
  '## 读模型',
].join('\n')

const HYGIENE_TEXT = [
  '| 术语一致性 | 通过 |',
  '| 事件契约交叉核对 | 待整改 |',
].join('\n')

test('parsePrdGrid：D1–D11 网格，缺项 null（琥珀）', () => {
  const grid = parsePrdGrid(PRD_TEXT)
  assert.equal(grid.length, 11)
  assert.equal(grid[0].key, 'D1')
  assert.equal(grid[0].content, '电力用户')
  assert.equal(grid[1].content, null) // D2 缺 → null
  assert.deepEqual(grid.map((g) => g.key),
    PRD_DIMENSIONS.map((d) => d.split(' ')[0])) // 11 格齐全
})

test('parseTactical：六件套，缺件 not-generated（琥珀）', () => {
  const pieces = parseTactical(TACTICAL_TEXT)
  assert.equal(pieces.length, 6)
  assert.equal(pieces[0].present, true) // 事件清单
  assert.equal(pieces[2].present, true) // 读模型
  assert.equal(pieces[3].present, false) // 策略缺
  assert.equal(pieces[3].status, 'not-generated')
})

test('parseHygiene：七项总表，缺项 not-generated', () => {
  const items = parseHygiene(HYGIENE_TEXT)
  assert.equal(items.length, 7)
  assert.equal(items[0].status, '通过')
  assert.equal(items[1].status, '待整改')
  assert.equal(items[2].status, 'not-generated') // 六件套完整性缺
})

test('空/畸形输入 → null（组件渲染琥珀，不崩）', () => {
  assert.equal(parsePrdGrid(''), null)
  assert.equal(parsePrdGrid(null), null)
  assert.equal(parseTactical(''), null)
  assert.equal(parseHygiene(''), null)
})

test('组件渲染（fakeReact）：缺件琥珀 + 有内容正常', () => {
  const calls = []
  const h = (type, props, ...children) => {
    if (typeof type === 'function') return type({ ...props, children })
    calls.push({ type, props: props ?? {}, children: children.flat() })
    return { type, props, children }
  }
  const DetailRouter = createDetails({ createElement: h })
  // PRD 详情（step 1 + assets.prd）
  DetailRouter({ step: 1, assets: { prd: { text: PRD_TEXT, exists: true } } })
  const texts = JSON.stringify(calls)
  assert.match(texts, /D1 目标用户/)
  assert.match(texts, /电力用户/)
  assert.match(texts, /未生成/) // D2 等缺件琥珀
  // 缺件态（exists false → 琥珀整块）
  calls.length = 0
  DetailRouter({ step: 1, assets: { prd: { text: '', exists: false } } })
  assert.match(JSON.stringify(calls), /PRD 未生成（琥珀缺件）/)
  // 未接线步骤占位
  calls.length = 0
  DetailRouter({ step: 9, assets: {} })
  assert.match(JSON.stringify(calls), /详情组件未接线/)
})

test('组件工厂：无 React 抛错', () => {
  assert.throws(() => createDetails(null), /requires React/)
})
