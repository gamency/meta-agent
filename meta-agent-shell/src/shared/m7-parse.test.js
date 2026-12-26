/**
 * M7 解析层单测（T1.1 验收）。
 * 运行：node --test src/shared/m7-parse.test.js
 *
 * fixture 策略（可移植，全部在 __fixtures__/）：
 * - state.md / scaffold-manifest.md / bootstrap-config.json：
 *   state.md 与 scaffold-manifest.md 为真实 fixture（源自 /mnt/ai-storage/Meta-Agent/docs/，
 *   L3 格式合规，Meta-Agent 项目自身 workspace）；bootstrap-config.json 为构造 fixture
 *   （本机无该文件，按 L3/S4 约定构造，key 名以技术设计文档 §3.4 为准）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { parseState, parseConfig, parseScaffold } from './m7-parse.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const FX = join(HERE, '__fixtures__')
const REAL_STATE = readFileSync(join(FX, 'state.md'), 'utf8')
const REAL_SCAFFOLD = readFileSync(join(FX, 'scaffold-manifest.md'), 'utf8')
const CONSTRUCTED_CONFIG = readFileSync(join(FX, 'bootstrap-config.json'), 'utf8')

test('真实 fixture：state.md 解析出 10 节点 + 5 组（PRD 组定义）', () => {
  const r = parseState({ text: REAL_STATE, exists: true, context: { currentStep: 0 } })
  assert.equal(r.ok, true)
  assert.equal(r.schemaVersion, 1)
  assert.equal(r.data.nodes.length, 10)
  assert.equal(r.data.groups.length, 5)
  assert.equal(r.data.nodes[0].twoState, 'completed')
  assert.equal(r.data.nodes[0].fiveState, 'completed')
  // PRD 组定义核对：g1 准备（节点 0 完成）→ completed；g5 开发交付（fixture 无 10–14 行）→ empty
  const g1 = r.data.groups.find((g) => g.id === 'g1-prep')
  assert.equal(g1.state, 'completed')
  assert.deepEqual(g1.progress, { done: 1, total: 1 })
  const g5 = r.data.groups.find((g) => g.id === 'g5-delivery')
  assert.equal(g5.state, 'empty')
})

test('真实 fixture：scaffold-manifest.md 解析出文件与目录清单', () => {
  const r = parseScaffold({ text: REAL_SCAFFOLD, exists: true })
  assert.equal(r.ok, true)
  assert.equal(r.schemaVersion, 1)
  assert.ok(r.data.files.length >= 7)
  assert.ok(r.data.dirs.length >= 10)
  assert.equal(r.data.files[0].path, 'AGENTS.md')
})

test('真实 fixture：bootstrap-config.json（构造）解析出配置对象', () => {
  const r = parseConfig({ text: CONSTRUCTED_CONFIG, exists: true })
  assert.equal(r.ok, true)
  assert.equal(r.schemaVersion, 1)
  assert.equal(r.data.delivery, 'web')
  assert.equal(r.data.flags.memory, true)
  assert.equal(r.data.flags.pipeline, true)
  assert.deepEqual(r.missing, [])
})

test('六类归因（解析层判三类）：not-generated', () => {
  const r = parseState({ text: '', exists: false })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'not-generated')
  assert.equal(r.schemaVersion, 1)
})

test('六类归因（解析层判三类）：parse-failed（表格头缺列）', () => {
  const bad = '# state\n\n| 阶段 | 断点 |\n|---|---|\n| 1 产品 | — |\n'
  const r = parseState({ text: bad, exists: true })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'parse-failed')
  assert.match(r.detail, /缺列/)
})

test('六类归因（解析层判三类）：parse-failed（JSON 坏）', () => {
  const r = parseConfig({ text: '{bad json', exists: true })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'parse-failed')
  assert.match(r.detail, /JSON 解析失败/)
})

test('六类归因（解析层判三类）：field-missing（必填字段空）', () => {
  const r = parseConfig({ text: JSON.stringify({ schema: 'meta-agent-config/1' }), exists: true })
  assert.equal(r.ok, true) // 文件级成功，missing 非空
  assert.equal(r.missing.length, 2)
  assert.equal(r.missing[0].code, 'field-missing')
  assert.equal(r.missing[0].field, 'delivery')
  assert.ok(r.missing[0].detail)
})

test('畸形输入不抛：空文件 / 空文本 / 非文本', () => {
  assert.doesNotThrow(() => parseState({ text: '', exists: true }))
  assert.doesNotThrow(() => parseState({ text: '   ', exists: true }))
  assert.doesNotThrow(() => parseScaffold({ text: null, exists: true }))
  const r = parseState({ text: '', exists: true })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'parse-failed')
})

test('state.md 步骤重复 → parse-failed（10.2 唯一性校验——每步必须唯一）', () => {
  // 主会话推进时重复追加「⏳ 未开始」行——12/13 各出现两次（Step 10.1 实证）
  const md = [
    '| 阶段 | 状态 | 断点 | 证据 |',
    '|---|---|---|---|',
    '| 10 执行 | ✅ 完成 | — | docs/x |',
    '| 12 构建部署 | ✅ 完成 | — | docs/y |',
    '| 13 交付验收 | 🔄 进行中 | 断点 | docs/z |',
    '| 12 构建部署 | ⏳ 未开始 | — | — |', // 重复 12
    '| 13 交付验收 | ⏳ 未开始 | — | — |', // 重复 13
    '| 14 反馈回流 | ⏳ 未开始 | — | — |',
  ].join('\n')
  const r = parseState({ text: md, exists: true, context: {} })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'parse-failed')
  assert.match(r.detail, /步骤重复/)
  assert.match(r.detail, /step 12/)
  assert.match(r.detail, /step 13/)
})

test('组聚合：驳回>进行中>未开始>完成', () => {
  const md = [
    '| 阶段 | 状态 | 断点 | 证据 |',
    '|---|---|---|---|',
    '| 1 PRD 收敛 | ✅ 完成 | — | — |',
    '| 2 UI 原型 | ⏳ 进行中 | — | — |',
    '| 3 事件风暴 | ⏳ 未开始 | — | — |',
  ].join('\n')
  const r = parseState({ text: md, exists: true, context: { currentStep: 3 } })
  assert.equal(r.ok, true)
  const g2 = r.data.groups.find((g) => g.id === 'g2-product-def')
  assert.equal(g2.state, 'in_progress')
  assert.deepEqual(g2.progress, { done: 1, total: 2 })
})

test('组聚合：组内驳回 → 组驳回（gateVerdict 派生）', () => {
  const md = [
    '| 阶段 | 状态 | 断点 | 证据 |',
    '|---|---|---|---|',
    '| 1 PRD 收敛 | ✅ 完成 | — | — |',
    '| 2 UI 原型 | ✅ 完成 | — | — |',
  ].join('\n')
  const r = parseState({
    text: md, exists: true,
    context: { currentStep: 2, gateVerdict: { rejectedSteps: [2] } },
  })
  assert.equal(r.ok, true)
  const node2 = r.data.nodes.find((n) => n.step === 2)
  assert.equal(node2.fiveState, 'rejected')
  const g2 = r.data.groups.find((g) => g.id === 'g2-product-def')
  assert.equal(g2.state, 'rejected')
})

test('组聚合（回归）：全不适用 → 组不适用，不误判 completed', () => {
  const md = [
    '| 阶段 | 状态 | 断点 | 证据 |',
    '|---|---|---|---|',
    '| 1 PRD 收敛 | ⏳ 未开始 | — | — |',
    '| 2 UI 原型 | ⏳ 未开始 | — | — |',
  ].join('\n')
  const r = parseState({
    text: md, exists: true,
    context: { currentStep: 0, typeDisabledSteps: [1, 2] },
  })
  assert.equal(r.ok, true)
  const g2 = r.data.groups.find((g) => g.id === 'g2-product-def')
  assert.equal(g2.state, 'not-applicable')
})

test('五态派生：文件未开始 → not-started；type-disabled → 不适用 + reason', () => {
  const md = [
    '| 阶段 | 状态 | 断点 | 证据 |',
    '|---|---|---|---|',
    '| 1 PRD 收敛 | ✅ 完成 | — | — |',
    '| 2 UI 原型 | ⏳ 未开始 | — | — |',
  ].join('\n')
  const r = parseState({ text: md, exists: true, context: { currentStep: 1 } })
  const node2 = r.data.nodes.find((n) => n.step === 2)
  assert.equal(node2.fiveState, 'not-started')
  // type-disabled：M5 判后经 context.typeDisabledSteps 传入，解析层派生为不适用
  const r2 = parseState({
    text: md, exists: true,
    context: { currentStep: 1, typeDisabledSteps: [2] },
  })
  const node2d = r2.data.nodes.find((n) => n.step === 2)
  assert.equal(node2d.fiveState, 'not-applicable')
  assert.equal(node2d.attribution, 'type-disabled')
  assert.equal(node2d.notApplicableReason, 'type-disabled')
})

test('五态派生（缝隙 1）：skipped-optional 注入 → not-applicable + reason', () => {
  const md = [
    '| 阶段 | 状态 | 断点 | 证据 |',
    '|---|---|---|---|',
    '| 1 PRD 收敛 | ✅ 完成 | — | — |',
    '| 2 UI 原型 | ⏳ 未开始 | — | — |',
  ].join('\n')
  const r = parseState({
    text: md, exists: true,
    context: { currentStep: 1, skippedOptionalSteps: [2] },
  })
  const node2 = r.data.nodes.find((n) => n.step === 2)
  assert.equal(node2.fiveState, 'not-applicable')
  assert.equal(node2.notApplicableReason, 'skipped-optional')
  // 两种原因在数据层可区分（PRD §7.1 悬停显示原因）
  const r2 = parseState({
    text: md, exists: true,
    context: { currentStep: 1, typeDisabledSteps: [2] },
  })
  assert.notEqual(r2.data.nodes[1].notApplicableReason, 'skipped-optional')
})

test('parseConfig：intake/docPath 显式提取（Fresh 缺省 null，非必填）', () => {
  const takeover = JSON.stringify({
    schema: 'meta-agent-config/1', delivery: 'web', complexity: 'std',
    intake: { source: 'handover' }, docPath: 'docs/intake/',
  })
  const r = parseConfig({ text: takeover, exists: true })
  assert.equal(r.ok, true)
  assert.deepEqual(r.data.intake, { source: 'handover' })
  assert.equal(r.data.docPath, 'docs/intake/')
  const fresh = parseConfig({ text: CONSTRUCTED_CONFIG, exists: true })
  assert.equal(fresh.data.intake, null)
  assert.equal(fresh.data.docPath, null)
  assert.equal(fresh.missing.length, 0)
})

test('context.groups 覆盖防误用：与 PRD 5 组不一致时 warn', () => {
  const md = '| 阶段 | 状态 | 断点 | 证据 |\n|---|---|---|---|\n| 1 PRD 收敛 | ✅ 完成 | — | — |\n'
  const origWarn = console.warn
  const warnings = []
  console.warn = (msg) => warnings.push(msg)
  try {
    parseState({ text: md, exists: true, context: { groups: [{ id: 'x', title: '错', stages: [1] }] } })
    assert.equal(warnings.length, 1)
    assert.match(warnings[0], /context\.groups/)
    // 与 PRD 一致时不 warn
    parseState({ text: md, exists: true })
    assert.equal(warnings.length, 1)
  } finally {
    console.warn = origWarn
  }
})

test('状态列值无法识别 → field-missing 归因，不静默降级', () => {
  const md = [
    '| 阶段 | 状态 | 断点 | 证据 |',
    '|---|---|---|---|',
    '| 1 PRD 收敛 | 待审批 | — | — |',
  ].join('\n')
  const r = parseState({ text: md, exists: true })
  assert.equal(r.ok, true) // 文件级成功，行级归因
  assert.equal(r.missing.length, 1)
  assert.equal(r.missing[0].code, 'field-missing')
  assert.equal(r.missing[0].field, '状态')
  assert.match(r.missing[0].detail, /待审批/)
  // 节点兜底渲染 not-started，但归因可见（PRD §9）
  assert.equal(r.data.nodes[0].twoState, 'not-started')
})

test('schemaVersion：每个输出都带、值正确', () => {
  for (const r of [
    parseState({ text: REAL_STATE, exists: true }),
    parseConfig({ text: CONSTRUCTED_CONFIG, exists: true }),
    parseScaffold({ text: REAL_SCAFFOLD, exists: true }),
    parseState({ text: '', exists: false }),
    parseConfig({ text: 'oops', exists: true }),
  ]) {
    assert.equal(r.schemaVersion, 1)
  }
})
