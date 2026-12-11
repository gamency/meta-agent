/**
 * dsh-meta-agent-min — Host 半边。
 *
 * 暴露 metaAgentMin Remote 命名空间：createProject 在 DSH Web 已有的
 * workspace 下创建项目子目录，注册新 workspace，建会话并投入 bootstrap 指令。
 *
 * 契约（照 archify 已验证模式，dsh-archify/index.js:735-770）：
 * - workspaceRegistry.create(folder, title) → { workspaceId }（DSH Web 已有的 workspace 服务）
 * - sessionController.create({ sessionId, workspaceId }) → 产品级入口（Web 发送消息同一条路）
 * - sessionController.resolveAgent(sessionId) → { agent }（拿 agent handle）
 * - createUserMessage + agent.followup → 投指令（补齐 role/id）
 * - sessions.flush(agent.session) → 持久化
 * - client 侧经 ctx.connection.rpc.call('/api', 'metaAgentMin/createProject', { args }) 调用
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import type {} from '@deepseek-ai/dsh-agent'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { createUserMessage } from '@deepseek-ai/dsh-llm'

export interface CreateProjectInput {
  projectName: string
  description?: string
  deliveryType?: string
  complexity?: string
  config?: Record<string, boolean>
  /** DSH Web 当前会话的 workspace 根（绝对路径），项目建在其下 */
  workspaceRoot: string
}

export interface CreateProjectResult {
  sessionId: string
  workspaceId: string
  cwd: string
}

export class MetaAgentMinApi extends TypertRemoteService {
  static inject = ['sessionController', 'agents', 'workspaceRegistry', 'sessions', 'typert']

  constructor(ctx: Context) {
    super(ctx, 'metaAgentMin')
  }

  /** 创建项目 workspace + 会话并投入 bootstrap 指令；会话保持存活。 */
  @Remote
  async createProject(input: CreateProjectInput): Promise<CreateProjectResult> {
    if (!input.projectName || typeof input.projectName !== 'string') {
      throw new Error('projectName required')
    }
    if (/[/\\]/.test(input.projectName)) {
      throw new Error('project name must not contain slashes')
    }

    const projectCwd = `${input.workspaceRoot.replace(/\/+$/, '')}/${input.projectName}`
    const sessionId = `session-${Date.now()}-${input.projectName}`

    // 1. workspaceRegistry.create：在 DSH Web workspace 根下建项目子目录并注册 workspace
    const reg = this.ctx.get('workspaceRegistry') as any
    let workspaceId: string | undefined
    if (reg?.create) {
      try {
        const ws = await reg.create(projectCwd, input.projectName)
        workspaceId = ws?.id ?? ws?.workspaceId
      } catch {
        // workspace 注册失败 → 回退 cwd 模式（sessionController.create 接受 cwd）
      }
    }

    // 2. sessionController.create：产品级入口（Web 发送消息同一条路）
    const controller = this.ctx.get('sessionController') as any
    if (!controller?.create) throw new Error('sessionController 不可用')
    const place = workspaceId ? { workspaceId } : { cwd: projectCwd }
    await controller.create({ sessionId: sessionId as SessionId, ...place })

    // 3. resolveAgent：拿 agent handle
    let agent: any
    try {
      const found = await controller.resolveAgent(sessionId as SessionId)
      if (found && !('error' in found)) agent = found.agent
    } catch {
      // resolveAgent 失败 → 尝试 agents.get
    }
    if (!agent) {
      agent = this.ctx.agents.get(sessionId as SessionId)
    }
    if (!agent) throw new Error('无法获取 agent handle')

    // 4. createUserMessage + followup：投 bootstrap 指令
    const cfg = input.config ?? {}
    const bootstrapPrompt = [
      `在 ${projectCwd} 新建项目「${input.projectName}」并执行 Bootstrap（步骤 0）。`,
      `一句话描述（步骤 1 种子）：${input.description || '（未提供）'}`,
      `交付类型：${input.deliveryType ?? 'web'}；复杂度档位：${input.complexity ?? 'std'}`,
      `方法论配置（用户已确认）：记忆机制=${cfg.memory ? '✓' : '✗'} 技能集=${cfg.skills ? '✓' : '✗'} 宪法=${cfg.redlines ?? cfg.constitution ? '✓' : '✗'} PIPELINE=${cfg.pipeline ? '✓' : '✗'}`,
      '请创建项目目录骨架：docs/state.md（markdown 表格：阶段/状态/断点/证据，首行含 bootstrapConfig）+ docs/scaffold-manifest.md（已创建文件清单），完成后输出完成摘要。',
    ].join('\n')
    agent.followup(
      createUserMessage({
        content: [{ type: 'text', text: bootstrapPrompt }],
        source: { kind: 'user' },
      }),
    )

    // 5. sessions.flush：持久化
    try {
      const sessions = this.ctx.get('sessions') as any
      await sessions?.flush?.(agent.session)
    } catch {
      // 普通持久化会跟
    }

    return { sessionId, workspaceId: workspaceId ?? '', cwd: projectCwd }
  }
}

export default MetaAgentMinApi
