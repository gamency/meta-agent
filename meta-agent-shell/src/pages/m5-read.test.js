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
import { readAsset, readConfig } from '../host/host-read.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const FX = join(HERE, '..', 'shared', '__fixtures__')

/** 假 ctx.fs：直读 fixture 目录（resolve 返回 {targetKey}，readText 读文件）。
 *  overrides 键为 relPath（如 'docs/state.md'），按后缀匹配 resolve 后的全路径。 */
function fakeFs(overrides = {}) {
  const read = (fullPath) => {
    const rel = fullPath.replace(/^.*?(docs\/.*)$/, '$1') // 取 docs/ 之后的相对路径
    if (overrides[rel] !== undefined) return overrides[rel]
    // T1.5 详情资产合成内容（fixture 项目未产出——组件按真实格式解析、缺件降级测另行覆盖）
    if (rel === 'docs/prd/PRD.md') return '| D1 目标用户 | 电力用户 |\n| D3 范围边界 | MVP |\n'
    if (rel === 'docs/tactical/tactical-design.md') return '# 战术设计\n## 事件清单\n## 命令清单\n'
    if (rel === 'docs/hygiene/hygiene-report.md') return '| 术语一致性 | 通过 |\n'
    return readFileSync(join(FX, rel.replace(/^docs\//, '')), 'utf8')
  }
  return {
    resolve: async (p) => ({ targetKey: p }),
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

/** 生产形态 readers（Host 读层 + 假 ctx.fs）。 */
function hostReaders(ctx) {
  return { ctx, readAsset, readConfig }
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

test('并行读：三资产并发调用 readers', async () => {
  const calls = []
  const readers = {
    readAsset: async (ctx, p, rel) => {
      calls.push(rel)
      return { ok: true, data: { text: readFileSync(join(FX, rel.replace(/^docs\//, '')), 'utf8') } }
    },
    readConfig: async () => {
      calls.push('config')
      return { ok: true, data: { delivery: 'web' }, missing: [] }
    },
  }
  await readProjectView({ projectPath: '/p', readers, context: {} })
  assert.equal(calls.length, 6) // T1.2 三资产 + T1.5 三详情资产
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

test('readers 未注入 → 读失败信封（read-failed，不借写码）', async () => {
  const view = await readProjectView({ projectPath: '/p', context: {} })
  assert.equal(view.ok, false)
  assert.equal(view.code, 'read-failed')
  assert.match(view.message, /readers 未注入/)
})

test('readers.readConfig 缺失 → read-failed 信封（定位到具体缺失）', async () => {
  const view = await readProjectView({
    projectPath: '/p',
    readers: { readAsset: async () => ({ ok: true, data: { text: '' } }) },
    context: {},
  })
  assert.equal(view.ok, false)
  assert.equal(view.code, 'read-failed')
  assert.match(view.message, /readConfig 缺失/)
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
