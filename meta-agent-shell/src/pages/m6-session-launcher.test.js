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

/** 假 readers（readAssetSeq：第 N 次调用返回 ok——模拟轮询到 state.md 出现）。 */
function fakeReaders({ createResult, readAssetSeq = [false], registerResult } = {}) {
  let readCalls = 0
  let registerCalls = 0
  return {
    calls: { read: 0, register: 0 },
    readers: {
      createSession: async () => createResult,
      readAsset: async () => {
        readCalls += 1
        const ok = readAssetSeq[Math.min(readCalls - 1, readAssetSeq.length - 1)]
        return ok
          ? { ok: true, data: { text: '| 阶段 | 状态 |\n|---|---||\n| 0 Bootstrap | ✅ 完成 |' } }
          : { ok: false, code: 'not-generated', message: 'state.md 不存在' }
      },
      appendRegistry: async () => {
        registerCalls += 1
        return registerResult
      },
    },
    stats: () => ({ readCalls, registerCalls }),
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
  const r = await createProjectFlow(input, f.readers, (s) => states.push(s))
  assert.equal(r.ok, true)
  assert.equal(r.data.sessionId, 's1')
  assert.equal(r.data.registered, true)
  assert.deepEqual(states, ['creating', 'creating', 'detecting', 'success'])
  assert.equal(f.stats().readCalls, 3) // 轮询 3 次
  assert.equal(f.stats().registerCalls, 1) // 登记 1 次（外壳侧）
})

test('create 失败 → failed 态透传（写侧码）', async () => {
  const f = fakeReaders({
    createResult: { ok: false, code: 'write-failed', message: 'EACCES mkdir' },
  })
  const states = []
  const r = await createProjectFlow(input, f.readers, (s) => states.push(s))
  assert.equal(r.ok, false)
  assert.equal(r.code, 'write-failed')
  assert.deepEqual(states, ['creating', 'failed'])
  assert.equal(f.stats().readCalls, 0) // 没轮询
})

test('轮询超时 → failed 态（不取消会话——agent 继续跑，可重试检测）', async () => {
  const f = fakeReaders({
    createResult: { ok: true, data: { sessionId: 's1' } },
    readAssetSeq: [false], // state.md 永不出现
    registerResult: { ok: true, data: {} },
  })
  const states = []
  const r = await createProjectFlow(
    { ...input, timeoutMs: 50, pollIntervalMs: 10 }, // 测试注入短超时（生产 120s）
    f.readers, (s) => states.push(s))
  assert.equal(r.ok, false)
  assert.equal(r.code, 'read-failed')
  assert.match(r.message, /轮询超时/)
  assert.match(r.detail, /sessionId=s1/) // 会话标识保留（未取消）
  assert.deepEqual(states, ['creating', 'creating', 'failed'])
  assert.equal(f.stats().registerCalls, 0) // 超时没到登记步
})

test('登记失败（F2）→ failed 态 + 重试提示（项目不丢）', async () => {
  const f = fakeReaders({
    createResult: { ok: true, data: { sessionId: 's1' } },
    readAssetSeq: [true], // 第一次就出现
    registerResult: { ok: false, code: 'write-failed', message: 'backend durability 拒绝' },
  })
  const states = []
  const r = await createProjectFlow(input, f.readers, (s) => states.push(s))
  assert.equal(r.ok, false)
  assert.equal(r.code, 'write-failed')
  assert.match(r.detail, /项目已在 workspace，重试登记即可/) // F2：项目不丢
  assert.deepEqual(states, ['creating', 'creating', 'detecting', 'failed'])
})

test('readers 未注入 → read-failed 诚实失败', async () => {
  const states = []
  const r = await createProjectFlow(input, {}, (s) => states.push(s))
  assert.equal(r.ok, false)
  assert.equal(r.code, 'read-failed')
  assert.deepEqual(states, ['failed'])
})
