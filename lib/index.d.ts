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
import type { Context } from '@deepseek-ai/cordis';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
export interface CreateProjectInput {
    projectName: string;
    description?: string;
    deliveryType?: string;
    complexity?: string;
    config?: Record<string, boolean>;
    workspaceRoot: string;
}
export interface CreateProjectResult {
    sessionId: string;
    cwd: string;
}
export declare class MetaAgentMinApi extends TypertRemoteService {
    static inject: string[];
    constructor(ctx: Context);
    /** 创建项目会话并投入 bootstrap 指令；返回会话身份与项目 cwd。 */
    createProject(input: CreateProjectInput): Promise<CreateProjectResult>;
}
export default MetaAgentMinApi;
