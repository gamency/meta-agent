/**
 * M10 会话创建单测（T2.3 验收）。
 * 运行：node --test src/host/m10-sessions.test.js
 *
 * 假 ctx：sessionController.create/resolveAgent + sessions.flush + agent.followup。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createProjectSession, openNodeSession } from './m10-sessions.js'

/** 假 ctx（created/agent 可控；各步可抛错模拟失败）。 */
function fakeCtx({ createThrow, resolveThrow, noAgent, followupThrow, flushThrow } = {}) {
  const calls = { followup: [], flush: [] }
  const agent = {
    followup: async (msg) => { calls.followup.push(msg); if (followupThrow) throw new Error('followup boom') },
    session: { id: 'sess-1' },
  }
  return {
    calls,
    ctx: {
      sessionController: {
        list: async () => ({ items: [] }), // 找已有会话（空——走新建路径）
        create: async (input) => {
          if (createThrow) throw new Error(createThrow)
          return { sessionId: 'sess-1', agentPreset: 'standard' }
        },
        resolveAgent: async (sid) => {
          if (resolveThrow) throw new Error(resolveThrow)
          return noAgent ? { error: 'no agent' } : { agent }
        },
      },
      sessions: {
        flush: async (session) => { calls.flush.push(session); if (flushThrow) throw new Error(flushThrow) },
      },
    },
  }
}

const config = { schema: 'meta-agent-config/1', delivery: 'web' }

test('createProjectSession：create → resolveAgent → followup → flush 全链路', async () => {
  const { ctx, calls } = fakeCtx()
  const r = await createProjectSession(ctx, { cwd: '/w/new', config })
  assert.equal(r.ok, true)
  assert.equal(r.data.sessionId, 'sess-1')
  assert.equal(r.data.agentPreset, 'standard')
  assert.equal(calls.followup.length, 1) // followup 投了
  assert.equal(calls.flush.length, 1) // flush 调了（不 flush 不持久化）
  // 结构化 prompt（D10）
  const text = calls.followup[0].content.map((c) => c.text).join('\n')
  assert.match(text, /<!--meta-agent-config/)
  assert.match(text, /"delivery":\s*"web"/) // JSON 块完整
})

test('createProjectSession：create 失败 → 写侧码 write-failed（透传不吞）', async () => {
  const { ctx } = fakeCtx({ createThrow: 'EACCES: mkdir /w/new' })
  const r = await createProjectSession(ctx, { cwd: '/w/new', config })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'write-failed') // create 是写操作——写侧码（不是读侧码）
  assert.match(r.message, /EACCES: mkdir/) // S4：mkdir 阶段报错透传
})

test('createProjectSession：resolveAgent 失败 → read-failed 归因', async () => {
  const { ctx } = fakeCtx({ resolveThrow: 'agent gone' })
  const r = await createProjectSession(ctx, { cwd: '/w/new', config })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'read-failed')
  assert.match(r.message, /resolveAgent 失败/)
})

test('createProjectSession：resolveAgent 返回错误（无 agent）→ read-failed', async () => {
  const { ctx } = fakeCtx({ noAgent: true })
  const r = await createProjectSession(ctx, { cwd: '/w/new', config })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'read-failed')
  assert.match(r.message, /无法获取 agent handle/)
})

test('createProjectSession：followup 失败 → write-failed（不抛）', async () => {
  const { ctx } = fakeCtx({ followupThrow: 'followup boom' })
  const r = await createProjectSession(ctx, { cwd: '/w/new', config })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'write-failed')
})

test('createProjectSession：flush 失败 → write-failed（不 flush 不持久化的失败显式）', async () => {
  const { ctx } = fakeCtx({ flushThrow: 'flush boom' })
  const r = await createProjectSession(ctx, { cwd: '/w/new', config })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'write-failed')
  assert.match(r.message, /sessions.flush 失败/)
})

test('createProjectSession：sessionController/sessions 缺失 → write-failed（写操作做不了）', async () => {
  const r = await createProjectSession({}, { cwd: '/w/new', config })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'write-failed') // sessionController 不可用 = 写操作做不了
  assert.match(r.message, /sessionController 不可用/)
  const r2 = await createProjectSession({ sessionController: { create: async () => ({}), resolveAgent: async () => ({}) } }, { cwd: '/w/new', config })
  assert.equal(r2.code, 'write-failed') // sessions.flush 缺失
})

test('createProjectSession：create 返回无 sessionId → write-failed（写操作返回不合契约）', async () => {
  const ctx = {
    sessionController: {
      create: async () => ({}),
      resolveAgent: async () => ({ agent: { followup: async () => {}, session: {} } }),
    },
    sessions: { flush: async () => {} },
  }
  const r = await createProjectSession(ctx, { cwd: '/w/new', config })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'write-failed') // create 写操作返回不合契约——写侧码
})

test('openNodeSession：参数缺失 → schema-rejected（写操作参数不合契约）', async () => {
  const { ctx } = fakeCtx()
  const r = await openNodeSession(ctx, { projectPath: '/w/p' }) // 缺 nodeId
  assert.equal(r.ok, false)
  assert.equal(r.code, 'schema-rejected')
  const r2 = await openNodeSession(ctx, { nodeId: 5 }) // 缺 projectPath
  assert.equal(r2.code, 'schema-rejected')
})

test('openNodeSession：prompt 带打开节点指令（不含 bootstrap——T2.4 真机修复）', async () => {
  const { ctx, calls } = fakeCtx()
  const r = await openNodeSession(ctx, { projectPath: '/w/p', nodeId: 5 })
  assert.equal(r.ok, true)
  const text = calls.followup[0].content.map((c) => c.text).join('\n')
  assert.match(text, /open-node/)
  assert.match(text, /"nodeId":5/)
  assert.doesNotMatch(text, /请按下面的结构化配置块执行 bootstrap/) // 数据风险修复：不含 bootstrap 指令模板
  assert.match(text, /不要执行 bootstrap/) // 明确禁止重跑（禁令文本保留）
})

test('openNodeSession：找已有会话复用（resume 语义——不重复创建）', async () => {
  const agent = { followup: async () => {}, session: { id: 'sess-old' } }
  const ctx = {
    sessionController: {
      list: async () => ({ items: [{ sessionId: 'sess-old', cwd: '/w/p', blank: false, running: false }] }),
      resolveAgent: async () => ({ agent }),
      create: async () => { throw new Error('不应被调用') },
    },
    sessions: { flush: async () => {} },
  }
  const calls = { followup: [] }
  agent.followup = async (msg) => { calls.followup.push(msg) }
  const r = await openNodeSession(ctx, { projectPath: '/w/p', nodeId: 5 })
  assert.equal(r.ok, true)
  assert.equal(r.data.resumed, true) // 复用已有会话
  assert.equal(calls.followup.length, 1)
})
