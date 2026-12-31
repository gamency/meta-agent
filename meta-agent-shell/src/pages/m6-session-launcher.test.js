/**
 * M6 新建链路编排单测（T2.4 验收）。
 * 运行：node --test src/pages/m6-session-launcher.test.js
 *
 * 假 readers：createSession/readAsset/appendRegistry——轮询序列可控
 * （readAsset 第 N 次返回 ok 模拟 state.md 出现）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createProjectFlow, FLOW_TIMEOUT_MS } from './m6-session-launcher.js'

/** 假 readers（readAssetSeq：第 N 次调用返回 ok——模拟轮询到 state.md 出现）。
 * 13：自检需要 scaffold/config——fakeReaders 按 relPath 返回对应内容。 */
function fakeReaders({ createResult, readAssetSeq = [false], registerResult, stateText } = {}) {
  let readCalls = 0
  let registerCalls = 0
  let createCalls = 0
  return {
    calls: { read: 0, register: 0 },
    readers: {
      createSession: async () => { createCalls += 1; return createResult },
      readAsset: async (_ctx, _path, relPath) => {
        readCalls += 1
        const ok = readAssetSeq[Math.min(readCalls - 1, readAssetSeq.length - 1)]
        if (relPath === 'docs/scaffold-manifest.md') {
          return { ok: true, data: { text: stateText?.scaffold ?? '# scaffold\n## 文件\n| AGENTS.md | 宪法 |\n## 目录\n| docs/prd/ | PRD |' } }
        }
        if (relPath === 'docs/bootstrap-config.json') {
          return { ok: true, data: { text: stateText?.config ?? '{"schema":"meta-agent-config/1","delivery":"web","complexity":"standard"}' } }
        }
        return ok
          ? { ok: true, data: { text: stateText?.state ?? '| 阶段 | 状态 |\n|---|---|\n| 0 Bootstrap | ✅ 完成 |' } }
          : { ok: false, code: 'not-generated', message: 'state.md 不存在' }
      },
      appendRegistry: async () => {
        registerCalls += 1
        return registerResult
      },
    },
    stats: () => ({ readCalls, registerCalls, createCalls }),
  }
}

const input = { cwd: '/w/new', projectName: 'meter-app', config: { schema: 'meta-agent-config/1' } }

test('成功链路：create → 轮询到 state.md → appendRegistry → success', async () => {
  const f = fakeReaders({
    createResult: { ok: true, data: { sessionId: 's1' } },
    readAssetSeq: [false, false, true], // 第 3 次轮询到 state.md
    registerResult: { ok: true, data: { key: 'meter-app' } },
  })
  const states = []
  const r = await createProjectFlow(null, input, f.readers, (s) => states.push(s))
  assert.equal(r.ok, true)
  assert.equal(r.data.sessionId, 's1')
  assert.equal(r.data.registered, true)
  assert.deepEqual(states, ['creating', 'creating', 'detecting', 'detecting', 'success']) // 13：自检加一个 detecting
  assert.equal(f.stats().readCalls, 5) // 轮询 3 次 + 自检 scaffold/config 2 次
  assert.equal(f.stats().registerCalls, 1) // 登记 1 次（外壳侧）
})

test('create 失败 → failed 态透传（写侧码）', async () => {
  const f = fakeReaders({
    createResult: { ok: false, code: 'write-failed', message: 'EACCES mkdir' },
  })
  const states = []
  const r = await createProjectFlow(null, input, f.readers, (s) => states.push(s))
  assert.equal(r.ok, false)
  assert.equal(r.code, 'write-failed')
  assert.deepEqual(states, ['creating', 'failed'])
  assert.equal(f.stats().readCalls, 0) // 没轮询
})

test('轮询超时 → 仍登记项目（成功 + stateDetected:false，不阻塞显示）', async () => {
  // 用户反馈实证：agent 实际需 ~10 分钟，300s 窗口不够——但项目/会话已创建，
  // 不该不显示。超时 ≠ 失败：仍登记项目（state 标记待续），列表能显示。
  const f = fakeReaders({
    createResult: { ok: true, data: { sessionId: 's1' } },
    readAssetSeq: [false], // state.md 永不出现
    registerResult: { ok: true, data: {} },
  })
  const states = []
  const r = await createProjectFlow(
    null, { ...input, timeoutMs: 50, pollIntervalMs: 10 }, // 测试注入短超时
    f.readers, (s) => states.push(s))
  assert.equal(r.ok, true) // 超时 ≠ 失败——仍登记
  assert.equal(r.data.sessionId, 's1')
  assert.equal(r.data.registered, true)
  assert.equal(r.data.stateDetected, false) // state.md 未在窗口内出现——标记待续
  assert.match(r.data.record.name, /meter-app/)
  assert.deepEqual(states, ['creating', 'creating', 'detecting', 'success']) // 超时路径不经自检（无 detecting）
  assert.equal(f.stats().registerCalls, 1) // 超时路径仍登记
})

test('重试检测：回传 sessionId 跳过 create（不重复创建会话）', async () => {
  const f = fakeReaders({
    createResult: { ok: true, data: { sessionId: 's1' } },
    readAssetSeq: [true], // state.md 已出现
    registerResult: { ok: true, data: { key: 'meter-app' } },
  })
  const states = []
  // 重试：_retry + sessionId 回传——createSession 不该被调
  const r = await createProjectFlow(
    null, { ...input, _retry: true, sessionId: 's1' },
    f.readers, (s) => states.push(s))
  assert.equal(r.ok, true)
  assert.equal(f.stats().createCalls, 0) // create 没被调（跳过——强断言，非 ?? 0）
  assert.deepEqual(states, ['detecting', 'detecting', 'detecting', 'success']) // retry: detecting + 13 自检 detecting
})

test('登记失败（F2）→ failed 态 + 重试提示（项目不丢）', async () => {
  const f = fakeReaders({
    createResult: { ok: true, data: { sessionId: 's1' } },
    readAssetSeq: [true], // 第一次就出现
    registerResult: { ok: false, code: 'write-failed', message: 'backend durability 拒绝' },
  })
  const states = []
  const r = await createProjectFlow(null, input, f.readers, (s) => states.push(s))
  assert.equal(r.ok, false)
  assert.equal(r.code, 'write-failed')
  assert.equal(r.data.sessionId, 's1') // 重试回传
  assert.deepEqual(states, ['creating', 'creating', 'detecting', 'detecting', 'failed'])
})

test('readers 未注入 → read-failed 诚实失败', async () => {
  const states = []
  const r = await createProjectFlow(null, input, {}, (s) => states.push(s))
  assert.equal(r.ok, false)
  assert.equal(r.code, 'read-failed')
  assert.deepEqual(states, ['failed'])
})

// === 13：bootstrap 后契约自检（9 条用例）===

test('13-1 正常 bootstrap：state/scaffold/config 都可解析 → 登记成功', async () => {
  const f = fakeReaders({
    createResult: { ok: true, data: { sessionId: 's1' } },
    readAssetSeq: [true],
    registerResult: { ok: true, data: {} },
  })
  const r = await createProjectFlow(null, input, f.readers, () => {})
  assert.equal(r.ok, true)
  assert.equal(r.data.stateDetected, true)
  assert.equal(f.stats().registerCalls, 1)
})

test('13-2 state.md 步骤重复 → parse-failed，不登记', async () => {
  const dupState = '| 阶段 | 状态 |\n|---|---|\n| 12 构建部署 | ✅ 完成 |\n| 12 构建部署 | ⏳ 未开始 |'
  const f = fakeReaders({
    createResult: { ok: true, data: { sessionId: 's1' } },
    readAssetSeq: [true],
    registerResult: { ok: true, data: {} },
    stateText: { state: dupState },
  })
  const r = await createProjectFlow(null, input, f.readers, () => {})
  assert.equal(r.ok, false)
  assert.equal(r.code, 'parse-failed')
  assert.match(r.message, /state.md 契约自检失败/)
  assert.equal(r.data.sessionId, 's1') // 供 retryDetection
  assert.equal(f.stats().registerCalls, 0) // 不登记
})

test('13-3 state.md 缺表格头 → parse-failed，不登记', async () => {
  const noHeader = '# state\n- **当前阶段**: 1'
  const f = fakeReaders({
    createResult: { ok: true, data: { sessionId: 's1' } },
    readAssetSeq: [true],
    registerResult: { ok: true, data: {} },
    stateText: { state: noHeader },
  })
  const r = await createProjectFlow(null, input, f.readers, () => {})
  assert.equal(r.ok, false)
  assert.equal(r.code, 'parse-failed')
  assert.equal(f.stats().registerCalls, 0)
})

test('13-4 scaffold-manifest.md 未生成 → not-generated，不登记', async () => {
  const f = fakeReaders({
    createResult: { ok: true, data: { sessionId: 's1' } },
    readAssetSeq: [true],
    registerResult: { ok: true, data: {} },
  })
  // scaffold 返回 not-generated
  f.readers.readAsset = async (_ctx, _path, relPath) => {
    if (relPath === 'docs/scaffold-manifest.md') {
      return { ok: false, code: 'not-generated', message: 'scaffold 未生成' }
    }
    return { ok: true, data: { text: '| 阶段 | 状态 |\n|---|---|\n| 0 Bootstrap | ✅ 完成 |' } }
  }
  const r = await createProjectFlow(null, input, f.readers, () => {})
  assert.equal(r.ok, false)
  assert.equal(r.code, 'not-generated')
  assert.match(r.message, /scaffold-manifest.md 未生成/)
  assert.equal(f.stats().registerCalls, 0)
})

test('13-5 config JSON 非法 → parse-failed，不登记', async () => {
  const f = fakeReaders({
    createResult: { ok: true, data: { sessionId: 's1' } },
    readAssetSeq: [true],
    registerResult: { ok: true, data: {} },
    stateText: { config: '{bad json' },
  })
  const r = await createProjectFlow(null, input, f.readers, () => {})
  assert.equal(r.ok, false)
  assert.equal(r.code, 'parse-failed')
  assert.match(r.message, /bootstrap-config.json 契约自检失败/)
  assert.equal(f.stats().registerCalls, 0)
})

test('13-6 config 缺 delivery → field-missing，不登记', async () => {
  const f = fakeReaders({
    createResult: { ok: true, data: { sessionId: 's1' } },
    readAssetSeq: [true],
    registerResult: { ok: true, data: {} },
    stateText: { config: '{"schema":"meta-agent-config/1","complexity":"standard"}' }, // 缺 delivery
  })
  const r = await createProjectFlow(null, input, f.readers, () => {})
  assert.equal(r.ok, false)
  assert.equal(r.code, 'field-missing')
  assert.match(r.message, /缺少必填字段/)
  assert.equal(f.stats().registerCalls, 0)
})

test('13-7 超时路径：state.md 始终未生成 → stateDetected:false 登记（不触发自检）', async () => {
  const f = fakeReaders({
    createResult: { ok: true, data: { sessionId: 's1' } },
    readAssetSeq: [false], // 始终未出现
    registerResult: { ok: true, data: {} },
  })
  const r = await createProjectFlow(null, { ...input, timeoutMs: 50, pollIntervalMs: 10 }, f.readers, () => {})
  assert.equal(r.ok, true) // 超时仍登记（state 待续）
  assert.equal(r.data.stateDetected, false)
  assert.equal(f.stats().registerCalls, 1) // 超时路径登记（不经过自检）
})

test('13-8 自检失败后 retryDetection：主会话修复 state.md 后 → 自检通过、登记成功', async () => {
  // 第一次：state 重复 → 自检失败
  const dupState = '| 阶段 | 状态 |\n|---|---|\n| 12 构建部署 | ✅ 完成 |\n| 12 构建部署 | ⏳ 未开始 |'
  const f = fakeReaders({
    createResult: { ok: true, data: { sessionId: 's1' } },
    readAssetSeq: [true],
    registerResult: { ok: true, data: {} },
    stateText: { state: dupState },
  })
  const r1 = await createProjectFlow(null, input, f.readers, () => {})
  assert.equal(r1.ok, false)
  assert.equal(r1.code, 'parse-failed')
  // 修复 state.md 后 retry（_retry 跳过 create）
  f.readers.readAsset = async (_ctx, _path, relPath) => {
    if (relPath === 'docs/scaffold-manifest.md') {
      return { ok: true, data: { text: '# scaffold\n## 文件\n| AGENTS.md | 宪法 |' } }
    }
    if (relPath === 'docs/bootstrap-config.json') {
      return { ok: true, data: { text: '{"schema":"meta-agent-config/1","delivery":"web","complexity":"standard"}' } }
    }
    return { ok: true, data: { text: '| 阶段 | 状态 |\n|---|---|\n| 0 Bootstrap | ✅ 完成 |' } }
  }
  const states = []
  const r2 = await createProjectFlow(null, { ...input, _retry: true, sessionId: 's1' }, f.readers, (s) => states.push(s))
  assert.equal(r2.ok, true) // 修复后自检通过、登记成功
  assert.equal(r2.data.stateDetected, true)
  assert.equal(f.stats().createCalls, 1) // 只有第一次 create（retry 跳过）
})

test('13-9 登记失败后 retryDetection：duplicate-key → 不重走 create', async () => {
  const f = fakeReaders({
    createResult: { ok: true, data: { sessionId: 's1' } },
    readAssetSeq: [true],
    registerResult: { ok: false, code: 'duplicate-key', message: '项目已登记' },
  })
  const r = await createProjectFlow(null, input, f.readers, () => {})
  assert.equal(r.ok, false)
  assert.equal(r.code, 'duplicate-key')
  assert.equal(r.data.sessionId, 's1')
  // retry 跳过 create
  const r2 = await createProjectFlow(null, { ...input, _retry: true, sessionId: 's1' }, f.readers, () => {})
  assert.equal(r2.code, 'duplicate-key') // 仍 duplicate（项目已登记）
  assert.equal(f.stats().createCalls, 1) // 只第一次 create
})
