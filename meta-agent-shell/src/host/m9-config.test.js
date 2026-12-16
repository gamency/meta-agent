/**
 * M9 writeConfig 单测（T2.2 验收）。
 * 运行：node --test src/host/m9-config.test.js
 *
 * fake ctx.fs：resolve → {targetKey}，writeText 写内存 map，readText 读。
 * roundtrip：writeConfig → readConfig（host-read）→ parseConfig 一致。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeConfig } from './m9-config.js'
import { readConfig } from './host-read.js'

/** 假 ctx.fs（内存 store；writeText 可抛错模拟沙箱/IO 失败）。 */
function fakeFs(store = new Map(), writeThrow = null) {
  return {
    resolve: async (p) => ({ targetKey: p }),
    writeText: async (target, content) => {
      if (writeThrow) {
        const e = new Error(writeThrow)
        e.code = writeThrow.includes('SANDBOX') ? 'FS_SANDBOX_DENIED' : 'FS_IO_ERROR'
        throw e
      }
      store.set(target.targetKey, content)
    },
    readText: async (target) => store.get(target.targetKey) ?? '',
  }
}

const fullConfig = {
  schema: 'meta-agent-config/1',
  delivery: 'web',
  complexity: 'std',
  memory: true,
  skills: true,
  constitution: true,
  pipeline: true,
}

test('writeConfig：成功写入 → {ok:true, data:{path}}', async () => {
  const store = new Map()
  const r = await writeConfig({ fs: fakeFs(store) }, '/p', fullConfig)
  assert.equal(r.ok, true)
  assert.equal(r.data.path, 'docs/bootstrap-config.json')
  assert.ok(store.has('/p/docs/bootstrap-config.json'))
})

test('writeConfig：缺必填字段 → schema-rejected（不写）', async () => {
  const store = new Map()
  const missingDelivery = { ...fullConfig }
  delete missingDelivery.delivery
  const r = await writeConfig({ fs: fakeFs(store) }, '/p', missingDelivery)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'schema-rejected')
  assert.match(r.message, /缺必填字段/)
  assert.equal(store.size, 0) // 没写
  // 多个缺失
  const empties = await writeConfig({ fs: fakeFs(store) }, '/p', {})
  assert.equal(empties.code, 'schema-rejected')
  assert.match(empties.message, /schema\/delivery\/complexity/)
})

test('writeConfig：缺必填字段（null/空串也算缺——与 parseConfig 一致）→ schema-rejected 不写', async () => {
  const store = new Map()
  const nullDelivery = { ...fullConfig, delivery: null }
  const r = await writeConfig({ fs: fakeFs(store) }, '/p', nullDelivery)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'schema-rejected')
  assert.equal(store.size, 0) // 没写
  const emptyStr = { ...fullConfig, complexity: '' }
  const r2 = await writeConfig({ fs: fakeFs(store) }, '/p', emptyStr)
  assert.equal(r2.code, 'schema-rejected')
})

test('writeConfig：sandbox-denied（FS_SANDBOX_DENIED，F9）——code 与 message 双查', async () => {
  // message 含码（现有路径）
  const r = await writeConfig(
    { fs: fakeFs(new Map(), 'FS_SANDBOX_DENIED: workspace 外写被拒') }, '/p', fullConfig)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'sandbox-denied')
  assert.match(r.message, /沙箱拒/)
  // code-only（只设 code 不设 message）——优先查 e.code 的路径
  const fs2 = {
    resolve: async (p) => ({ targetKey: p }),
    writeText: async () => { const e = new Error('denied'); e.code = 'FS_SANDBOX_DENIED'; throw e },
  }
  const r2 = await writeConfig({ fs: fs2 }, '/p', fullConfig)
  assert.equal(r2.code, 'sandbox-denied')
})

test('writeConfig：其他 IO 失败 → write-failed（不抛）', async () => {
  const r = await writeConfig(
    { fs: fakeFs(new Map(), 'EIO: disk full') }, '/p', fullConfig)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'write-failed')
  assert.match(r.message, /写入失败/)
})

test('roundtrip：writeConfig → readConfig → parseConfig 一致（对称性）', async () => {
  const store = new Map()
  const ctx = { fs: fakeFs(store) }
  const w = await writeConfig(ctx, '/p', fullConfig)
  assert.equal(w.ok, true)
  const rr = await readConfig(ctx, '/p')
  assert.equal(rr.ok, true)
  assert.equal(rr.data.delivery, 'web')
  assert.equal(rr.data.complexity, 'std')
  assert.equal(rr.data.flags.memory, true)
  assert.equal(rr.data.flags.pipeline, true)
  assert.deepEqual(rr.missing, [])
})

test('覆盖式写：第二次写覆盖第一次（修正语义）', async () => {
  const store = new Map()
  const ctx = { fs: fakeFs(store) }
  await writeConfig(ctx, '/p', fullConfig)
  const updated = { ...fullConfig, delivery: 'backend', complexity: 'complex' }
  const w2 = await writeConfig(ctx, '/p', updated)
  assert.equal(w2.ok, true)
  const rr = await readConfig(ctx, '/p')
  assert.equal(rr.data.delivery, 'backend') // 覆盖生效
  assert.equal(rr.data.complexity, 'complex')
})

test('ctx.fs 不可用 → write-failed 归因（写接口用写侧码，不借读侧码）', async () => {
  const r = await writeConfig({}, '/p', fullConfig)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'write-failed')
  assert.match(r.message, /ctx\.fs 不可用/)
})
