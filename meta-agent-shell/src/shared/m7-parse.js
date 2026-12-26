/**
 * M7 解析层（共享，纯函数）——T1.1 实现。
 *
 * 契约（技术设计文档 §3.4，T1.1 定稿）：
 * - 纯函数（无文件/网络 IO、无全局态、可单测；**允许 console.warn 留痕**
 *   ——防误用提示不改变返回结构，工程留痕不算 IO）；
 * - 签名：parseX({ text, exists, context }) → { schemaVersion, ok, data, missing }
 *   text 是文件内容，exists 是文件存在性（M5/Host 传入，解析层据此判 not-generated）。
 * - context：{ currentStep, config, gateVerdict, typeDisabledSteps,
 *   skippedOptionalSteps }——业务上下文类归因（not-reached / skipped-optional /
 *   type-disabled）由 M5 判，解析层不硬塞。
 * - 信封：成功 {schemaVersion:1, ok:true, data, missing}；文件级失败
 *   {schemaVersion:1, ok:false, code, detail, missing}——解析失败也返回结构，不 throw。
 * - missing 每项 {code, field?, detail?}，code 为稳定 kebab-case，detail 带原始片段。
 * - 归属定稿：组状态聚合 + 两态→五态派生放解析层（产品规则，确定可测）。
 *
 * 六类归因边界：解析层判 not-generated / parse-failed / field-missing；
 * not-reached / skipped-optional / type-disabled 由 M5 判（§3.4 表）。
 */
export const PARSE_SCHEMA_VERSION = 1

/**
 * 5 组定义——**PRD v0.12 §7.1 原文定死**（写死，不依赖 context.groups 兜底；
 * 组变更 = PRD 变更，`context.groups` 覆盖仅留作内部测试用）：
 *   1 准备      [0 Bootstrap、0T 接手（变体，仅接手项目出现）]
 *   2 产品定义  [1 PRD 收敛、2 UI 原型（可选）]
 *   3 设计与架构 [3 事件风暴、4 战略 DDD、5 战术 DDD、6 上下文治理、7 架构 Backbone]
 *   4 拆解切片  [8 Task Packaging、9 切片]
 *   5 开发交付  [10 执行、11 质量门禁、12 构建部署、13 交付验收、14 反馈回流]
 * 流程定义 15 节点（0–14）；项目 state.md 行数可少于 15（未定义步不在表内），
 * 解析层按存在的行聚合，无对应节点的组返回 state:'empty'。
 * 0T 裁决（T1.1 收尾，2026-12-14，架构组建议 (a)）：**0T 不占独立行**——
 * 接手项目用 step 0 行的状态表达变体，intake 标记经 config.intake 判
 * （SPEC-02 §七 v0.9.2）；state.md 若出现 0T 行按 parse-failed 报
 * （契约违规，诚实报错，不是误报——契约已定 0T 不入文件）。
 */
const DEFAULT_GROUPS = [
  { id: 'g1-prep', title: '准备', stages: [0] },
  { id: 'g2-product-def', title: '产品定义', stages: [1, 2] },
  { id: 'g3-design-arch', title: '设计与架构', stages: [3, 4, 5, 6, 7] },
  { id: 'g4-slicing', title: '拆解切片', stages: [8, 9] },
  { id: 'g5-delivery', title: '开发交付', stages: [10, 11, 12, 13, 14] },
]

/** 构造 missing 项。 */
function missingItem(code, field, detail) {
  const item = { code }
  if (field) item.field = field
  if (detail !== undefined) item.detail = detail
  return item
}

/** 成功信封。 */
function ok(data, missing = []) {
  return { schemaVersion: PARSE_SCHEMA_VERSION, ok: true, data, missing }
}

/** 失败信封（文件级，不抛）。 */
function fail(code, detail, missing = []) {
  return { schemaVersion: PARSE_SCHEMA_VERSION, ok: false, code, detail, missing }
}

/** 从 markdown 表格行抽单元格（去首尾空白）。 */
function cells(line) {
  return line.split('|').slice(1, -1).map((c) => c.trim())
}

/**
 * 状态词 → 两态。L3 约定 in_progress/completed；兼容真实 fixture 的 ✅/⏳ 写法。
 * 「未开始/⏳」是合法文件态（SPEC-02 §七 v0.9.1：未开始的步允许显式标行）；
 * 无法识别（派生态误写入，如“待审批”）→ 返回 null，调用方记
 * field-missing missing 项（原始单元格进 detail）——不静默降级为
 * not-started（PRD §9 诚实口径：缺失必须分类归因，不得静默补默认值）。
 */
function toTwoState(raw) {
  if (/完成|✅|completed/i.test(raw)) return 'completed'
  if (/进行|in_progress|in progress/i.test(raw)) return 'in_progress'
  if (/未开始|⏳|not started|not_started/i.test(raw)) return 'not-started'
  return null
}

/**
 * 两态 → 五态派生（产品规则，解析层实现）。
 * 信任文件两态（completed/in_progress 直接映射）；not-started 来自文件显式标记
 * 或缺省；type-disabled / skipped-optional 归因（由 M5 判后经 context 传入）
 * →不适用，带 notApplicableReason 供 UI 悬停显示原因（PRD §7.1）；
 * gateVerdict 驳回 →驳回回退。
 * 注：step>currentStep 的强制降级已删——文件是事实源，currentStep 只用于
 * M5 判 not-reached；不一致数据（文件说完成但步序超前）按文件显示，不静默改写。
 */
function toFiveState(node, ctx) {
  if (node.attribution === 'type-disabled' || node.attribution === 'skipped-optional') {
    node.notApplicableReason = node.attribution
    return 'not-applicable'
  }
  if (ctx.gateVerdict?.rejectedSteps?.includes(node.step)) return 'rejected'
  if (node.twoState === 'completed') return 'completed'
  if (node.twoState === 'in_progress') return 'in_progress'
  return 'not-started'
}

/** 组状态聚合（PRD §7.1）：组内 驳回>进行中>未开始>完成，全不适用→不适用；
 * 组内 applicable 节点全完成且无 rejected/in_progress/not-started → completed
 * （not-applicable 不参与判定——混合 completed+not-applicable 判 completed）。
 * 组进度 = {done: 完成节点数, total: 适用节点数}（PRD 组显示「●4/5」需要
 * done/total，不是比率数字——T1.4 暴露的契约缺口已回改）；无节点组 → null。 */
function aggregateGroup(group, nodes) {
  const own = nodes.filter((n) => group.stages.includes(n.step))
  const applicable = own.filter((n) => n.fiveState !== 'not-applicable')
  const completed = applicable.filter((n) => n.fiveState === 'completed').length
  if (own.length === 0) return { state: 'empty', progress: null }
  if (own.every((n) => n.fiveState === 'not-applicable')) return { state: 'not-applicable', progress: null }
  if (own.some((n) => n.fiveState === 'rejected')) return { state: 'rejected', progress: { done: completed, total: applicable.length } }
  if (own.some((n) => n.fiveState === 'in_progress')) return { state: 'in_progress', progress: { done: completed, total: applicable.length } }
  if (own.some((n) => n.fiveState === 'not-started')) return { state: 'not-started', progress: { done: completed, total: applicable.length } }
  return { state: 'completed', progress: { done: completed, total: applicable.length } }
}

/**
 * parseState：state.md → { groups[], nodes[], missing }。
 * 真实格式（L3，fixture：Meta-Agent/docs/state.md）：
 *   markdown 表格「阶段 | 状态 | 断点 | 证据」，阶段形如「1 产品设计」。
 */
export function parseState({ text, exists, context = {} } = {}) {
  if (exists === false) {
    return fail('not-generated', 'state.md 不存在', [])
  }
  if (typeof text !== 'string' || text.trim() === '') {
    return fail('parse-failed', 'state.md 为空或非文本', [])
  }
  const lines = text.split('\n').map((l) => l.trim())
  const tableStart = lines.findIndex((l) => /^\|.*\|/.test(l) && /阶段/.test(l))
  if (tableStart === -1) {
    return fail('parse-failed', '缺表格头（阶段|状态|断点|证据）', [])
  }
  const header = cells(lines[tableStart])
  const required = ['阶段', '状态']
  const absent = required.filter((r) => !header.includes(r))
  if (absent.length) {
    return fail('parse-failed', `表格头缺列：${absent.join('/')}`, [])
  }
  const nodes = []
  const missing = []
  // 10.2：步骤唯一性校验——同一 step 出现两次 → parse-failed（不静默渲染重复节点）
  const seen = new Map() // step -> 首次出现行原文
  const duplicates = []
  const typeDisabled = new Set(context.typeDisabledSteps ?? [])
  const skippedOptional = new Set(context.skippedOptionalSteps ?? [])
  for (const line of lines.slice(tableStart + 1)) { // 表头之后
    if (!/^\|.*\|/.test(line)) continue
    const c = cells(line)
    if (c.length > 0 && c.every((cell) => /^:?-+:?$/.test(cell))) continue // 分隔行
    if (c.length < 2) {
      missing.push(missingItem('parse-failed', undefined, `行表格列不足：${line.slice(0, 40)}`))
      continue
    }
    const m = c[0].match(/^(\d+)\s*(.*)$/)
    if (!m) {
      missing.push(missingItem('parse-failed', '阶段', `无法解析阶段号：${c[0].slice(0, 40)}`))
      continue
    }
    const step = Number(m[1])
    // 10.2：唯一性校验——重复 step → parse-failed（数据源错误，不静默去重）
    if (seen.has(step)) {
      duplicates.push({ step, first: seen.get(step), duplicate: line })
      continue // 重复行不入 nodes（防 3/7 假进度）
    }
    seen.set(step, line)
    const twoState = toTwoState(c[1])
    if (twoState === null) {
      // 状态列值无法识别（派生态误写入等）——记 field-missing 归因，节点兜底渲染
      missing.push(missingItem('field-missing', '状态', `状态列值无法识别：${c[1]}`))
    }
    nodes.push({
      step,
      title: m[2],
      twoState: twoState ?? 'not-started', // 兜底渲染，missing 归因可见（PRD §9）
      attribution: typeDisabled.has(step) ? 'type-disabled'
        : skippedOptional.has(step) ? 'skipped-optional' : undefined,
      fiveState: null, // 循环内引用 context，先占位
      breakpoint: c[2] || null,
      evidence: c[3] || null,
    })
  }
  for (const n of nodes) n.fiveState = toFiveState(n, context)
  if (nodes.length === 0) {
    return fail('parse-failed', '表格无数据行', [])
  }
  // 10.2：重复步骤 → parse-failed（不静默渲染——数据源错误诚实报错）
  if (duplicates.length > 0) {
    return fail(
      'parse-failed',
      `state.md 步骤重复：${duplicates.map((d) => `step ${d.step}`).join('、')}；每步必须唯一`,
      missing,
    )
  }
  const groups = (context.groups ?? DEFAULT_GROUPS).map((g) => {
    const agg = aggregateGroup(g, nodes)
    return { ...g, state: agg.state, progress: agg.progress }
  })
  if (context.groups && JSON.stringify(context.groups) !== JSON.stringify(DEFAULT_GROUPS)) {
    console.warn('[meta-agent-shell] context.groups 与 PRD 定死的 5 组不一致——覆盖仅允许内部测试用，生产路径勿传')
  }
  return ok({ groups, nodes }, missing)
}

/** parseConfig：bootstrap-config.json → 配置对象 + 字段缺失归因。 */
export function parseConfig({ text, exists, context = {} } = {}) {
  if (exists === false) {
    return fail('not-generated', 'bootstrap-config.json 不存在', [])
  }
  if (typeof text !== 'string' || text.trim() === '') {
    return fail('parse-failed', 'bootstrap-config.json 为空或非文本', [])
  }
  let cfg
  try {
    cfg = JSON.parse(text)
  } catch (e) {
    return fail('parse-failed', `JSON 解析失败：${String(e.message).slice(0, 80)}`, [])
  }
  if (typeof cfg !== 'object' || cfg === null || Array.isArray(cfg)) {
    return fail('parse-failed', '顶层必须是对象', [])
  }
  const missing = []
  for (const f of ['schema', 'delivery', 'complexity']) {
    if (cfg[f] === undefined || cfg[f] === null || cfg[f] === '') {
      missing.push(missingItem('field-missing', f, '必填字段为空'))
    }
  }
  // 方法论开关缺省视为 false（M5 判 skipped-optional 的原料）
  const data = {
    schema: cfg.schema ?? null,
    delivery: cfg.delivery ?? null,
    complexity: cfg.complexity ?? null,
    flags: {
      memory: cfg.memory === true,
      skills: cfg.skills === true,
      constitution: cfg.constitution === true || cfg.redlines === true,
      pipeline: cfg.pipeline === true,
    },
    // 接手标记与文档位置（T2.3 用；Fresh 项目缺省 null，非必填——不强制 field-missing）
    intake: cfg.intake ?? null,
    docPath: cfg.docPath ?? null,
    // 方法论版本快照（T1.4 暴露的生产路径缺口：buildHero 读它但 parseConfig
    // 没提取 → 生产永远 null。bootstrap 阶段写入，非必填——缺省 null 不进 missing）
    methodologyVersion: cfg.methodologyVersion ?? null,
    raw: cfg,
  }
  return ok(data, missing)
}

/** parseScaffold：scaffold-manifest.md → 文件/目录清单。 */
export function parseScaffold({ text, exists, context = {} } = {}) {
  if (exists === false) {
    return fail('not-generated', 'scaffold-manifest.md 不存在', [])
  }
  if (typeof text !== 'string' || text.trim() === '') {
    return fail('parse-failed', 'scaffold-manifest.md 为空或非文本', [])
  }
  const lines = text.split('\n')
  const missing = []
  const files = []
  const dirs = []
  let section = null
  for (const line of lines) {
    const h = line.match(/^##\s*(文件|目录)/)
    if (h) { section = h[1] === '文件' ? 'files' : 'dirs'; continue }
    if (!/^\|.*\|/.test(line)) continue
    const c = cells(line)
    if (c.length > 0 && c.every((cell) => /^:?-+:?$/.test(cell))) continue // 分隔行
    if (!c[0] || c[0].startsWith('路径')) continue
    if (c.length < 2) {
      missing.push(missingItem('parse-failed', undefined, `清单行列表格列不足：${line.slice(0, 40)}`))
      continue
    }
    const item = { path: c[0], what: c[1] || null, usage: c[2] || null }
    if (section === 'files') files.push(item)
    else if (section === 'dirs') dirs.push(item)
  }
  if (files.length === 0 && dirs.length === 0) {
    return fail('parse-failed', '无文件/目录清单行', [])
  }
  return ok({ files, dirs }, missing)
}

/** 第二批（T1.x 后）：parseDecisions / parseMemory / parseExecutionMap。 */
export function parseDecisions() {
  throw new Error('M7 parseDecisions: 第二批（T1.x）')
}
export function parseMemory() {
  throw new Error('M7 parseMemory: 第二批（T1.x）')
}
export function parseExecutionMap() {
  throw new Error('M7 parseExecutionMap: 第二批（T1.x）')
}
