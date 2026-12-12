var __runInitializers = (this && this.__runInitializers) || function (thisArg, initializers, value) {
    var useValue = arguments.length > 2;
    for (var i = 0; i < initializers.length; i++) {
        value = useValue ? initializers[i].call(thisArg, value) : initializers[i].call(thisArg);
    }
    return useValue ? value : void 0;
};
var __esDecorate = (this && this.__esDecorate) || function (ctor, descriptorIn, decorators, contextIn, initializers, extraInitializers) {
    function accept(f) { if (f !== void 0 && typeof f !== "function") throw new TypeError("Function expected"); return f; }
    var kind = contextIn.kind, key = kind === "getter" ? "get" : kind === "setter" ? "set" : "value";
    var target = !descriptorIn && ctor ? contextIn["static"] ? ctor : ctor.prototype : null;
    var descriptor = descriptorIn || (target ? Object.getOwnPropertyDescriptor(target, contextIn.name) : {});
    var _, done = false;
    for (var i = decorators.length - 1; i >= 0; i--) {
        var context = {};
        for (var p in contextIn) context[p] = p === "access" ? {} : contextIn[p];
        for (var p in contextIn.access) context.access[p] = contextIn.access[p];
        context.addInitializer = function (f) { if (done) throw new TypeError("Cannot add initializers after decoration has completed"); extraInitializers.push(accept(f || null)); };
        var result = (0, decorators[i])(kind === "accessor" ? { get: descriptor.get, set: descriptor.set } : descriptor[key], context);
        if (kind === "accessor") {
            if (result === void 0) continue;
            if (result === null || typeof result !== "object") throw new TypeError("Object expected");
            if (_ = accept(result.get)) descriptor.get = _;
            if (_ = accept(result.set)) descriptor.set = _;
            if (_ = accept(result.init)) initializers.unshift(_);
        }
        else if (_ = accept(result)) {
            if (kind === "field") initializers.unshift(_);
            else descriptor[key] = _;
        }
    }
    if (target) Object.defineProperty(target, contextIn.name, descriptor);
    done = true;
};
// @ts-expect-error node:fs 在宿主运行时可用（cordis loader），仅编译期类型缺失
import { mkdirSync } from 'node:fs';
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
let MetaAgentMinApi = (() => {
    let _classSuper = TypertRemoteService;
    let _instanceExtraInitializers = [];
    let _createProject_decorators;
    return class MetaAgentMinApi extends _classSuper {
        static {
            const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
            _createProject_decorators = [Remote];
            __esDecorate(this, null, _createProject_decorators, { kind: "method", name: "createProject", static: false, private: false, access: { has: obj => "createProject" in obj, get: obj => obj.createProject }, metadata: _metadata }, null, _instanceExtraInitializers);
            if (_metadata) Object.defineProperty(this, Symbol.metadata, { enumerable: true, configurable: true, writable: true, value: _metadata });
        }
        static inject = ['sessionController', 'agents', 'workspaceRegistry', 'sessions', 'typert'];
        constructor(ctx) {
            super(ctx, 'metaAgentMin');
            __runInitializers(this, _instanceExtraInitializers);
        }
        /** 创建项目 workspace + 会话并投入 bootstrap 指令；会话保持存活。 */
        async createProject(input) {
            if (!input.projectName || typeof input.projectName !== 'string') {
                throw new Error('projectName required');
            }
            if (/[/\\]/.test(input.projectName)) {
                throw new Error('project name must not contain slashes');
            }
            // 父目录：用户选择优先，回退 workspace 根
            const parentDir = (input.parentDir || input.workspaceRoot || '').replace(/\/+$/, '');
            if (!parentDir)
                throw new Error('parentDir required（请选择项目存储目录）');
            const projectCwd = `${parentDir}/${input.projectName}`;
            const sessionId = `session-${Date.now()}-${input.projectName}`;
            // 1. 建项目目录（workspaceRegistry.create 也会建，显式 mkdir 保证存在）
            try {
                await mkdirSync(projectCwd, { recursive: true });
            }
            catch {
                // 目录已存在或不可建 → 继续
            }
            // 2. workspaceRegistry.create：在 DSH Web 左侧栏 workspaces 注册项目 workspace
            //    （照 archify placeOf：注册成功用 workspaceId，失败回退 cwd 模式）
            const reg = this.ctx.get('workspaceRegistry');
            let workspaceId;
            if (reg?.create) {
                try {
                    const ws = await reg.create(projectCwd, input.projectName);
                    workspaceId = ws?.id ?? ws?.workspaceId;
                }
                catch {
                    // workspace 注册失败 → 回退 cwd
                }
            }
            // 3. sessionController.create：会话挂到该 workspace 下（产品级入口）
            const controller = this.ctx.get('sessionController');
            if (!controller?.create)
                throw new Error('sessionController 不可用');
            const place = workspaceId ? { workspaceId } : { cwd: projectCwd };
            await controller.create({ sessionId: sessionId, ...place });
            // 4. resolveAgent：拿 agent handle
            let agent;
            try {
                const found = await controller.resolveAgent(sessionId);
                if (found && !('error' in found))
                    agent = found.agent;
            }
            catch {
                // resolveAgent 失败 → 尝试 agents.get
            }
            if (!agent) {
                agent = this.ctx.agents.get(sessionId);
            }
            if (!agent)
                throw new Error('无法获取 agent handle');
            // 5. createUserMessage + followup：投 bootstrap 指令
            const cfg = input.config ?? {};
            const bootstrapPrompt = [
                `在 ${projectCwd} 新建项目「${input.projectName}」并执行 Bootstrap（步骤 0）。`,
                `一句话描述（步骤 1 种子）：${input.description || '（未提供）'}`,
                `交付类型：${input.deliveryType ?? 'web'}；复杂度档位：${input.complexity ?? 'std'}`,
                `方法论配置（用户已确认）：记忆机制=${cfg.memory ? '✓' : '✗'} 技能集=${cfg.skills ? '✓' : '✗'} 宪法=${cfg.redlines ?? cfg.constitution ? '✓' : '✗'} PIPELINE=${cfg.pipeline ? '✓' : '✗'}`,
                '请创建项目目录骨架：docs/state.md（markdown 表格：阶段/状态/断点/证据，首行含 bootstrapConfig）+ docs/scaffold-manifest.md（已创建文件清单），完成后输出完成摘要。',
            ].join('\n');
            agent.followup(createUserMessage({
                content: [{ type: 'text', text: bootstrapPrompt }],
                source: { kind: 'user' },
            }));
            // 6. sessions.flush：持久化
            try {
                const sessions = this.ctx.get('sessions');
                await sessions?.flush?.(agent.session);
            }
            catch {
                // 普通持久化会跟
            }
            return { sessionId, workspaceId: workspaceId ?? '', cwd: projectCwd };
        }
    };
})();
export { MetaAgentMinApi };
export default MetaAgentMinApi;
