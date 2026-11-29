// The package manager's catalogue table, actually rendered: installed rows
// carry their version, uninstalled rows say so, and a drifted line is shown
// instead of dropped.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'
import { parseArsenalList } from '../src/lib/arsenal.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let ArsenalTable: React.ComponentType<any>

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  ArsenalTable = (await server.ssrLoadModule('/src/components/ArsenalTable.tsx')).ArsenalTable
})

after(async () => {
  await server?.close()
})

const FIXTURE = `*  v16.0.0   rg                 [chainreactors      ] ripgrep, fast search
            nuclei              [projectdiscovery   ] template-based scanner
??? drifted ???
1/2 installed`

test('the catalogue table shows install state, version and the drifted line', () => {
  const html = renderToStaticMarkup(
    React.createElement(ArsenalTable, {
      view: { kind: 'live', catalog: parseArsenalList(FIXTURE) },
      refreshing: false,
      onRefresh: () => {},
    }),
  )
  for (const text of ['工具包目录', 'rg', '16.0.0', 'nuclei', '已装', '未装', '1 行没有按已知格式解析', '??? drifted ???']) {
    assert.ok(html.includes(text), `missing ${text}`)
  }
})

test('an unavailable read shows its reason', () => {
  const html = renderToStaticMarkup(
    React.createElement(ArsenalTable, { view: { kind: 'unavailable', reason: '本机宿主未配置' }, refreshing: false, onRefresh: () => {} }),
  )
  assert.ok(html.includes('读不到工具包目录'))
  assert.ok(html.includes('本机宿主未配置'))
  assert.ok(!html.includes('nuclei'))
})
