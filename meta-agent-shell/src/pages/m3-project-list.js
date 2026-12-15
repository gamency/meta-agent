/**
 * M3 项目列表视图（Client 侧）——T1.3 实现。
 *
 * 契约（技术设计文档 §3.1，T1.3 定稿）：
 * - **M3 消费 `listProjects` 的返回（列表视图模型），不是 `readProjectView`**
 *   （那是单项目视图模型，两套勿混）；
 * - **字段分离（T1.3 修复）**：`projectState`（项目级：in_progress/completed/
 *   rejected/empty，统计带用）与 `nodeState`（当前节点五态，badge 用）——
 *   同一字段两种语义必然出歧义，已分离；
 * - 项目卡三件套：currentStep + nodeTitle + nodeState；
 * - 迷你进度条：progress.done/total，分母是适用节点数（口径同 M7 aggregateGroup，
 *   M3 不重算）；
 * - Token：无数据 null → 显示 '—'，不显示 0（PRD §9 诚实口径）；
 * - 三态 + F1 降级：加载（骨架屏）/ 空态（onboarding 大引导）/ 错误（按 code
 *   人话 + 重试，**registry-unavailable ≠ 空态**）/ 部分失败（顶部归因条，
 *   partial 优先于 empty）；
 * - pendingCount 数据源待 T2.x，先 0/null，不发明。
 *
 * 纯函数（median / listViewState / errorText / cardFromProject /
 * statsFromProjects）导出供单测；React 组件经 `createProjectList(React)`
 * 工厂创建（闭包持有 React——多实例测试不互相覆盖；bundle 无 react 依赖，
 * 顶层 import 会 MODULE_NOT_FOUND）。
 */
export const LIST_VIEW_SCHEMA_VERSION = 1

/** 中位数（epoch ms；空/全 null → null——不用均值冒充）。
 * ISO 字符串自动转 timestamp（median 的通用能力——当前 statsFromProjects 传
 * number，但保留以防其他调用方直接传 ISO）；非法值（Date.parse NaN）剔除。 */
export function median(values) {
  const nums = [...values]
    .filter((x) => x != null)
    .map((x) => (typeof x === 'number' ? x : Date.parse(x)))
    .filter((n) => Number.isFinite(n))
  if (nums.length === 0) return null
  nums.sort((a, b) => a - b)
  const mid = Math.floor(nums.length / 2)
  return nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2
}

/** 列表三态 + 部分失败判定（§3.1）。partial 优先于 empty：projects 空但
 * 有 missing 时归因必须可见（藏进空态 onboarding 会隐藏失败）。 */
export function listViewState(envelope) {
  if (!envelope || envelope.pending) return 'loading'
  if (!envelope.ok) return 'error'
  if (envelope.missing?.length) return 'partial'
  if (!(envelope.data?.projects ?? []).length) return 'empty'
  return 'ok'
}

/** 错误态人话（按 code，§3.1 总表；registry-unavailable ≠ 空态）。 */
export function errorText(code) {
  const map = {
    'registry-unavailable': '注册表不可用（未初始化或损坏）',
    'read-failed': '项目列表读取失败',
    'parse-failed': '项目列表解析失败',
    'not-generated': '注册表未生成',
  }
  return map[code] ?? '项目列表加载失败'
}

/** 项目卡数据（视图模型 → 卡片渲染模型；纯函数）。
 * badge 用 nodeState（当前节点五态）；projectState 不进卡片（统计带用）。
 * 兼容旧 state 字段时 warn 留痕（**每 id 一次**——列表渲染多项目时防刷屏）；
 * 新数据漏 nodeState 应被发现，不静默降级。 */
const warnedNodeStateFallback = new Set()
export function cardFromProject(p) {
  let state = p.nodeState
  if (state === undefined && p.state !== undefined) {
    if (!warnedNodeStateFallback.has(p.id)) {
      console.warn('[meta-agent-shell] nodeState 缺失，fallback 到 state（旧字段）——生产数据应按 §3.1 契约带 nodeState')
      warnedNodeStateFallback.add(p.id)
    }
    state = p.state
  }
  if (state === undefined) state = 'empty'
  return {
    id: p.id,
    name: p.name,
    path: p.path,
    badge: {
      step: p.currentStep,
      nodeTitle: p.nodeTitle ?? '—',
      state,
    },
    groupState: p.groupState ?? 'empty',
    progress: {
      done: p.progress?.done ?? 0,
      total: p.progress?.total ?? 0,
    },
    token: p.token ?? null, // null → '—'，0 是真值
    createdAt: p.createdAt ?? null,
    completedAt: p.completedAt ?? null,
    lastDelivered: p.lastDelivered ?? null, // null → hover 隐藏
  }
}

/** 统计带（projects → stats；纯函数，中位数不用均值）。
 * completed/running/rejected 按 **projectState**（项目级，不是当前节点态——
 * 否则“当前节点完成但项目没完成”会误算）。
 * medianCompletionTime = **耗时**（completedAt − createdAt）中位数——
 * PRD §7.6「完成时间（效率）」是 duration，不是绝对时间戳（T1.3 修复）。 */
export function statsFromProjects(projects) {
  const total = projects.length
  const st = (p) => p.projectState ?? p.state
  const completed = projects.filter((p) => st(p) === 'completed').length
  const running = projects.filter((p) => st(p) === 'in_progress').length
  const rejected = projects.filter((p) => st(p) === 'rejected').length
  // other 兜底：第四种及以上项目级状态（paused/archived/empty/未知）——
  // total 对得上，契约位置已留（第四种状态出现时不再“差 N 去哪了”）
  const other = projects.filter((p) =>
    !['completed', 'in_progress', 'rejected'].includes(st(p))).length
  const tokenSum = projects.reduce((s, p) => s + (p.token ?? 0), 0)
  const anyToken = projects.some((p) => p.token != null)
  return {
    total,
    completed,
    running,
    rejected,
    other,
    medianCompletionTime: median(projects.map((p) =>
      p.completedAt != null && p.createdAt != null
        ? Date.parse(p.completedAt) - Date.parse(p.createdAt)
        : null)),
    totalToken: anyToken ? tokenSum : null, // 全 null → null（无数据 ≠ 0）
    pendingCount: null, // 数据源待 T2.x，不发明
  }
}

/** 项目列表组件工厂（浏览器侧：client.js 传 ModuleLoader 的 React；
 * node 测试只导纯函数，不触组件；闭包持有 React——多实例不互相覆盖）。 */
export function createProjectList(React) {
  if (!React?.createElement) throw new Error('createProjectList requires React.createElement')
  const h = React.createElement

  /** 加载态骨架屏（项目卡占位条，非转圈）。 */
  function Skeleton() {
    return h('div', { style: { padding: 12 } },
      Array.from({ length: 4 }, (_, i) => h('div', {
        key: i,
        style: {
          height: 64, marginBottom: 8, borderRadius: 8,
          background: 'var(--dsw-alias-surface-secondary, #eee)',
          animation: 'pulse 1.2s ease-in-out infinite',
        },
      })))
  }

  /** 空态（onboarding 大引导——「没有项目」的时刻，不是灰空）。 */
  function EmptyState({ onCreate }) {
    return h('div', { style: { padding: 48, textAlign: 'center' } },
      h('h2', null, '还没有项目'),
      h('p', null, '新建第一个项目，开始四阶段流水线。'),
      h('button', {
        onClick: onCreate,
        style: {
          padding: '10px 24px', borderRadius: 8, cursor: 'pointer',
          background: 'var(--dsw-alias-primary, #247bbf)', color: '#fff', border: 'none',
        },
      }, '新建项目'))
  }

  /** 错误态（按 code 人话 + 重试；F1 与空态视觉分开）。 */
  function ErrorState({ envelope, onRetry }) {
    return h('div', { style: { padding: 48, textAlign: 'center' } },
      h('h2', null, errorText(envelope.code)),
      h('p', { style: { color: 'var(--dsw-alias-text-secondary, #888)' } }, envelope.message ?? ''),
      h('button', {
        onClick: onRetry,
        style: {
          padding: '10px 24px', borderRadius: 8, cursor: 'pointer',
          background: 'var(--dsw-alias-surface-secondary, #eee)', border: '1px solid #ccc',
        },
      }, '重试'))
  }

  /** 项目卡（点击 → onSelect(projectPath)，跳转链路 T1.4）。 */
  function ProjectCard({ project, onSelect }) {
    const c = cardFromProject(project)
    const tokenText = c.token === null ? '—' : String(c.token)
    const pct = c.progress.total > 0 ? Math.round((c.progress.done / c.progress.total) * 100) : 0
    return h('div', {
      key: c.id,
      onClick: () => onSelect?.(c.path),
      style: {
        padding: 12, marginBottom: 8, borderRadius: 8, cursor: 'pointer',
        border: '1px solid var(--dsw-alias-border, #ddd)',
        background: 'var(--dsw-alias-surface, #fff)',
      },
    },
      h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
        h('strong', null, c.name),
        h('span', { style: { color: 'var(--dsw-alias-text-secondary, #888)' } }, tokenText)),
      h('div', { style: { fontSize: 13, marginTop: 4 } },
        `步骤 ${c.badge.step ?? '—'} · ${c.badge.nodeTitle} · ${c.badge.state}`),
      h('div', { style: { marginTop: 8 } },
        h('div', { style: { height: 4, background: '#eee', borderRadius: 2 } },
          h('div', {
            style: {
              width: `${pct}%`, height: '100%',
              background: 'var(--dsw-alias-primary, #247bbf)', borderRadius: 2,
            },
          })),
        h('span', { style: { fontSize: 12, color: '#888' } },
          `${c.progress.done}/${c.progress.total}`),
      c.lastDelivered != null
        ? h('div', { style: { fontSize: 12, color: '#888', marginTop: 4 } }, `最近交付：${c.lastDelivered}`)
        : null))
  }

  /** 项目列表组件（§3.1 列表视图模型消费；onCreate/onRetry/onSelect 回调占位）。
   * 子组件一律 h(Component, props)——走 React 组件机制（防将来加 hooks 时踩坑）。 */
  function ProjectList({ envelope, onCreate, onRetry, onSelect }) {
    const state = listViewState(envelope)
    if (state === 'loading') return h('div', null, [Skeleton()])
    if (state === 'error') return h('div', null, [h(ErrorState, { envelope, onRetry })])
    if (state === 'empty') return h('div', null, [h(EmptyState, { onCreate })])
    const projects = envelope.data.projects ?? []
    const stats = statsFromProjects(projects)
    const cards = projects.map((p) => h('div', { key: p.id }, [h(ProjectCard, { project: p, onSelect })]))
    const attribution = state === 'partial' && envelope.missing?.length
      ? h('div', {
          style: { padding: 8, fontSize: 12, color: '#888', background: '#fffbe6', borderRadius: 4 },
        }, `部分数据不可用：${envelope.missing.map((m) => m.field ? `${m.code}(${m.field})` : m.code).join('、')}`)
      : null
    return h('div', null,
      [attribution,
        h('div', { style: { display: 'flex', gap: 16, padding: 8, fontSize: 13, color: '#555' } },
          h('span', null, `共 ${stats.total}`),
          h('span', null, `完成 ${stats.completed}`),
          h('span', null, `运行中 ${stats.running}`),
          h('span', null, `驳回 ${stats.rejected}`)),
        ...cards])
  }

  return ProjectList
}
