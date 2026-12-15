/**
 * M4 详情区内容模型（Client 侧）——T1.5 实现（修复轮：按权威出处重写）。
 *
 * 契约（PRD §7.1 详情块 + UI v2.1/v2.2 §十一 + PIPELINE §二）：
 * - **三个列表照抄权威出处**（注释标来源——不许再发明）：
 *   - PRD_DIMENSIONS：UI §十一 节点 1 线框（D1 产品本质 … D11 约束）；
 *     场景种子/规则种子/复杂度路由在 D1-D11 **之外**（PRD §7.1 明说，不进网格）；
 *   - TACTICAL_SIX：UI §十一 节点 5（聚合/状态机/表结构/接口契约/不变量/规则回链）；
 *   - HYGIENE_ITEMS：PIPELINE §二 阶段 6 九项（原七项 + 证据等级核查 + 单一事实来源核查）；
 * - 六件套缺件=封版门禁（琥珀）；hygiene 阻断级=红（唯一红色用途）；
 * - 数据源：M5 details（PRD 版本化最新 / tactical 多上下文 / hygiene docs 根）。
 *
 * 纯函数（parsePrdGrid / parseTactical / parseHygiene）导出供单测；
 * 组件经 createDetails(React) 工厂注入。
 */
export const DETAILS_SCHEMA_VERSION = 1

/** D1–D11 维度网格。
 * 来源：UI v2.1/v2.2 §十一 节点 1 线框（D1 产品本质/D2 战略/D3 用户/D4 价值/
 * D5 指标/D6 竞品/D7 边界/D8 非功能/D9 假设/D10 MVP/D11 约束）。
 * 注意：场景种子/规则种子/复杂度路由在 D1-D11 之外（PRD §7.1），不进本网格。 */
export const PRD_DIMENSIONS = [
  'D1 产品本质', 'D2 战略', 'D3 用户', 'D4 价值',
  'D5 指标', 'D6 竞品', 'D7 边界', 'D8 非功能',
  'D9 假设', 'D10 MVP', 'D11 约束',
]

/** 战术六件套（缺件=封版门禁，琥珀）。
 * 来源：UI v2.1/v2.2 §十一 节点 5（聚合/状态机/表结构/接口契约/不变量/规则回链）。 */
export const TACTICAL_SIX = [
  '聚合', '状态机', '表结构', '接口契约', '不变量', '规则回链',
]

/** hygiene 九项（原七项 + 证据等级核查 + 单一事实来源核查）。
 * 来源：PIPELINE v2.2 §二 阶段 6（术语一致性/事件契约交叉核对+六件套完整性
 * 门禁/R 回链查表/命令覆盖/跨上下文引用合规/冲突标严重级/待决汇总/
 * 证据等级核查/单一事实来源核查）。②是一项两个内容，不拆。 */
export const HYGIENE_ITEMS = [
  '术语一致性',
  '事件契约交叉核对+六件套完整性门禁',
  'R 回链查表',
  '命令覆盖',
  '跨上下文引用合规',
  '冲突标严重级',
  '待决汇总',
  '证据等级核查',
  '单一事实来源核查',
]

/** 从 markdown 抽 D/D# 网格（缺项 → null，琥珀）。格式：
 * 表格行 `| D1 产品本质 | 内容 |`（内容同格）；
 * 标题行 `## D1 产品本质` + 下一非空行内容（**标签不当内容**——架构组
 * T1.5 修复轮隐患 3：标题行把标签当内容会显示错）。 */
export function parsePrdGrid(text) {
  if (typeof text !== 'string' || text.trim() === '') return null
  const byKey = {}
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    let m = line.match(/^\|\s*(D\d+)\s*[^|]*\|\s*(.*?)\s*\|/) // 表格行
    if (m) { byKey[m[1]] = m[2].trim() || null; continue }
    m = line.match(/^##\s*(D\d+)\b/) // 标题行：内容取下一非空行
    if (m) {
      let content = null
      for (let j = i + 1; j < lines.length; j++) {
        const next = lines[j].trim()
        if (next && !/^#/.test(next)) { content = next; break }
        if (/^#/.test(next)) break // 下一个标题，无内容
      }
      byKey[m[1]] = content
    }
  }
  return PRD_DIMENSIONS.map((label) => {
    const key = label.split(' ')[0]
    return { key, label, content: byKey[key] ?? null } // null → 琥珀「未生成」
  })
}

/** 解析战术六件套卡（**按标题行匹配**——不做全文子串，防「重试策略」「约束
 * 条件」误报）。text 为单上下文文档。 */
export function parseTactical(text) {
  if (typeof text !== 'string' || text.trim() === '') return null
  const found = new Set()
  for (const line of text.split('\n')) {
    for (const piece of TACTICAL_SIX) {
      if (new RegExp(`^##\\s*${piece}`).test(line)) found.add(piece)
    }
  }
  return TACTICAL_SIX.map((piece) => ({
    piece,
    present: found.has(piece),
    status: found.has(piece) ? 'done' : 'not-generated', // 缺件琥珀
  }))
}

/** hygiene 状态归一（三态：pass/partial/fail——fail 红=阻断，唯一红色用途）。
 * 「未通过/不通过」先判（否则 /通过/ 会匹配「未通过」误判 pass）。 */
function normalizeHygieneStatus(raw) {
  if (/未通过|不通过|阻断|fail|block/i.test(raw)) return 'fail'
  if (/整改|部分|待|partial/i.test(raw)) return 'partial'
  if (/通过|pass/i.test(raw)) return 'pass'
  return 'unknown'
}

/** hygiene 表格行 → 九项：匹配用短键（key），显示用完整 label——
 * 真实表格第一列可能写「事件契约交叉核对」（不带 +六件套完整性门禁），
 * 精确匹配会失配。用 key↔label 映射 + 前缀包含匹配。 */
const HYGIENE_KEY_TO_LABEL = {
  '术语一致性': '术语一致性',
  '事件契约': '事件契约交叉核对+六件套完整性门禁',
  'R 回链': 'R 回链查表',
  '命令覆盖': '命令覆盖',
  '跨上下文': '跨上下文引用合规',
  '冲突': '冲突标严重级',
  '待决': '待决汇总',
  '证据等级': '证据等级核查',
  '单一事实': '单一事实来源核查',
}

/** 解析 hygiene 九项总表（markdown 表格行：项 | 状态）。缺项 → not-generated。 */
export function parseHygiene(text) {
  if (typeof text !== 'string' || text.trim() === '') return null
  const byKey = {}
  for (const line of text.split('\n')) {
    const m = line.match(/^\|\s*(.+?)\s*\|\s*(.+?)\s*\|/)
    if (m) {
      // 表格第一列 → 短键（前缀/包含匹配——防「事件契约交叉核对」精确失配；
      // slice 兜底只对 ≥2 字符生效——防单字符误匹配，T1.5 终轮隐患 3）
      const key = Object.keys(HYGIENE_KEY_TO_LABEL).find((k) =>
        m[1].includes(k) || (m[1].length >= 2 && k.includes(m[1].slice(0, 4))))
      if (key) byKey[key] = normalizeHygieneStatus(m[2])
    }
  }
  return HYGIENE_ITEMS.map((item) => {
    const key = Object.keys(HYGIENE_KEY_TO_LABEL).find((k) => HYGIENE_KEY_TO_LABEL[k] === item)
    return { item, status: byKey[key] ?? 'not-generated' }
  })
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

  /** 战术六件套卡（多上下文聚合：逐个上下文一行 + 六件套状态，简化版）。 */
  function TacticalDetail({ contexts }) {
    if (!contexts?.length) return h('div', { style: amberStyle }, '战术设计未生成（琥珀缺件）')
    return h('div', null,
      contexts.map((c) => {
        const pieces = parseTactical(c.text)
        if (!pieces) return null
        const done = pieces.filter((p) => p.present).length
        return h('div', { key: c.name, style: { marginBottom: 12 } },
          h('div', { style: { fontWeight: 600, marginBottom: 4 } },
            `${c.name}（${done}/6）`),
          h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 } },
            pieces.map((p) => h('div', {
              style: {
                padding: 6, borderRadius: 6, fontSize: 12,
                border: p.present ? '1px solid #ddd' : '1px dashed #d9a400',
                background: p.present ? '#fff' : '#fff7e6',
              },
            }, `${p.piece} ${p.present ? '✓' : '◆未生成'}`))))
      }))
  }

  /** hygiene 九项总表（逐项三态染色：fail 红=阻断，partial 橙，pass 绿点）。 */
  function HygieneDetail({ text, exists }) {
    if (!exists) return h('div', { style: amberStyle }, 'hygiene 报告未生成（琥珀缺件）')
    const items = parseHygiene(text)
    if (!items) return h('div', { style: amberStyle }, 'hygiene 报告解析失败（畸形内容）')
    return h('div', null,
      items.map((it) => {
        const color = it.status === 'fail' ? '#c00'
          : it.status === 'partial' ? '#d9a400'
          : it.status === 'pass' ? '#2a7' : '#333'
        return h('div', {
          key: it.item,
          style: {
            display: 'flex', justifyContent: 'space-between', padding: '6px 8px',
            fontSize: 13, borderBottom: '1px solid #eee', color,
          },
        },
          h('span', null, `${items.indexOf(it) + 1}. ${it.item}`),
          h('span', { style: { fontSize: 12 } },
            it.status === 'not-generated' ? '未生成'
              : it.status === 'fail' ? '阻断'
              : it.status === 'partial' ? '部分'
              : it.status === 'pass' ? '通过' : it.status))
      }))
  }

  const amberStyle = { padding: 12, color: '#d9a400', background: '#fff7e6', borderRadius: 6, fontSize: 13 }

  /** 详情区路由：按当前步选签名组件（PRD=1 / 战术=5 / hygiene=6，其他占位）。 */
  function DetailRouter({ step, details }) {
    if (step === 1 && details.prd) return h(PrdDetail, details.prd)
    if (step === 5 && details.tactical) {
      const contexts = details.tactical.contexts ?? []
      if (contexts.length) return h(TacticalDetail, { contexts })
      return h('div', { style: amberStyle }, '战术设计未生成（琥珀缺件）')
    }
    if (step === 6 && details.hygiene) return h(HygieneDetail, details.hygiene)
    return h('div', { style: { color: '#888', padding: 12 } },
      `步骤 ${step} 的详情组件未接线（第二批：其他步骤详情块）`)
  }

  return DetailRouter
}
