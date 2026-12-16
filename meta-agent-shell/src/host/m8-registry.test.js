/**
 * M8 注册表单测（T2.1 验收）。
 * 运行：node --test src/host/m8-registry.test.js
 *
 * 句柄注入：appendRegistry/readRegistry 的 handleOverride 参数（生产走
 * getDomainHandle，测试用假句柄——真实 domain 的 open/close 语义由 S2 spike 验证）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appendRegistry, readRegistry } from './m8-registry.js'
import { registryRecordSchema } from '../shared/registry-schema.js'

/** 假 domain 句柄（内存 records Map）。 */
function fakeHandle(records = new Map(), putThrow = false) {
  return {
    table: (name) => ({
      get: (key) => (putThrow ? undefined : records.get(key)),
      put: async (key, value) => {
        if (putThrow) throw new Error('backend durability 拒绝')
        records.set(key, value)
      },
      keys: () => records.keys(),
    }),
    close: async () => {},
  }
}

const goodRecord = {
  id: 'meter-app', ts: '2026-12-01T00:00:00Z',
  path: '/w/meter-app', name: 'meter-app', state_ref: 'docs/state.md',
}

test('appendRegistry → put → readRegistry roundtrip', async () => {
  const records = new Map()
  const r = await appendRegistry(goodRecord, fakeHandle(records))
  assert.equal(r.ok, true)
  assert.equal(r.data.key, 'meter-app')
  const rr = await readRegistry(fakeHandle(records))
  assert.equal(rr.ok, true)
  assert.equal(rr.data.length, 1)
  assert.equal(rr.data[0].id, 'meter-app')
  assert.equal(rr.data[0].name, 'meter-app')
})

test('appendRegistry：坏记录 → schema-rejected（不落盘）', async () => {
  const records = new Map()
  const bad = { ...goodRecord, id: 123 } // id 非 string
  const r = await appendRegistry(bad, fakeHandle(records))
  assert.equal(r.ok, false)
  assert.equal(r.code, 'schema-rejected')
  assert.match(r.message, /登记被拒/)
  assert.equal(records.size, 0) // 没落盘
  // 完全缺失字段
  const empty = await appendRegistry({}, fakeHandle(records))
  assert.equal(empty.code, 'schema-rejected')
})

test('appendRegistry：重复 key → duplicate-key', async () => {
  const records = new Map([[goodRecord.id, goodRecord]])
  const r = await appendRegistry(goodRecord, fakeHandle(records))
  assert.equal(r.ok, false)
  assert.equal(r.code, 'duplicate-key')
  assert.match(r.message, /项目已登记/)
})

test('appendRegistry：put 失败 → write-failed（不抛）', async () => {
  const r = await appendRegistry(goodRecord, fakeHandle(new Map(), true))
  assert.equal(r.ok, false)
  assert.equal(r.code, 'write-failed')
  assert.match(r.message, /写入失败/)
})

test('appendRegistry：句柄抛错 → domain-closed（不抛裸错）', async () => {
  const throwing = {
    table: () => { throw new Error('DomainError: closed') },
  }
  const r = await appendRegistry(goodRecord, throwing)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'domain-closed')
})

test('appendRegistry：句柄不可用（getDomainHandle 抛）→ domain-closed', async () => {
  // 不传 handleOverride 且模块未 open——这里用抛错的假场景模拟：
  // 直接调用（无 override）会走 getDomainHandle（未运行 → 抛错）
  const r = await appendRegistry(goodRecord)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'domain-closed')
})

test('readRegistry：句柄不可用（getDomainHandle 抛，无 override）→ registry-unavailable 读侧码', async () => {
  // 不传 override 且模块未 open——getDomainHandle 同步抛错 → registry-unavailable
  // （依赖 index.js import 副作用：未 open 时 getDomainHandle 抛——行为由 M1 生命周期保证）
  const r = await readRegistry()
  assert.equal(r.ok, false)
  assert.equal(r.code, 'registry-unavailable')
})

test('readRegistry：表读取失败 → read-failed 读侧码', async () => {
  // keys() 存在后 readback 失败场景（如句柄半关闭）→ read-failed
  const halfBroken = {
    table: () => ({
      keys: () => { throw new Error('table closed mid-read') },
      get: () => undefined,
    }),
  }
  const r = await readRegistry(halfBroken)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'read-failed')
})

test('readRegistry：空表 → 空列表（未初始化 ≠ 错误）', async () => {
  const r = await readRegistry(fakeHandle(new Map()))
  assert.equal(r.ok, true)
  assert.deepEqual(r.data, [])
})

test('registryRecordSchema：zod 提取（T2.1 换 zod，roundtrip 保留）', () => {
  const parsed = registryRecordSchema.parse(goodRecord)
  assert.equal(parsed.id, 'meter-app')
  assert.throws(() => registryRecordSchema.parse({ id: 1 }))
})
