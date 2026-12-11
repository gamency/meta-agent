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
        static inject = ['agents', 'llm', 'sessions', 'typert'];
        constructor(ctx) {
            super(ctx, 'metaAgentMin');
            __runInitializers(this, _instanceExtraInitializers);
        }
        /** 创建项目会话并投入 bootstrap 指令；返回会话身份与项目 cwd。 */
        async createProject(input) {
            if (!input.projectName || typeof input.projectName !== 'string') {
                throw new Error('projectName required');
            }
            if (/[/\\]/.test(input.projectName)) {
                throw new Error('project name must not contain slashes');
            }
            const cwd = `${input.workspaceRoot.replace(/\/+$/, '')}/${input.projectName}`;
            const sessionId = `meta-agent-${input.projectName}-${Date.now()}`;
            const { agent, dispose } = await this.ctx.agents.create({
                sessionId,
                meta: { cwd },
                agentOptions: {},
            });
            try {
                const cfg = input.config ?? {};
                const bootstrapPrompt = [
                    `在 ${cwd} 新建项目「${input.projectName}」并执行 Bootstrap（步骤 0）。`,
                    `一句话描述（步骤 1 种子）：${input.description || '（未提供）'}`,
                    `交付类型：${input.deliveryType ?? 'web'}；复杂度档位：${input.complexity ?? 'std'}`,
                    `方法论配置（用户已确认）：记忆机制=${cfg.memory ? '✓' : '✗'} 技能集=${cfg.skills ? '✓' : '✗'} 宪法=${cfg.redlines ?? cfg.constitution ? '✓' : '✗'} PIPELINE=${cfg.pipeline ? '✓' : '✗'}`,
                    '请创建项目目录骨架：docs/state.md（markdown 表格：阶段/状态/断点/证据，首行含 bootstrapConfig）+ docs/scaffold-manifest.md（已创建文件清单），完成后输出完成摘要。',
                ].join('\n');
                agent.followup(createUserMessage({
                    content: [{ type: 'text', text: bootstrapPrompt }],
                    source: { kind: 'user' },
                }));
                await agent.whenIdle();
                return { sessionId, cwd };
            }
            finally {
                await dispose();
            }
        }
    };
})();
export { MetaAgentMinApi };
export default MetaAgentMinApi;
