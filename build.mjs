#!/usr/bin/env node
/**
 * build.mjs — 构建 dsh-meta-agent-min。
 *
 * 1. host 半边：tsc 编译 src/index.ts → lib/index.js（ESM，Cordis loader 直载）
 * 2. client 半边：tsc 编译 src/client → CJS，再合并成
 *    window.__ModuleLoader__.load({ id, factory(require){...} }) 包装
 *    （DSH client loader 只认工厂注册格式：dsh-client-modules system.ts:382-404）
 *
 * 合并规则：本地相对 require('./x') 重写为 __local('client/x.js')，
 * 非本地 require('react') 保持原样，交给工厂传入的模块表 require。
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { dirname, join, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const tsc = join(root, 'node_modules', '.bin', 'tsc')
const tmp = join(root, 'lib', '.tmp')

function runTsc(opts, outDir) {
  execFileSync(tsc, [...opts, '--outDir', outDir], { stdio: 'inherit' })
}

// ---- 1. host 半边（ESM） ----
rmSync(join(root, 'lib'), { recursive: true, force: true })
mkdirSync(join(root, 'lib'), { recursive: true })
runTsc(['--project', 'tsconfig.json'], join(root, 'lib'))

// ---- 2. client 半边（CJS → 合并） ----
mkdirSync(tmp, { recursive: true })
runTsc(
  [
    '--project', 'tsconfig.client.json',
    '--module', 'commonjs',
    '--moduleResolution', 'node',
    '--jsx', 'react-jsx',
    '--sourceMap', 'false',
  ],
  tmp,
)

const entry = join(tmp, 'client', 'index.js')
if (!statSync(entry).isFile()) {
  console.error('client entry missing:', entry)
  process.exit(1)
}

// 收集本地 require 图
const seen = new Set()
const queue = [entry]
const files = []
while (queue.length) {
  const file = queue.shift()
  if (seen.has(file)) continue
  seen.add(file)
  files.push(file)
  const code = readFileSync(file, 'utf8')
  const re = /require\((['"])(\.\.?\/[^'"]*)\1\)/g
  let m
  while ((m = re.exec(code))) {
    const base = resolve(dirname(file), m[2])
    for (const c of [base + '.js', join(base, 'index.js')]) {
      if (statSync(c).isFile()) {
        queue.push(c)
        break
      }
    }
  }
}

const modules = files.map((file) => {
  const rel = relative(tmp, file).replace(/\\/g, '/')
  let code = readFileSync(file, 'utf8')
  code = code.replace(/require\((['"])(\.\.?\/[^'"]*)\1\)/g, (full, _q, p) => {
    const base = resolve(dirname(file), p)
    for (const c of [base + '.js', join(base, 'index.js')]) {
      if (statSync(c).isFile()) {
        return `__local(${JSON.stringify(relative(tmp, c).replace(/\\/g, '/'))})`
      }
    }
    return full
  })
  return { rel, code }
})

const moduleTable = modules
  .map((m) => `      ${JSON.stringify(m.rel)}: ${JSON.stringify(m.code)}`)
  .join(',\n')

const wrapper = `window.__ModuleLoader__.load({
  id: 'dsh-meta-agent-min',
  factory(require) {
    const __modules = {
${moduleTable}
    }
    const __cache = new Map()
    function __local(path) {
      if (__cache.has(path)) return __cache.get(path)
      const fn = new Function('require', '__local', 'exports', 'module', __modules[path])
      const module = { exports: {} }
      fn(require, __local, module.exports, module)
      __cache.set(path, module.exports)
      return module.exports
    }
    return __local(${JSON.stringify(files[0] === entry ? 'client/index.js' : relative(tmp, entry).replace(/\\/g, '/'))})
  },
})
`
writeFileSync(join(root, 'lib', 'client.js'), wrapper)
rmSync(tmp, { recursive: true, force: true })
console.log('build done: lib/index.js, lib/client.js')
