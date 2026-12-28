/**
 * M5 数据读取编排层（Client 侧）——T1.2 实现。
 *
 * 契约（技术设计文档 §2/§3.1/§3.4）：
 * - 调 Host 读接口（注入式 readers，单测可换假实现），聚合
 *   state/scaffold-manifest/bootstrap-config，输出视图模型；
 * - 不做解析（解析在 M7）——M5 只做编排 + 业务归因分类；
 * - 唯一聚合层（D9）：各视图（M3/M4）只消费本层视图模型，不各读各的；
 * - 部分失败返回「可用 + 失败归因」，不崩（§3.1）；
 * - 缺失归因分类（§3.4 六类）：M5 判 not-reached / skipped-optional /
 *   type-disabled，解析层判 not-generated / parse-failed / field-missing。
 *
 * 视图模型：
 * { schemaVersion: 1, ok, data: { hero, groups, nodes, files, config }, missing }
 * hero：当前组/当前节点（context.currentStep 定位）；state 不可解析时 ok:false。
 */
import { parseState, parseScaffold } from '../shared/m7-parse.js'

export const VIEW_SCHEMA_VERSION = 1

/** T1.2 资产（step-0 级：缺省 = bootstrap 未完成 → not-generated）。
 * T1.5 详情资产（路径按权威出处：PRD §8.2 版本化 PRD-vNN.md、PIPELINE
 * tactical 每上下文一份 docs/tactical/<上下文>.md、hygiene docs 根 hygiene-report.md）。
 * listDir: true 的资产需要 Host listDir 接口（ctx.fs.listDir 已验证存在）。 */
const ASSETS = [
  { key: 'state', step: 0, relPath: 'docs/state.md', parse: parseState },
  { key: 'scaffold', step: 0, relPath: 'docs/scaffold-manifest.md', parse: parseScaffold },
  { key: 'config', step: 0, relPath: 'docs/bootstrap-config.json', hostParse: true },
  // T1.5 详情资产
  { key: 'prd', step: 1, relDir: 'docs/prd', listDir: true, pick: 'latest-version' }, // PRD-vNN.md 字典序最新
  { key: 'tactical', step: 5, relDir: 'docs/tactical', listDir: true, pick: 'all-md' }, // <上下文>.md 全部
  { key: 'hygiene', step: 6, relPath: 'docs/hygiene-report.md', detail: true }, // docs 根，无子目录
  // R6 节点对话：runs.md（过程线——参与agent 列——节点 subagent 对话按钮数据源）
  { key: 'runs', step: 0, relPath: 'docs/memory/runs.md', detail: true },
  // 切片 E：0T 接手——intake-report.md（阶段映射表——仅 Takeover 有，Fresh 不建）
  { key: 'intake', step: 0, relPath: 'docs/intake/intake-report.md', detail: true },
]

/** parseTaskYaml（10.3：任务包 task.yaml 简单行解析——S1-1 样本契约，不引依赖）。 */
function parseTaskYaml(text) {
  const out = {
    story: null, feature: null, aggregate: null, behaviorFamily: null,
    validation_point: {}, whitelist: [], dod: [],
  }
  let section = null
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    if (line === 'whitelist:') { section = 'whitelist'; continue }
    if (line === 'dod:') { section = 'dod'; continue }
    if (line === 'validation_point:') { section = 'validation_point'; continue }
    if (/^-\s+/.test(line)) {
      const val = line.replace(/^-\s+/, '')
      if (section === 'whitelist') out.whitelist.push(val)
      else if (section === 'dod') out.dod.push(val)
      continue
    }
    const m = line.match(/^([A-Za-z_]+):\s*(.*)$/)
    if (!m) continue
    const [, key, val] = m
    if (section === 'validation_point' && key !== 'validation_point') {
      out.validation_point[key] = val
    } else if (key === 'validation_point') {
      section = 'validation_point'
    } else {
      out[key] = val
      section = null
    }
  }
  return out
}

/** readExecutionDetails（10.3：执行段资产——tasks 下 task.yaml 与 report.md、
 * reviews 报告、epic）。缺件 exists:false 表达，missing 只放非 not-generated 错误。 */
async function readExecutionDetails(readers, projectPath) {
  const { ctx, readAsset, listDir } = readers
  const out = {
    tasksExists: false,
    tasks: [],
    review: { exists: false, text: '' },
    epic: { exists: false, text: '' },
    baseline: { exists: false, files: [] },
    feedbackLog: { exists: false, text: '' },
    missing: [],
  }
  // epic（可选——存在则展示）
  const epic = await readAsset(ctx, projectPath, 'docs/backlog/epic-E1.md')
  if (epic.ok) out.epic = { exists: true, text: epic.data.text }
  else if (epic.code !== 'not-generated') {
    out.missing.push({ code: epic.code, field: 'docs/backlog/epic-E1.md', detail: epic.message })
  }
  // review（step 11 主证据）
  const review = await readAsset(ctx, projectPath, 'docs/reviews/ddd-consistency-report.md')
  if (review.ok) out.review = { exists: true, text: review.data.text }
  else if (review.code !== 'not-generated') {
    out.missing.push({ code: review.code, field: 'docs/reviews/ddd-consistency-report.md', detail: review.message })
  }
  // baseline（step 13 交付基线——10.6：not-generated 由 step 13 就地琥珀，不进顶部 missing）
  const baselineListing = await listDir(ctx, projectPath, 'docs/baseline')
  if (baselineListing.ok) {
    out.baseline = {
      exists: true,
      files: (baselineListing.data.files ?? []).map((name) => ({ name })),
    }
  } else if (baselineListing.code !== 'not-generated') {
    out.missing.push({ code: baselineListing.code, field: 'docs/baseline', detail: baselineListing.message })
  }
  // feedback-log（step 14 反馈回流——10.8：not-generated 不进顶部 missing，step 14 就地展示）
  const feedbackLog = await readAsset(ctx, projectPath, 'docs/memory/feedback-log.md')
  if (feedbackLog.ok) out.feedbackLog = { exists: true, text: feedbackLog.data.text }
  else if (feedbackLog.code !== 'not-generated') {
    out.missing.push({ code: feedbackLog.code, field: 'docs/memory/feedback-log.md', detail: feedbackLog.message })
  }
  // tasks 目录
  const listing = await listDir(ctx, projectPath, 'docs/backlog/tasks')
  if (!listing.ok) {
    if (listing.code !== 'not-generated') {
      out.missing.push({ code: listing.code, field: 'docs/backlog/tasks', detail: listing.message })
    }
    return out
  }
  out.tasksExists = true
  const names = (listing.data.files ?? []).filter((f) => /^[^/]+$/.test(f)) // 只取目录条目
  for (const name of names) {
    const taskPath = `docs/backlog/tasks/${name}/task.yaml`
    const reportPath = `docs/backlog/tasks/${name}/report.md`
    const taskEnv = await readAsset(ctx, projectPath, taskPath)
    // 无 task.yaml 的条目跳过（tasks 根下可能混有文件）
    if (!taskEnv.ok && taskEnv.code === 'not-generated') continue
    const reportEnv = await readAsset(ctx, projectPath, reportPath)
    out.tasks.push({
      id: name,
      taskExists: taskEnv.ok,
      task: taskEnv.ok ? parseTaskYaml(taskEnv.data.text) : null,
      taskText: taskEnv.ok ? taskEnv.data.text : null,
      report: reportEnv.ok
        ? { exists: true, text: reportEnv.data.text }
        : { exists: false, text: '' },
    })
    if (!taskEnv.ok) {
      out.missing.push({ code: taskEnv.code, field: taskPath, detail: taskEnv.message })
    }
    if (!reportEnv.ok && reportEnv.code !== 'not-generated') {
      out.missing.push({ code: reportEnv.code, field: reportPath, detail: reportEnv.message })
    }
  }
  out.tasks.sort((a, b) => a.id.localeCompare(b.id))
  return out
}

/**
 * 缺失归因分类（§3.4 六类，业务上下文类由 M5 判）：
 * 步序 > currentStep → not-reached；方法论开关显式关闭 → skipped-optional；
 * 交付类型不启用 → type-disabled；否则 not-generated（解析层兜底码）。
 * 判定依据以技术设计文档 §3.4 为准（config.flags + 交付类型，不新增 config 字段）；
 * 下方 skip-N/disabledSteps 为第二批 step-scoped 资产的占位映射——
 * T1.2 资产均为 step-0 级，这两条分支不命中，第二批补 step↔开关映射时替换。
 */
function classifyAbsence(step, context) {
  const cur = context.currentStep
  if (cur != null && step > cur) return 'not-reached' // currentStep 已知且步序超前
  const cfg = context.config ?? {}
  if (cfg.flags && cfg.flags[`skip-${step}`] === true) return 'skipped-optional'
  if ((cfg.disabledSteps ?? []).includes(step)) return 'type-disabled'
  return 'not-generated'
}

/** hero：当前组 + 当前节点 + 方法论版本（T1.4 暴露的缺口：HERO 卡契约
 * 要求 methodologyVersion/创建时间——methodologyVersion 从 bootstrap-config
 * 读（config.methodologyVersion，缺省 null）；createdAt 来自注册表 ts
 * （T2.1 M8 落地后由 listProjects/readProjectView 注入，T1.2 缺省 null）。 */
function buildHero(groups, nodes, currentStep, config, createdAt) {
  if (currentStep == null) return null
  const group = groups.find((g) => g.stages.includes(currentStep))
  const node = nodes.find((n) => n.step === currentStep)
  if (!group || !node) return null
  return {
    groupId: group.id,
    groupTitle: group.title,
    nodeStep: node.step,
    nodeTitle: node.title,
    state: node.fiveState,
    methodologyVersion: config?.methodologyVersion ?? null,
    createdAt: createdAt ?? null, // 注册表 ts（listProjects 已带 record.ts）
  }
}

/**
 * readProjectView：项目路径 + 注入式 readers + context → 视图模型。
 * readers：{ readAsset(ctx, projectPath, relPath), readConfig(ctx, projectPath) }
 * 生产路径由 Host 侧 host-read.js 提供（§3.1），单测注入假实现。
 */
export async function readProjectView({ projectPath, readers, context = {}, createdAt } = {}) {
  if (!readers?.readAsset || !readers?.readConfig || !readers?.listDir || !readers?.ctx) {
    // readers.ctx 缺失 → 显式 read-failed（不再静默降级 { projectPath }——
    // 下游 ctx.fs undefined 的 read-failed 会掩盖「readers 契约不完整」真因）
    return {
      schemaVersion: VIEW_SCHEMA_VERSION, ok: false,
      code: 'read-failed',
      message: 'readers.ctx 缺失（需 Host 真 ctx——生产由 ShellApi 注入）',
      detail: 'readProjectView requires readers.ctx + readers.readAsset + readers.readConfig + readers.listDir',
    }
  }
  const ctx = readers.ctx

  // 10.3：执行段资产并行（与 ASSETS 同时发起——不串行阻塞）
  const executionPromise = readExecutionDetails(readers, projectPath)

  // 并行读（§3.1 单项目多文件并行）+ 部分失败归因
  const settled = await Promise.allSettled(
    ASSETS.map(async (asset) => {
      if (asset.hostParse) {
        const r = await readers.readConfig(ctx, projectPath)
        return { asset, envelope: r }
      }
      if (asset.listDir) {
        // T1.5 listDir 资产：列目录 → 按 pick 规则选文件 → 逐个 readAsset
        const listing = await readers.listDir(ctx, projectPath, asset.relDir)
        if (!listing.ok) return { asset, envelope: listing }
        const files = listing.data.files.filter((f) => /^.+\.md$/.test(f))
        if (asset.pick === 'latest-version') {
          // PRD-vNN.md：字典序最新（vNN 两位无点，PRD §8.2）
          const prdFiles = files.filter((f) => /^PRD-v\d+\.md$/.test(f)).sort()
          const latest = prdFiles[prdFiles.length - 1]
          if (!latest) return { asset, envelope: { ok: false, code: 'not-generated', message: `${asset.relDir}/ 无 PRD-vNN.md` } }
          const r = await readers.readAsset(ctx, projectPath, `${asset.relDir}/${latest}`)
          return { asset, envelope: r, meta: { picked: latest } }
        }
        // tactical：全部 <上下文>.md → 逐个读（多上下文聚合）
        const contexts = []
        const missing = []
        for (const f of files) {
          const r = await readers.readAsset(ctx, projectPath, `${asset.relDir}/${f}`)
          if (r.ok) contexts.push({ name: f.replace(/\.md$/, ''), text: r.data.text })
          else missing.push({ code: r.code, field: `${asset.relDir}/${f}`, detail: r.message ?? r.detail })
        }
        return { asset, envelope: { ok: contexts.length > 0, data: { contexts }, missing }, contexts }
      }
      const r = await readers.readAsset(ctx, projectPath, asset.relPath)
      return { asset, envelope: r }
    }),
  )

  const parts = {}
  const missing = []
  let stateOk = false
  for (const s of settled) {
    const { asset, envelope } = s.status === 'fulfilled' ? s.value : {
      asset: null,
      envelope: { ok: false, code: 'read-failed', message: '读取异常' },
    }
    if (!asset) {
      missing.push({ code: 'read-failed', field: '读取', detail: envelope?.message })
      continue
    }
    if (!envelope.ok) {
      // M5 分类：业务归因优先（not-reached/skipped-optional/type-disabled），
      // 否则保留 Host 信封码（not-generated/parse-failed/read-failed）
      const absentCode = classifyAbsence(asset.step ?? 0, context)
      const code = ['not-reached', 'skipped-optional', 'type-disabled'].includes(absentCode)
        ? absentCode
        : envelope.code
      missing.push({ code, field: asset.relPath ?? asset.relDir ?? '读取', detail: envelope.message ?? envelope.detail })
      if (asset.detail || asset.listDir) {
        // 详情资产失败：details[key] 设 exists:false——详情区显示「未生成」琥珀，
        // 不是「未接线」占位（架构组 T1.5 修复轮 bug）
        parts.details = parts.details ?? {}
        parts.details[asset.key] = { text: '', exists: false }
      } else {
        parts[asset.key] = null
      }
      continue
    }
    if (asset.hostParse) {
      parts.config = envelope.data
      if (envelope.missing?.length) {
        missing.push(...envelope.missing.map((m) => ({ ...m, field: `${asset.relPath}#${m.field ?? ''}` })))
      }
      continue
    }
      if (asset.detail || asset.listDir) {
        // T1.5 详情资产：prd → {text, exists}（listDir 最新版本）；tactical → {contexts}；
        // hygiene → {text, exists}。详情组件自行解析、缺件琥珀
        parts.details = parts.details ?? {}
        if (asset.key === 'tactical') {
          // 形态统一 + exists（DetailRouter 判「未生成」 vs「解析失败」）：
          // 成功 {contexts:[...], exists:true}，失败 {contexts:[], exists:false}
          parts.details.tactical = envelope.ok
            ? { contexts: envelope.data?.contexts ?? [], exists: true }
            : { contexts: [], exists: false }
          if (envelope.ok && envelope.missing?.length) {
            missing.push(...envelope.missing.map((m) => ({ ...m, field: m.field ?? asset.relDir })))
          }
        } else {
          parts.details[asset.key] = envelope.ok
            ? { text: envelope.data.text, exists: true }
            : { text: '', exists: false }
        }        if (!envelope.ok && asset.key !== 'tactical') {
          missing.push({ code: envelope.code, field: asset.relPath ?? asset.relDir, detail: envelope.message ?? envelope.detail })
        }
        continue
      }
    const parsed = asset.parse({
      text: envelope.data.text,
      exists: true,
      context,
    })
    parts[asset.key] = parsed.ok ? parsed.data : null
    if (!parsed.ok) {
      missing.push({ code: parsed.code, field: asset.relPath, detail: parsed.detail })
    } else if (parsed.missing?.length) {
      missing.push(...parsed.missing.map((m) => ({ ...m, field: `${asset.relPath}#${m.field ?? ''}` })))
    }
    if (asset.key === 'state') stateOk = parsed.ok
  }

  // 10.3：挂载执行段（stateOk 检查之前——state 失败也可见执行段归因）
  const execution = await executionPromise
  parts.details = parts.details ?? {}
  parts.details.execution = execution
  if (execution.missing?.length) missing.push(...execution.missing)

  // 10.5：任务会话映射（Host 已统一产出 label；story ID 匹配 → byStory）
  let taskSessions = { available: false, byStory: {}, unmatched: [] }
  if (readers.listProjectSessions) {
    const ls = await readers.listProjectSessions(ctx, projectPath)
    if (ls.ok) {
      const mainId = context.mainSessionId ? String(context.mainSessionId) : null
      const byStory = {}
      const unmatched = []
      for (const s of (ls.data?.items ?? [])) {
        const sid = s.sessionId ?? s.id
        // 主会话排除：只排除 sid === mainSessionId（parentSessionId === mainSessionId
        // 的是任务会话/子会话，不排除——按 story 匹配）
        if (mainId && sid === mainId) continue
        // label 直接读（Host listProjectSessions 统一从 projections.values.title 提取）
        const label = String(s.label ?? '')
        const storyIds = label.match(/\bS\d+-\d+\b/gi) ?? []
        if (storyIds.length) {
          for (const id of new Set(storyIds.map((x) => x.toUpperCase()))) {
            ;(byStory[id] ??= []).push({ sessionId: sid, label })
          }
        } else {
          // 空 label 不静默丢弃——进 unmatched 标记 labelMissing（诊断可见）
          unmatched.push({ sessionId: sid, label, labelMissing: !label })
        }
      }
      taskSessions = { available: true, byStory, unmatched }
    }
  }
  parts.details.taskSessions = taskSessions

  if (!stateOk) {
    // state 是进度数据源：不可解析 → 项目级失败信封（视图渲染空态 + 归因）
    const stateMissing = missing.filter((m) => m.field?.startsWith('docs/state.md'))
    return {
      schemaVersion: VIEW_SCHEMA_VERSION,
      ok: false,
      code: stateMissing[0]?.code ?? 'not-generated',
      message: stateMissing[0]?.detail ?? 'state.md 不可解析',
      detail: stateMissing[0]?.detail ?? 'state.md 不可解析',
      missing,
    }
  }

  const state = parts.state
  return {
    schemaVersion: VIEW_SCHEMA_VERSION,
    ok: true,
    data: {
      hero: buildHero(state.groups, state.nodes, context.currentStep, parts.config, createdAt),
      groups: state.groups,
      nodes: state.nodes,
      files: parts.scaffold ?? null,
      config: parts.config ?? null,
      details: parts.details ?? {}, // T1.5 详情资产（prd/tactical/hygiene 原始信封）
    },
    missing,
  }
}
