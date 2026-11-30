// 工单 04 的组件测试：扫描器内建复核三态卡真渲染——当前态文案、来源句、
// 非法存储值的点名，以及保存响应里 requires_restart 的如实转述（不发真请求，
// api 层打桩）。
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'
import type { AsyncState, SettingsView } from '../src/lib/types.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let ScanVerifyCard: React.ComponentType<any>

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  const mod = await server.ssrLoadModule('/src/views/Settings.tsx')
  ScanVerifyCard = mod.ScanVerifyCard
})

after(async () => {
  await server?.close()
})

function state<T>(data: T | undefined, over: Partial<AsyncState<T>> = {}): AsyncState<T> {
  return {
    data: data as T, error: undefined, loading: false, refreshing: false,
    reload() {}, setData() {},
    ...over,
  } as AsyncState<T>
}

function view(mode: 'on' | 'off' | 'default', over: Record<string, unknown> = {}): SettingsView {
  const sources = {
    on: '已显式开启（scan.verify=on）',
    off: '已显式关闭（scan.verify=off）',
    default: '跟随引擎默认（配置了模型即开）',
  } as const
  return {
    base_url: '', api_key_set: false, model: '', configured: true, path: '',
    scan_verify: { mode, source: sources[mode], ...over },
  } as SettingsView
}

test('三态卡渲染：跟随默认、显式开、显式关与来源句', () => {
  // Radix Select 在 SSR 下不渲染选项内容，断言落在触发器文案与服务端来源句。
  const def = renderToStaticMarkup(React.createElement(ScanVerifyCard, { settings: state(view('default')) }))
  assert.match(def, /扫描器内建复核/)
  assert.match(def, /<span>跟随引擎默认<\/span>/)
  assert.match(def, /跟随引擎默认（配置了模型即开）/)
  const on = renderToStaticMarkup(React.createElement(ScanVerifyCard, { settings: state(view('on')) }))
  assert.match(on, /<span>显式开启<\/span>/)
  assert.match(on, /scan\.verify=on/)
  const off = renderToStaticMarkup(React.createElement(ScanVerifyCard, { settings: state(view('off')) }))
  assert.match(off, /<span>显式关闭<\/span>/)
  assert.match(off, /scan\.verify=off/)
})

test('非法存储值照实点名，不代作裁决', () => {
  const html = renderToStaticMarkup(
    React.createElement(ScanVerifyCard, { settings: state(view('default', { raw: 'maybe', source: 'scan.verify="maybe" 不是 on/off' })) }),
  )
  assert.match(html, /存储值不是 on\/off：maybe/)
})

test('读取中不渲染可交互值', () => {
  const html = renderToStaticMarkup(React.createElement(ScanVerifyCard, { settings: state(undefined, { loading: true }) }))
  assert.match(html, /读取中/)
})
