/**
 * S4 spike — 会话创建与初始 prompt 注入（Host 侧）。
 * 验证：sessionController.create 可用性、返回 id、resolveAgent、
 *       followup 投结构化 JSON 块 prompt、失败路径（不存在 cwd）、workspaceRegistry。
 * 结果写入 spike-results/s4-sessions.ndjson。
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createUserMessage } from '@deepseek-ai/dsh-llm'

const RESULT_DIR = '/mnt/ai-storage/Meta_agent_dev/spike-results'

function record(step, data) {
  const line = JSON.stringify({ step, ts: new Date().toISOString(), ...data })
  appendFileSync(join(RESULT_DIR, 's4-sessions.ndjson'), line + '\n')
}
function errText(e) {
  if (!e) return 'unknown'
  return `${e?.code ?? e?.name ?? ''}: ${String(e?.message ?? e)}`.slice(0, 400)
}

const CFG = {
  schema: 'meta-agent-config/1',
  delivery: 'web',
  complexity: 'std',
  memory: true,
  skills: true,
  constitution: true,
  pipeline: true,
}
const STRUCTURED_PROMPT = [
  '请按下面的结构化配置块执行 bootstrap，并原样回显该 JSON 块以确认收到：',
  `<!--meta-agent-config ${JSON.stringify(CFG)}-->`,
].join('\n')

export const inject = ['sessionController', 'agents', 'sessions', 'workspaceRegistry']

export function apply(ctx) {
  mkdirSync(RESULT_DIR, { recursive: true })
  writeFileSync(join(RESULT_DIR, 's4-sessions.ndjson'), '')
  ctx.effect(() => {
    const controller = ctx.sessionController
    const agents = ctx.agents
    record('surface', {
      sessionController: typeof controller,
      sessionController_create: typeof controller?.create,
      sessionController_resolveAgent: typeof controller?.resolveAgent,
      agents_create: typeof agents?.create,
      agents_createFromData: typeof agents?.createFromData,
      sessions: typeof ctx.sessions,
      workspaceRegistry: typeof ctx.workspaceRegistry,
      workspaceRegistry_create: typeof ctx.workspaceRegistry?.create,
    })
    ;(async () => {
      // 1. 正常路径：创建会话（cwd = workspace 根）
      const sid = `spike-s4-${Date.now()}`
      let agent = null
      try {
        const res = await controller.create({ sessionId: sid })
        record('create_ok', { result: JSON.stringify(res)?.slice(0, 300) })
      } catch (e) {
        record('create_ok', { ok: false, error: errText(e) })
      }
      try {
        const found = await controller.resolveAgent(sid)
        agent = found && !('error' in found) ? found.agent : null
        record('resolve_agent', { ok: !!agent, error: agent ? null : errText(found) })
      } catch (e) {
        record('resolve_agent', { ok: false, error: errText(e) })
      }
      // 2. followup 投结构化 prompt
      if (agent) {
        try {
          agent.followup(createUserMessage({
            content: [{ type: 'text', text: STRUCTURED_PROMPT }],
            source: { kind: 'user' },
          }))
          record('followup', { ok: true })
        } catch (e) {
          record('followup', { ok: false, error: errText(e) })
        }
        // 3. 等一轮后读回 session 事件，确认结构化块到达
        setTimeout(async () => {
          try {
            const session = ctx.sessions.get(sid)
            const events = session ? await session.snapshotEvents() : null
            const userEvents = (events ?? []).filter((e) => e.type === 'user/message')
            const payloads = userEvents.map((e) => JSON.stringify(e.data)?.slice(0, 500))
            const full = payloads.some((p) => p && p.includes('meta-agent-config'))
            record('prompt_arrival', {
              ok: !!session,
              userMessageCount: payloads.length,
              structuredBlockPresent: full,
              sample: payloads[0] ?? null,
            })
          } catch (e) {
            record('prompt_arrival', { ok: false, error: errText(e) })
          }
        }, 20000)
      }
      // 4. 失败路径：cwd 不存在
      try {
        const bad = `spike-s4-bad-${Date.now()}`
        await controller.create({ sessionId: bad, cwd: '/definitely/not/a/real/path/spike' })
        record('failure_path', { ok: true, note: '未报错（cwd 被忽略或惰性解析）' })
      } catch (e) {
        record('failure_path', { ok: false, error: errText(e) })
      }
      record('done', {})
    })().catch((e) => record('fatal', { error: errText(e) }))
    return () => {}
  }, [])
}
