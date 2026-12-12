import type { Context } from '@deepseek-ai/cordis'
import { App } from './App'

/**
 * dsh-meta-agent-min — Client 半边（侧栏 + 主面板配对注册）。
 *
 * 契约（已核实安装版源码）：
 * - main 与 sidebar.panellist 用同一 id/key 配对（keyed slot 'main' + list slot 'sidebar.panellist'）
 * - 侧栏组件收 { size, active }；主面板不传 sessionId（root scope，全局）
 * - 会话 id / workspace 根由组件经 useCurrentSession 响应式解析（订阅快照），
 *   不烘焙进 inject thunk（thunk 只在面板注册时执行一次）
 * - ctx.sessions.list 是 ObservableSnapshot（getSnapshot()/subscribe()），非 list() 方法
 * - 编译产物须为 window.__ModuleLoader__.load 工厂包装（build.mjs 合并生成）
 */

const PANEL = 'meta-agent-min'

/** 结构性服务面（运行时由对应包 provide，类型仅服务编译期） */
interface ClientSlots {
  inject(slot: string, factory: () => unknown): () => void
  register(options: Record<string, unknown>, component: unknown): unknown
}
interface ClientRemote {
  workspaceFiles: {
    list: (sessionId: string, path: string, signal?: AbortSignal) => Promise<any>
    read: (
      sessionId: string,
      path: string,
      range: { offset?: number; limit?: number },
      signal?: AbortSignal,
    ) => Promise<any>
  }
}
interface ClientSessions {
  list: { getSnapshot(): any }
}
interface ClientCtx {
  effect(fn: () => () => void, label?: string): unknown
  slots: ClientSlots
  remote: ClientRemote
  sessions: ClientSessions
}

export const inject = ['slots', 'sessions', 'connection', 'remote', 'remote.workspaceFiles']

export function apply(ctx: Context) {
  const c = ctx as unknown as ClientCtx
  c.effect(() => {
    const disposeMain = c.slots.inject('main', () =>
      c.slots.register(
        {
          name: 'main',
          key: PANEL,
          inject: () => ({
            remote: c.remote,
            sessions: c.sessions,
            // workspaces 服务（sidebar workspace 注册项；自定义目录项目来源）
            workspaces: (ctx as any).get?.('workspaces'),
            // connection 服务无 Context 类型增强（运行时由 provide 注入）
            connection: (ctx as any).connection,
            // 目录选择器（archify 模式：uiWorkspace 服务，桌面壳优先）
            pickDirectory: () => {
              try {
                const desktop = (globalThis as any).__DSH_DIRECTORY_PICKER__
                if (typeof desktop?.pick === 'function') return desktop.pick()
                const ui = (ctx as any).get?.('uiWorkspace')
                if (typeof ui?.pickDirectory === 'function') return ui.pickDirectory()
              } catch {
                // 选择器不可用
              }
              return Promise.resolve(null)
            },
            // 注意：sessionId / workspaceRoot 不在此烘焙——注入 thunk 只在
            // 面板注册时执行一次，页面加载时会话快照可能未到，会固化成空值。
            // 由 App 经 usePinnedRoot 响应式解析。
          }),
        },
        (props: any) => <App {...props} />,
      ),
    )

    const disposeSidebar = c.slots.inject('sidebar.panellist', () =>
      c.slots.register(
        {
          name: 'sidebar.panellist',
          id: PANEL,
          order: 30,
          label: 'Meta-Agent',
        },
        ({ size, active }: { size: number; active: boolean }) => (
          <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
          </svg>
        ),
      ),
    )

    return () => {
      disposeMain()
      disposeSidebar()
    }
  }, 'dsh-meta-agent-min: registrations')
}

