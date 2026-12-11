import type { Context } from '@deepseek-ai/cordis'
import { App } from './App'

/**
 * dsh-meta-agent-min — Client 半边（侧栏 + 主面板配对注册）。
 *
 * 契约（已核实安装版源码）：
 * - main 与 sidebar.panellist 用同一 id/key 配对（keyed slot 'main' + list slot 'sidebar.panellist'）
 * - 侧栏组件收 { size, active }；主面板不传 sessionId（root scope，全局）
 * - 会话 id 经注册选项 inject: () => ({...}) 注入（DIFF 机制，同 meta-agent-shell）
 * - ctx.sessions.list 是 ObservableSnapshot（getSnapshot()），非 list() 方法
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

export const inject = ['slots', 'sessions', 'connection', 'remote']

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
            // connection 服务无 Context 类型增强（运行时由 provide 注入）
            connection: (ctx as any).connection,
            sessionId: currentSessionId(c),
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

/** main 是 root scope 无会话绑定：取快照里的第一个活会话 id */
function currentSessionId(c: ClientCtx): string {
  try {
    const snap = c.sessions.list.getSnapshot()
    const rows = Array.isArray(snap) ? snap : (snap && snap.rows) || []
    const live = rows.find((r: any) => r && (r.phase ?? r.status) !== 'ended')
    return (live ?? rows[0])?.id ?? ''
  } catch {
    return ''
  }
}
