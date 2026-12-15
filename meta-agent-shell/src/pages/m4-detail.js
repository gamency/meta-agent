/**
 * M4 详情区内容模型（Client 侧）——T1.5 实现：三个签名组件。
 *
 * 契约（PRD §7.1 页面 3-N 详情块 + UI v2.1 §二）：
 * - PRD 详情区：D1–D11 网格（11 格，缺件琥珀）；
 * - 战术详情区：六件套卡（事件流六维聊透矩阵）+ 聊透状态；
 * - hygiene 详情区：七项总表（逐项状态染色）；
 * - **缺件琥珀显示**：资产 not-generated → 琥珀「未生成」，不崩、不假装；
 * - 数据源：M5 ASSETS 扩展的三个 step-scoped 资产（relPath 见 M5，
 *   TODO SPEC-02 核对——fixture 项目尚未产出这些文档，组件按真实格式解析，
 *   缺件诚实降级）。
 *
 * 纯函数（parsePrdGrid / parseTactical / parseHygiene）导出供单测；
 * 组件经 createDetails(React) 工厂注入。
 */
export const DETAILS_SCHEMA_VERSION = 1

/** D1–D11 网格定义（PRD §7.1 页面 3-1 详情块）。 */
export const PRD_DIMENSIONS = [
  'D1 目标用户', 'D2 核心场景', 'D3 范围边界', 'D4 成功指标',
  'D5 用户故事', 'D6 验收标准', 'D7 复杂度路由', 'D8 场景种子',
  'D9 规则种子', 'D10 术语表', 'D11 开放问题',
]

/** 六件套定义（战术详情区）。 */
export const TACTICAL_SIX = [
  '事件清单', '命令清单', '读模型', '策略', '投影', '约束',
]

/** hygiene 七项总表定义。 */
export const HYGIENE_ITEMS = [
  '术语一致性', '事件契约交叉核对', '六件套完整性', '上下文边界',
  '证据等级核查', '单一事实来源核查', '决策可追溯',
]

/** 从 markdown 表格行抽 D/D# 网格数据（缺项 → null，琥珀显示）。
 * 兼容两种列格式：`| D1 | 内容 |`（key 独占列）与 `| D1 目标用户 | 电力用户 |`
 * （key+标签同列，后跟内容列）。 */
export function parsePrdGrid(text) {
  if (typeof text !== 'string' || text.trim() === '') return null
  const byKey = {}
  for (const line of text.split('\n')) {
    const m = line.match(/^\|\s*(D\d+)\s*[^|]*\|\s*(.*?)\s*\|/)
    if (m) byKey[m[1]] = m[2].trim()
  }
  return PRD_DIMENSIONS.map((label) => {
    const key = label.split(' ')[0]
    return { key, label, content: byKey[key] ?? null } // null → 琥珀「未生成」
  })
}

/** 解析战术六件套卡（headings 或表格行）。 */
export function parseTactical(text) {
  if (typeof text !== 'string' || text.trim() === '') return null
  const found = new Set()
  for (const line of text.split('\n')) {
    for (const piece of TACTICAL_SIX) {
      if (line.includes(piece)) found.add(piece)
    }
  }
  return TACTICAL_SIX.map((piece) => ({
    piece,
    present: found.has(piece),
    status: found.has(piece) ? 'done' : 'not-generated', // 缺件琥珀
  }))
}

/** 解析 hygiene 七项总表（markdown 表格行：项 | 状态）。 */
export function parseHygiene(text) {
  if (typeof text !== 'string' || text.trim() === '') return null
  const byItem = {}
  for (const line of text.split('\n')) {
    const m = line.match(/^\|\s*(.+?)\s*\|\s*(.+?)\s*\|/)
    if (m) byItem[m[1]] = m[2].trim()
  }
  return HYGIENE_ITEMS.map((item) => ({
    item,
    status: byItem[item] ?? 'not-generated', // 缺项 → 琥珀（解析失败/未生成不区分——诚实显示缺）
  }))
}

/** 项目概览组件工厂（浏览器侧：client.js 传 ModuleLoader 的 React）。 */
export function createDetails(React) {
  if (!React?.createElement) throw new Error('createDetails requires React.createElement')
  const h = React.createElement

  /** PRD D1–D11 网格（缺件琥珀）。 */
  function PrdDetail({ text, exists }) {
    if (!exists) return h('div', { style: amberStyle }, 'PRD 未生成（琥珀缺件）')
    const grid = parsePrdGrid(text)
    if (!grid) return h('div', { style: amberStyle }, 'PRD 解析失败（畸形内容）')
    return h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 } },
      grid.map((cell) => h('div', {
        key: cell.key,
        style: {
          padding: 8, borderRadius: 6, fontSize: 13,
          border: cell.content ? '1px solid #ddd' : '1px dashed #d9a400',
          background: cell.content ? '#fff' : '#fff7e6',
        },
      },
        h('div', { style: { fontWeight: 600 } }, cell.label),
        cell.content
          ? h('div', null, cell.content)
          : h('div', { style: { color: '#d9a400', fontSize: 12 } }, '未生成'))))
  }

  /** 战术六件套卡 + 聊透矩阵。 */
  function TacticalDetail({ text, exists }) {
    if (!exists) return h('div', { style: amberStyle }, '战术设计未生成（琥珀缺件）')
    const pieces = parseTactical(text)
    if (!pieces) return h('div', { style: amberStyle }, '战术设计解析失败（畸形内容）')
    return h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 } },
      pieces.map((p) => h('div', {
        key: p.piece,
        style: {
          padding: 8, borderRadius: 6, fontSize: 13,
          border: p.present ? '1px solid #ddd' : '1px dashed #d9a400',
          background: p.present ? '#fff' : '#fff7e6',
        },
      },
        h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
          h('span', { style: { fontWeight: 600 } }, p.piece),
          h('span', { style: { fontSize: 12, color: p.present ? '#888' : '#d9a400' } },
            p.present ? '已有' : '未生成')))))
  }

  /** hygiene 七项总表（逐项状态染色）。 */
  function HygieneDetail({ text, exists }) {
    if (!exists) return h('div', { style: amberStyle }, 'hygiene 报告未生成（琥珀缺件）')
    const items = parseHygiene(text)
    if (!items) return h('div', { style: amberStyle }, 'hygiene 报告解析失败（畸形内容）')
    return h('div', null,
      items.map((it) => h('div', {
        key: it.item,
        style: {
          display: 'flex', justifyContent: 'space-between', padding: '6px 8px',
          fontSize: 13, borderBottom: '1px solid #eee',
          color: it.status === 'not-generated' ? '#d9a400' : '#333',
        },
      },
        h('span', null, it.item),
        h('span', { style: { fontSize: 12 } }, it.status === 'not-generated' ? '未生成' : it.status))))
  }

  const amberStyle = { padding: 12, color: '#d9a400', background: '#fff7e6', borderRadius: 6, fontSize: 13 }

  /** 详情区路由：按当前步选签名组件（PRD=1 / 战术=5 / hygiene=6，其他占位）。 */
  function DetailRouter({ step, assets }) {
    if (step === 1 && assets.prd) return h(PrdDetail, assets.prd)
    if (step === 5 && assets.tactical) return h(TacticalDetail, assets.tactical)
    if (step === 6 && assets.hygiene) return h(HygieneDetail, assets.hygiene)
    return h('div', { style: { color: '#888', padding: 12 } },
      `步骤 ${step} 的详情组件未接线（第二批：其他步骤详情块）`)
  }

  return DetailRouter
}
