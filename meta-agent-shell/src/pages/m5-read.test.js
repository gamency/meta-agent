/**
 * M5 编排层 + Host 读接口单测（T1.2 验收）。
 * 运行：node --test src/pages/m5-read.test.js src/host/host-read.test.js
 *
 * fixture：__fixtures__/（state.md / scaffold-manifest.md / bootstrap-config.json）。
 * M5 用注入式假 readers（生产由 Host host-read.js 提供）；Host 读层用假 ctx.fs
 * 直读 fixture 文件。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { readProjectView } from './m5-read.js'
import { readAsset, readConfig, listDir, listProjects } from '../host/host-read.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const FX = join(HERE, '..', 'shared', '__fixtures__')

/** 假 ctx.fs：直读 fixture 目录（resolve 返回 {targetKey}，readText 读文件）。
 *  overrides 键为 relPath（如 'docs/state.md'），按后缀匹配 resolve 后的全路径。 */
function fakeFs(overrides = {}) {
  const read = (fullPath) => {
    const rel = fullPath.replace(/^.*?(docs\/.*)$/, '$1') // 取 docs/ 之后的相对路径
    if (overrides[rel] !== undefined) return overrides[rel]
    // T1.5 详情资产合成内容（fixture 项目未产出——按权威路径形态合成：
    // PRD 版本化 PRD-vNN.md、tactical 多上下文、hygiene docs 根）
    if (rel === 'docs/prd/PRD-v03.md') return '| D1 产品本质 | 电力交易 |\n'
    if (rel === 'docs/tactical/读数管理.md') return '# 读数管理\n## 聚合\n## 状态机\n'
    if (rel === 'docs/tactical/其他上下文.md') return '# 其他上下文\n## 聚合\n'
    if (rel === 'docs/tactical/读数管理-2.md') return '# 其他上下文\n## 聚合\n'
    if (rel === 'docs/hygiene-report.md') return '| 术语一致性 | 通过 |\n'
    return readFileSync(join(FX, rel.replace(/^docs\//, '')), 'utf8')
  }
  return {
    resolve: async (p) => ({ targetKey: p }),
    listDir: async (target) => {
      const rel = (target.targetKey ?? '').replace(/^.*?(docs\/.*)\/?$/, '$1')
      if (overrides[rel] === '__MISSING_DIR__') {
        const e = new Error('ENOENT')
        e.code = 'FS_NOT_FOUND'
        throw e
      }
      // 合成目录内容（按资产类型）
      if (rel === 'docs/prd') return [{ name: 'PRD-v03.md' }, { name: 'PRD-v02.md' }]
      if (rel === 'docs/tactical') return [{ name: '读数管理.md' }, { name: '其他上下文.md' }]
      return []
    },
    readText: async (target) => {
      const rel = (target.targetKey ?? '').replace(/^.*?(docs\/.*)$/, '$1')
      if (overrides[rel] === '__MISSING__') {
        const e = new Error('ENOENT: no such file or directory')
        e.code = 'FS_NOT_FOUND'
        throw e
      }
      return read(target.targetKey)
    },
  }
}

/** 生产形态 readers（Host 读层 + 假 ctx.fs；含 listDir）。 */
function hostReaders(ctx) {
  return { ctx, readAsset, readConfig, listDir }
}

test('全资产可用：视图模型含 hero/groups/nodes/files/config', async () => {
  const view = await readProjectView({
    projectPath: '/fake/project',
    readers: hostReaders({ fs: fakeFs() }),
    context: { currentStep: 0 },
  })
  assert.equal(view.ok, true)
  assert.equal(view.schemaVersion, 1)
  assert.equal(view.data.groups.length, 5)
  assert.equal(view.data.nodes.length, 10)
  assert.equal(view.data.files.files.length, 7)
  assert.equal(view.data.config.delivery, 'web')
  assert.deepEqual(view.missing, [])
  // hero：currentStep=0 → g1-prep 组 + step 0 节点
  assert.equal(view.data.hero.groupId, 'g1-prep')
  assert.equal(view.data.hero.nodeStep, 0)
})

test('并行读：六资产并发调用 readers（含 listDir）', async () => {
  const calls = []
  const readers = {
    ctx: {}, // M5 契约：readers.ctx（truthy——null 也过不了检查）
    readAsset: async (ctx, p, rel) => {
      calls.push(rel)
      return { ok: true, data: { text: readFileSync(join(FX, rel.replace(/^docs\//, '')), 'utf8') } }
    },
    readConfig: async () => {
      calls.push('config')
      return { ok: true, data: { delivery: 'web' }, missing: [] }
    },
    listDir: async (ctx, p, dir) => {
      calls.push(`list:${dir}`)
      if (dir === 'docs/prd') return { ok: true, data: { files: ['PRD-v02.md', 'PRD-v03.md'] } }
      if (dir === 'docs/tactical') return { ok: true, data: { files: ['读数管理.md'] } }
      return { ok: true, data: { files: [] } }
    },
  }
  await readProjectView({ projectPath: '/p', readers, context: {} })
  // state/scaffold/hygiene/runs/intake 5 readAsset + PRD（listDir+readAsset 最新）2 + tactical（listDir+readAsset）2 + config 1 + execution（epic+review+feedback-log readAsset 3 + tasks listDir+baseline listDir 2）= 15
  assert.equal(calls.length, 15)
  assert.ok(calls.includes('list:docs/prd'))
  assert.ok(calls.includes('list:docs/tactical'))
  assert.ok(calls.includes('docs/prd/PRD-v03.md')) // 字典序最新被选
})

test('部分失败：scaffold 缺失 → 可用 + not-generated 归因', async () => {
  const readers = hostReaders({
    fs: fakeFs({ 'docs/scaffold-manifest.md': '__MISSING__' }),
  })
  const view = await readProjectView({
    projectPath: '/p', readers, context: { currentStep: 0 },
  })
  assert.equal(view.ok, true) // state 可用 → 项目级成功
  assert.equal(view.data.files, null) // scaffold 不可用
  assert.equal(view.missing.length, 1)
  assert.equal(view.missing[0].code, 'not-generated')
  assert.equal(view.missing[0].field, 'docs/scaffold-manifest.md')
  // state 仍渲染
  assert.equal(view.data.nodes.length, 10)
})

test('state 缺失 → 项目级失败信封（视图渲染空态）', async () => {
  const readers = hostReaders({
    fs: fakeFs({ 'docs/state.md': '__MISSING__' }),
  })
  const view = await readProjectView({ projectPath: '/p', readers, context: {} })
  assert.equal(view.ok, false)
  assert.equal(view.code, 'not-generated')
  assert.equal(view.missing.length, 1)
})

test('归因分类：currentStep 靠前 + step-0 资产缺失 → not-reached', async () => {
  // step-0 资产（state）与 currentStep=-1：步序 > 当前步 → not-reached
  const readers = hostReaders({
    fs: fakeFs({ 'docs/state.md': '__MISSING__' }),
  })
  const view = await readProjectView({
    projectPath: '/p', readers, context: { currentStep: -1 },
  })
  assert.equal(view.ok, false)
  assert.equal(view.missing[0].code, 'not-reached')
})

test('端到端：config.methodologyVersion → readProjectView → hero（T1.4 缺口修——fixture 不绕过 buildHero）', async () => {
  // 走 readProjectView（非手工 hero）——验证 parseConfig 提取 → buildHero 读取贯通
  const cfg = JSON.parse(readFileSync(join(FX, 'bootstrap-config.json'), 'utf8'))
  cfg.methodologyVersion = 'v2.1'
  const readers = hostReaders({
    fs: fakeFs({ 'docs/bootstrap-config.json': JSON.stringify(cfg) }),
  })
  const view = await readProjectView({
    projectPath: '/p', readers, context: { currentStep: 0 },
  })
  assert.equal(view.ok, true)
  assert.equal(view.data.hero.methodologyVersion, 'v2.1') // 生产路径贯通，非 null
})

test('readers 未注入 → read-failed 信封（read-failed，不借写码）', async () => {
  const view = await readProjectView({ projectPath: '/p', context: {} })
  assert.equal(view.ok, false)
  assert.equal(view.code, 'read-failed')
  assert.match(view.message, /readers\.ctx/)
})

test('readers.readConfig 缺失 → read-failed 信封（readers 契约不完整显式）', async () => {
  const view = await readProjectView({
    projectPath: '/p',
    readers: {
      ctx: null,
      readAsset: async () => ({ ok: true, data: { text: '' } }),
      listDir: async () => ({ ok: true, data: { files: [] } }),
    },
    context: {},
  })
  assert.equal(view.ok, false)
  assert.equal(view.code, 'read-failed')
})

test('listDir 资产失败：details[key] exists:false（详情区显示「未生成」非「未接线」）', async () => {
  // PRD 目录不存在 → details.prd = {text:'', exists:false} → DetailRouter 渲染琥珀「PRD 未生成」
  const readers = {
    ctx: {}, // ctx 存在——测 listDir 失败路径（不是 ctx 检查）
    readAsset: async (ctx, p, rel) => {
      // state.md 用真实 fixture（其余随便）
      if (rel === 'docs/state.md') {
        return { ok: true, data: { text: readFileSync(join(FX, 'state.md'), 'utf8') } }
      }
      return { ok: true, data: { text: 'x' } }
    },
    readConfig: async () => ({ ok: true, data: {}, missing: [] }),
    listDir: async () => ({ ok: false, code: 'not-generated', message: 'docs/prd/ 目录不存在' }),
  }
  const view = await readProjectView({ projectPath: '/p', readers, context: { currentStep: 1 } })
  assert.equal(view.ok, true) // state 可用
  assert.deepEqual(view.data.details.prd, { text: '', exists: false }) // 关键：details 设了
  assert.equal(view.missing.some((m) => m.field === 'docs/prd'), true) // prd 归因 field 正确（非 'undefined'）
})

test('readers.listDir 缺失 → read-failed 信封（readers 契约不完整显式）', async () => {
  const view = await readProjectView({
    projectPath: '/p',
    readers: { ctx: null, readAsset: async () => ({ ok: true, data: { text: '' } }), readConfig: async () => ({ ok: true, data: {}, missing: [] }) },
    context: {},
  })
  assert.equal(view.ok, false)
  assert.equal(view.code, 'read-failed')
})

test('listProjects（T2.4）：readRegistry 不可用 → registry-unavailable 直通（不伪装空列表）', async () => {
  // readRegistry 走 M8 getDomainHandle（未 open → registry-unavailable）——
  // listProjects 对注册表失败的直通：F1 不伪装成「没有项目」
  const r = await listProjects({ fs: fakeFs() })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'registry-unavailable')
})

test('readers.ctx 缺失 → read-failed 信封（显式契约失败——不静默降级）', async () => {
  // readers 有 readAsset/readConfig/listDir 但缺 ctx——显式 read-failed
  // （不再兜底 { projectPath } → 下游 ctx.fs undefined 的 read-failed 掩盖真因）
  const readers = {
    readAsset: async () => ({ ok: true, data: { text: '' } }),
    readConfig: async () => ({ ok: true, data: {}, missing: [] }),
    listDir: async () => ({ ok: true, data: { files: [] } }),
  }
  const view = await readProjectView({ projectPath: '/p', readers, context: {} })
  assert.equal(view.ok, false)
  assert.equal(view.code, 'read-failed')
  assert.match(view.message, /readers\.ctx 缺失/)
})

test('Host readAsset：真实 fixture 读取成功', async () => {
  const r = await readAsset({ fs: fakeFs() }, '/p', 'docs/state.md')
  assert.equal(r.ok, true)
  assert.match(r.data.text, /阶段 \| 状态/)
})

test('Host readAsset：文件缺失 → not-generated 信封', async () => {
  const r = await readAsset({ fs: fakeFs({ 'docs/state.md': '__MISSING__' }) }, '/p', 'docs/state.md')
  assert.equal(r.ok, false)
  assert.equal(r.code, 'not-generated')
  assert.match(r.detail, /ENOENT|no such file/)
})

test('Host readConfig：坏 JSON → parse-failed 信封（不吞成成功）', async () => {
  const r = await readConfig({ fs: fakeFs({ 'docs/bootstrap-config.json': '{bad json' }) }, '/p')
  assert.equal(r.ok, false)
  assert.equal(r.code, 'parse-failed')
  assert.match(r.message, /JSON 解析失败/)
})

test('Host readAsset：权限错误 → read-failed 信封（不借解析码）', async () => {
  const fs = {
    resolve: async (p) => ({ targetKey: p }),
    readText: async () => {
      const e = new Error('EACCES: permission denied')
      e.code = 'FS_PERMISSION_DENIED'
      throw e
    },
  }
  const r = await readAsset({ fs }, '/p', 'docs/state.md')
  assert.equal(r.ok, false)
  assert.equal(r.code, 'read-failed')
})

test('Host readConfig：配置对象 + 字段级 missing', async () => {
  const full = { schema: 'meta-agent-config/1', delivery: 'web', complexity: 'std' }
  const r = await readConfig({ fs: fakeFs({ 'docs/bootstrap-config.json': JSON.stringify(full) }) }, '/p')
  assert.equal(r.ok, true)
  assert.equal(r.data.delivery, 'web')
  assert.equal(r.missing.length, 0)
  // 缺 delivery + complexity → 两条 field-missing 归因
  const partial = { schema: 'meta-agent-config/1' }
  const r2 = await readConfig({ fs: fakeFs({ 'docs/bootstrap-config.json': JSON.stringify(partial) }) }, '/p')
  assert.equal(r2.ok, true)
  assert.equal(r2.missing.length, 2)
  assert.equal(r2.missing[0].code, 'field-missing')
  assert.equal(r2.missing[0].field, 'delivery')
})
