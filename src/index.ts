/**
 * dsh-meta-agent-min — Host 半边。
 *
 * 暴露 metaAgentMin Remote 命名空间：createProject 在用户选择的目录
 * （缺省 = workspace 根）下创建项目，注册 DSH Web 左侧栏 workspace，
 * 建会话并投入 bootstrap 指令。
 *
 * 契约（照 archify 已验证模式，dsh-archify/index.js:735-770）：
 * - workspaceRegistry.create(folder, title) → { workspaceId }（DSH Web sidebar workspaces）
 * - sessionController.create({ sessionId, workspaceId }) → 产品级入口（Web 发送消息同一条路）
 * - sessionController.resolveAgent(sessionId) → { agent }（拿 agent handle）
 * - createUserMessage + agent.followup → 投指令（补齐 role/id）
 * - sessions.flush(agent.session) → 持久化
 * - client 侧经 ctx.connection.rpc.call('/api', 'metaAgentMin/createProject', { args: { input } }) 调用
 */
import type { Context } from '@deepseek-ai/cordis'
// @ts-expect-error node:fs 在宿主运行时可用（cordis loader），仅编译期类型缺失
import { mkdirSync } from 'node:fs'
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
  /** 项目存储的父目录（用户在表单选择；缺省 = workspace 根） */
  parentDir?: string
  /** workspace 根（parentDir 未传时回退；client 钉住的根） */
  workspaceRoot?: string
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
    // 父目录：用户选择优先，回退 workspace 根
    const parentDir = (input.parentDir || input.workspaceRoot || '').replace(/\/+$/, '')
    if (!parentDir) throw new Error('parentDir required（请选择项目存储目录）')
    const projectCwd = `${parentDir}/${input.projectName}`
    const sessionId = `session-${Date.now()}-${input.projectName}`

    // 1. 建项目目录（workspaceRegistry.create 也会建，显式 mkdir 保证存在）
    try {
      await mkdirSync(projectCwd, { recursive: true })
    } catch {
      // 目录已存在或不可建 → 继续
    }

    // 2. workspaceRegistry.create：在 DSH Web 左侧栏 workspaces 注册项目 workspace
    //    （照 archify placeOf：注册成功用 workspaceId，失败回退 cwd 模式）
    const reg = this.ctx.get('workspaceRegistry') as any
    let workspaceId: string | undefined
    if (reg?.create) {
      try {
        const ws = await reg.create(projectCwd, input.projectName)
        workspaceId = ws?.id ?? ws?.workspaceId
      } catch {
        // workspace 注册失败 → 回退 cwd
      }
    }

    // 3. sessionController.create：会话挂到该 workspace 下（产品级入口）
    const controller = this.ctx.get('sessionController') as any
    if (!controller?.create) throw new Error('sessionController 不可用')
    const place = workspaceId ? { workspaceId } : { cwd: projectCwd }
    await controller.create({ sessionId: sessionId as SessionId, ...place })

    // 4. resolveAgent：拿 agent handle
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

    // 5. createUserMessage + followup：投 bootstrap 指令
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

    // 6. sessions.flush：持久化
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
