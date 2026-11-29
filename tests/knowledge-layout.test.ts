// 复现：世界知识页的两栏在宽屏（@3xl 起，flex-row）下被 flex 默认的
// align-items: stretch 拉满视口剩余高度——条目少的时候，左侧列表容器与右侧
// 内容区下方各留一大片空白容器（截图里列表只有 3 项，空白约占半屏）。
// 修复后两栏 self-start：高度各自自适应内容、顶部对齐；max-h-full 限定条目
// 很多时不超出视口，超出部分走各自原有的内部滚动。
// 边界：小屏（<@3xl）仍是上下排列 + 整页滚动，左列表的固定高度不变。
import { after, afterEach, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let Knowledge: React.ComponentType
let ConfirmProvider: React.ComponentType
const storage = new Map<string, string>()
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  Knowledge = (await server.ssrLoadModule('/src/views/Knowledge.tsx')).Knowledge
  ConfirmProvider = (await server.ssrLoadModule('@cyber/ui')).ConfirmProvider
  const api = (await server.ssrLoadModule('/src/lib/api.ts')).api
  // SSR 不跑 effect，这两个 stub 只兜底防止意外的真实请求。
  api.kb = async () => ({ dir: '', entries: [], revisions: {}, deleted_revisions: {} })
  api.kbCandidates = async () => []
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      location: { pathname: '/g/', search: '', hash: '' },
      sessionStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) },
      addEventListener() {},
      removeEventListener() {},
    },
  })
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} } })
})

afterEach(() => storage.clear())

after(async () => {
  if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
  else Reflect.deleteProperty(globalThis, 'window')
  if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument)
  else Reflect.deleteProperty(globalThis, 'document')
  await server?.close()
})

test('knowledge panes size to their content and keep their tops aligned on wide screens', () => {
  const html = renderToStaticMarkup(React.createElement(ConfirmProvider, null, React.createElement(Knowledge)))
  const aside = /<aside[^>]*class="([^"]*)"/.exec(html)?.[1] ?? ''
  const section = /<section[^>]*class="([^"]*)"/.exec(html)?.[1] ?? ''
  assert.match(aside, /@3xl:self-start/, 'the list pane must stop stretching to the viewport height')
  assert.match(aside, /@3xl:max-h-full/, 'a long list must stay inside the viewport and scroll internally')
  assert.match(section, /@3xl:self-start/, 'the content pane must size to its content, leaving no blank pane below')
  assert.match(section, /@3xl:max-h-full/, 'long content must stay inside the viewport and scroll internally')
  // 顶部对齐的另一半：两栏仍是同一 flex 行的直接子元素（小屏才改回上下排列）。
  assert.match(html, /@3xl:flex-row/)
})
