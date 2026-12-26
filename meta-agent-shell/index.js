/**
 * M1 插件入口（Host 侧，apply 形态）——T2.4 接线版。
 *
 * 职责（技术设计文档 §2）：注册资源、cleanup、初始化 meta_agent domain，
 * **并注册 Host→Client Remote 服务**（metaAgentShell：listProjects/createProject）。
 *
 * Fail-loud 边界（cordis 源码 + 行为实证，2026-12-14）：
 * - **激活时** fail-loud 走 apply rejection：open 失败（含 invalid-record）
 *   → apply rejection → fiber FAILED → install_bundle 报 application: failed
 *   （坏记录植入实验实证：诊断精确点名 table+key）；
 * - **运行时** fail-loud 走接口归因（六类），不炸插件；
 * - close 挂 ctx.effect disposer（卸载时释放 domain；重装实验实证）；
 * - 句柄经 getDomainHandle() 取用（模块级）；Remote 服务经 ctx.plugin 注册。
 *
 * Remote 服务（手写 JS 无装饰器——手动复刻装饰器 marker：
 * Typert 读 prototype 的 '@deepseek-ai/dsh-typert-protocol/remote-methods'
 * 发现 @Remote 方法）。
 */
import { Service } from '@deepseek-ai/cordis'
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { metaAgentSpec } from './src/shared/registry-schema.js'

/** 当前 domain 句柄 promise（apply 运行后非空；M8 经 getDomainHandle() 取用）。 */
let handlePromise = null

/** M8/M9/M10 取 domain 句柄；未 open（apply 未运行/已卸载）时同步抛错。 */
export function getDomainHandle() {
  if (!handlePromise) {
    throw new Error('meta_agent domain not opened (apply 未运行或已卸载)')
  }
  return handlePromise
}

/** Host→Client Remote 服务（@Remote 方法暴露给 Client RPC）。
 * static inject：cordis inject 是 fiber-scoped——ctx.plugin(ShellApi) 创建的
 * 子 fiber 不继承 apply 的 inject 声明——子 fiber 访问 ctx.sessionController
 * /sessions/fs 必须自己声明（架构组 T2.4 真机修复）。
 * 三个都加齐：createProject 链路依次访问 sessionController（create）→
 * sessions（flush）→ fs（readAsset/listDir）——只加第一个后面还会依次报。 */
class ShellApi extends TypertRemoteService {
  // 逐个删定位（S1 实证 fs 是 service；sessionController/sessions 最初报错证明是
  // cordis service；typert 来源不可信——删掉，T2.4 挂起诊断）
  static inject = ['sessionController', 'sessions', 'fs', 'workspaceRegistry']

  constructor(ctx) {

    super(ctx, 'metaAgentShell')
  }

  /** 列表（注册表 + 每项目 state 摘要）。 */
  async listProjects() {

    const { listProjects: lp } = await import('./src/host/host-read.js')
    return lp(this.ctx)
  }

  /**
   * 门禁裁决（切片 D：T3.2 门禁回显——读 docs/gates/ verdict json，
   * 三态染色 + 待重估项；外壳不写 verdict）。
   */
  async readGates(input) {
    const { readGates: rg } = await import('./src/host/host-read.js')
    return rg(this.ctx, input?.projectPath)
  }

  /**
   * 打开项目主会话（v2.4——「打开会话」= 跳主会话，不创建、不 followup：
   * 节点 ≠ 会话；主会话恒在；无主会话时诚实提示位置）。
   */
  async openMainSession(input) {
    const { openMainSession: oms } = await import('./src/host/m10-sessions.js')
    return oms(this.ctx, input)
  }

  /**
   * 发起门禁裁决（9.3——外壳只发起不裁决：向主会话 followup 结构化
   * 裁决请求——agent 用 ask_user_question 弹三态选择，用户选择后 agent 落盘
   * verdict；外壳只回显）。
   */
  async startGateAdjudication(input) {
    const { startGateAdjudication: sga } = await import('./src/host/m10-sessions.js')
    return sga(this.ctx, input)
  }

  /**
   * 单项目概览（M5 readProjectView——切片 B：点卡进概览的数据源）。
   * @param input {projectPath, currentStep}
   * currentStep 与 listProjects 同一口径（断点）——两边算的步骤一致。
   */
  async readProjectView(input) {
    const { readProjectView: rpc } = await import('./src/pages/m5-read.js')
    const { readAsset } = await import('./src/host/host-read.js')
    const { readConfig } = await import('./src/host/host-read.js')
    const { listDir } = await import('./src/host/host-read.js')
    const { listProjectSessions } = await import('./src/host/m10-sessions.js')
    const ctx = this.ctx
    const readers = {
      ctx, // M5 契约：readers.ctx 是 Host 真 ctx（T2.4 真机：漏了→readers.ctx undefined
      // → { projectPath } 兜底 → ctx.fs undefined → readAsset read-failed）
      readAsset: (c, p, rel) => readAsset(c, p, rel),
      readConfig: (c, p) => readConfig(c, p),
      listDir: (c, p, dir) => listDir(c, p, dir),
      listProjectSessions: (c, p) => listProjectSessions(c, p), // 10.5：任务会话映射
    }
    return rpc({ projectPath: input?.projectPath, readers, context: { currentStep: input?.currentStep, mainSessionId: input?.mainSessionId } })
  }

  /**
   * 新建项目（端到端编排：create → 轮询 state.md → appendRegistry）。
   * @param input {cwd, config, projectName, onState?}
   * onState：Client 传回调（Remote 回调参数）——三态 creating/detecting/success/failed。
   */
  async createProject(input) {

    const { createProjectFlow } = await import('./src/pages/m6-session-launcher.js')
    const { createProjectSession } = await import('./src/host/m10-sessions.js')
    const { readAsset } = await import('./src/host/host-read.js')
    const { appendRegistry } = await import('./src/host/m8-registry.js')
    // Host 侧闭包绑定真 ctx——Client 不直接持有（Remote 调用时 this.ctx
    // 永远是 Host 真 ctx；T2.4 修复轮 null ctx 问题的生产解）
    const ctx = this.ctx
    const readers = {
      createSession: (c, i) => createProjectSession(c, i),
      readAsset: (c, p, rel) => readAsset(c, p, rel),
      appendRegistry: (r) => appendRegistry(r),
    }
    return createProjectFlow(ctx, input, readers, input?.onState)
  }
}

// 手动复刻 @Remote 装饰器 marker（Typert 读 prototype 的
// '@deepseek-ai/dsh-typert-protocol/remote-methods' 发现 Remote 方法——
// 装饰器是编译期语法，手写 JS 直接 defineProperty）
const REMOTE_METHOD_DESCRIPTOR = '@deepseek-ai/dsh-typert-protocol/remote-methods'
Object.defineProperty(ShellApi.prototype, REMOTE_METHOD_DESCRIPTOR, {
  value: {
    version: 1,
    methods: [
      { method: 'listProjects', invocation: { kind: 'direct' } },
      { method: 'createProject', invocation: { kind: 'direct' } },
      { method: 'readProjectView', invocation: { kind: 'direct' } },
      { method: 'readGates', invocation: { kind: 'direct' } },
      { method: 'openMainSession', invocation: { kind: 'direct' } },
      { method: 'startGateAdjudication', invocation: { kind: 'direct' } },
    ],
  },
  configurable: true,
})

export const inject = ['storageDomain']

export async function apply(ctx) {

  // open 失败（含 invalid-record fail loud）→ apply rejection → 激活失败。
  handlePromise = ctx.storageDomain.open(metaAgentSpec)
  const handle = await handlePromise
  ctx.effect(() => async () => {
    await handle.close().catch(() => {})
  }, 'meta-agent-shell: meta_agent domain lifecycle')

  // Remote 服务注册（ctx.plugin——Typert Gateway 发现 @Remote 方法）
  ctx.plugin(ShellApi)

}
