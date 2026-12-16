/**
 * Host → Client Remote 服务（T2.4 接线）——把 T2.x 的 Host 侧能力暴露给
 * Client（client.js 经 ctx.connection.rpc.call 调用）。
 *
 * 契约：
 * - `listProjects` → host-read.listProjects（注册表 + 每项目 state 摘要）
 * - `createProject` → m6.createProjectFlow 编排（create → 轮询 → 登记）——
 *   **ctx 由 Host 侧闭包绑定**（Client 不直接持有 ctx——Remote 调用时
 *   Host 注入真 ctx；这解决 T2.4 修复轮的「null ctx 生产必炸」：
 *   生产路径 ctx 永远是真的）
 * - 三态经 onState 回调上报（Client 传回调函数——Remote 支持回调参数）
 */
import { TypertRemoteService, Remote } from '@deepseek-ai/dsh-typert-protocol'
import { listProjects } from './host-read.js'
import { createProjectFlow } from '../pages/m6-session-launcher.js'
import { createProjectSession } from './m10-sessions.js'
import { readAsset } from './host-read.js'
import { appendRegistry } from './m8-registry.js'

export default class MetaAgentShellApi extends TypertRemoteService {
  static inject = ['typert']

  constructor(ctx) {
    super(ctx, 'metaAgentShell')
  }

  /** 列表（注册表 + 每项目 state 摘要）。 */
  @Remote
  async listProjects() {
    return listProjects(this.ctx)
  }

  /**
   * 新建项目（端到端编排：create → 轮询 state.md → appendRegistry）。
   * @param input {cwd, config, projectName, onState?}
   * onState：Client 传回调（Remote 回调参数）——三态 creating/detecting/success/failed。
   */
  @Remote
  async createProject(input) {
    // Host 侧闭包绑定真 ctx——Client 不直接持有（T2.4 修复轮的 null ctx 问题的
    // 生产解：Remote 调用时 this.ctx 永远是 Host 真 ctx）
    const ctx = this.ctx
    const onState = input.onState
    const readers = {
      createSession: (c, i) => createProjectSession(c, i),
      readAsset: (c, p, rel) => readAsset(c, p, rel),
      appendRegistry: (r) => appendRegistry(r),
    }
    return createProjectFlow(ctx, input, readers, onState)
  }
}
