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
import type { Context } from '@deepseek-ai/cordis';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
export interface CreateProjectInput {
    projectName: string;
    description?: string;
    deliveryType?: string;
    complexity?: string;
    config?: Record<string, boolean>;
    /** 项目存储的父目录（用户在表单选择；缺省 = workspace 根） */
    parentDir?: string;
    /** workspace 根（parentDir 未传时回退；client 钉住的根） */
    workspaceRoot?: string;
}
export interface CreateProjectResult {
    sessionId: string;
    workspaceId: string;
    cwd: string;
}
export declare class MetaAgentMinApi extends TypertRemoteService {
    static inject: string[];
    constructor(ctx: Context);
    /** 创建项目 workspace + 会话并投入 bootstrap 指令；会话保持存活。 */
    createProject(input: CreateProjectInput): Promise<CreateProjectResult>;
}
export default MetaAgentMinApi;
