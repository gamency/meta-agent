/**
 * M10 会话创建单测（T2.3 验收）。
 * 运行：node --test src/host/m10-sessions.test.js
 *
 * 假 ctx：sessionController.create/resolveAgent + sessions.flush + agent.followup。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createProjectSession, openMainSession, startGateAdjudication } from './m10-sessions.js'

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

test('openMainSession：找项目主会话（9.6——只用 sessionId，不依赖 resolveAgent）', async () => {
  const ctx = {
    sessionController: {
      list: async () => ({ items: [{ sessionId: 'sess-main', cwd: '/w/p', blank: false, running: false }] }),
      // 无 resolveAgent——打开会话不需要 agent handle（9.6 解耦回归防护）
    },
    workspaceRegistry: { create: async () => ({ id: 'ws-1' }) },
  }
  const r = await openMainSession(ctx, { projectPath: '/w/p' })
  assert.equal(r.ok, true)
  assert.equal(r.data.sessionId, 'sess-main')
  assert.equal(r.data.resumed, true) // 复用主会话
  assert.equal(r.data.workspaceId, 'ws-1') // workspace 注册
})

test('openMainSession：resolveAgent 返回 error（agent 未激活）→ 仍成功（打开会话不依赖 agent）', async () => {
  const ctx = {
    sessionController: {
      list: async () => ({ items: [{ sessionId: 'sess-main', cwd: '/w/p', blank: false }] }),
      resolveAgent: async () => ({ error: 'agent not active' }), // 主会话存在但 agent 未激活
    },
    workspaceRegistry: { create: async () => ({ id: 'ws-1' }) },
  }
  const r = await openMainSession(ctx, { projectPath: '/w/p' })
  assert.equal(r.ok, true) // 打开会话成功——不因 resolveAgent 失败而报错
  assert.equal(r.data.sessionId, 'sess-main')
})

test('startGateAdjudication：agent 未激活 → read-failed 明确归因（先打开主会话再裁决）', async () => {
  const ctx = {
    sessionController: {
      list: async () => ({ items: [{ sessionId: 'sess-main', cwd: '/w/p', blank: false }] }),
      resolveAgent: async () => ({ error: 'agent not active' }),
    },
    workspaceRegistry: { create: async () => ({ id: 'ws-1' }) },
  }
  const r = await startGateAdjudication(ctx, { projectPath: '/w/p', nodeId: 5 })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'read-failed')
  assert.match(r.message, /agent 未激活/)
  assert.match(r.message, /打开主会话/)
})

test('openMainSession：注册表 mainSessionId 优先（9.7——不跳任务会话）', async () => {
  const ctx = {
    sessionController: {
      list: async () => ({ items: [
        { sessionId: 'session-main', cwd: '/w/p', blank: false }, // 主会话（session- 前缀）
        { sessionId: 'uuid-task-1', cwd: '/w/p', blank: false }, // 任务会话（不应被当主会话）
      ] }),
    },
    workspaceRegistry: { create: async () => ({ id: 'ws-1' }) },
  }
  const r = await openMainSession(ctx, { projectPath: '/w/p', mainSessionId: 'session-main' })
  assert.equal(r.ok, true)
  assert.equal(r.data.sessionId, 'session-main') // 注册表优先——不是 uuid-task-1
})

test('openMainSession：无 mainSessionId 多候选无 session- 前缀 → read-failed（诚实，不随便选）', async () => {
  const ctx = {
    sessionController: {
      list: async () => ({ items: [
        { sessionId: 'uuid-a', cwd: '/w/p', blank: false },
        { sessionId: 'uuid-b', cwd: '/w/p', blank: false },
      ] }),
    },
    workspaceRegistry: { create: async () => ({ id: 'ws-1' }) },
  }
  const r = await openMainSession(ctx, { projectPath: '/w/p' })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'read-failed')
  assert.match(r.message, /主会话无法唯一确定/)
})

test('openMainSession：无主会话 → not-generated 诚实提示（不静默创建）', async () => {
  const ctx = {
    sessionController: { list: async () => ({ items: [] }) },
    workspaceRegistry: { create: async () => ({ id: 'ws-1' }) },
  }
  const r = await openMainSession(ctx, { projectPath: '/w/p' })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'not-generated')
  assert.match(r.message, /主会话未找到/)
})

test('openMainSession：参数缺失 → schema-rejected', async () => {
  const r = await openMainSession({}, {})
  assert.equal(r.ok, false)
  assert.equal(r.code, 'schema-rejected')
})
