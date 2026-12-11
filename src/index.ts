/**
 * dsh-meta-agent-min — Host 半边。
 *
 * 暴露 metaAgentMin Remote 命名空间：createProject 在指定 cwd 下创建会话
 * 并投入 bootstrap 指令，由会话内 agent 执行目录骨架创建（state.md + scaffold-manifest）。
 *
 * 契约（已核实安装版源码）：
 * - TypertRemoteService + super(ctx, 'metaAgentMin') 声明 wire 命名空间
 *   （dsh-api-workspace-files/src/index.ts:220-246 同款）
 * - @Remote 装饰公开方法，Gateway 自动发现并认领端点
 *   （dsh-api-gateway/src/index.ts:378-393 collectSrcClaims）
 * - client 侧经 ctx.connection.rpc.call('/api', 'metaAgentMin/createProject', { args }) 调用
 */
import type { Context } from '@deepseek-ai/cordis'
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
  workspaceRoot: string
}

export interface CreateProjectResult {
  sessionId: string
  cwd: string
}

export class MetaAgentMinApi extends TypertRemoteService {
  static inject = ['agents', 'llm', 'sessions', 'typert']

  constructor(ctx: Context) {
    super(ctx, 'metaAgentMin')
  }

  /** 创建项目会话并投入 bootstrap 指令；返回会话身份与项目 cwd。 */
  @Remote
  async createProject(input: CreateProjectInput): Promise<CreateProjectResult> {
    if (!input.projectName || typeof input.projectName !== 'string') {
      throw new Error('projectName required')
    }
    if (/[/\\]/.test(input.projectName)) {
      throw new Error('project name must not contain slashes')
    }
    const cwd = `${input.workspaceRoot.replace(/\/+$/, '')}/${input.projectName}`
    const sessionId = `meta-agent-${input.projectName}-${Date.now()}` as SessionId

    const { agent, dispose } = await this.ctx.agents.create({
      sessionId,
      meta: { cwd },
      agentOptions: {},
    })

    try {
      const cfg = input.config ?? {}
      const bootstrapPrompt = [
        `在 ${cwd} 新建项目「${input.projectName}」并执行 Bootstrap（步骤 0）。`,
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
      await agent.whenIdle()
      return { sessionId, cwd }
    } finally {
      await dispose()
    }
  }
}

export default MetaAgentMinApi
