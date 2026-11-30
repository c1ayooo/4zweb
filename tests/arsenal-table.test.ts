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

const FIXTURE = `#  v16.0.0   rg                 [chainreactors      ] ripgrep, fast search
*  v2.15.0   gogo               [chainreactors      ] host discovery
            nuclei              [projectdiscovery   ] template-based scanner
??? drifted ???
2/3 installed`

test('the catalogue table shows install state, version and the drifted line', () => {
  const html = renderToStaticMarkup(
    React.createElement(ArsenalTable, {
      view: { kind: 'live', catalog: parseArsenalList(FIXTURE) },
      refreshing: false,
      onRefresh: () => {},
    }),
  )
  for (const text of ['工具包目录', 'rg', '16.0.0', 'gogo', 'nuclei', '已装', '未装', '1 行没有按已知格式解析', '??? drifted ???']) {
    assert.ok(html.includes(text), `missing ${text}`)
  }
})

// The 来源 column says where an installed binary came from. An uninstalled
// row has no current binary, so it shows a dash instead of guessing.
test('the source column names embedded and runtime installs', () => {
  const html = renderToStaticMarkup(
    React.createElement(ArsenalTable, {
      view: { kind: 'live', catalog: parseArsenalList(FIXTURE) },
      refreshing: false,
      onRefresh: () => {},
    }),
  )
  assert.ok(html.includes('内嵌'), 'the bundle-restored row is marked embedded')
  assert.ok(html.includes('现装'), 'the runtime-installed row is marked installed')
})

test('an unavailable read shows its reason', () => {
  const html = renderToStaticMarkup(
    React.createElement(ArsenalTable, { view: { kind: 'unavailable', reason: '本机宿主未配置' }, refreshing: false, onRefresh: () => {} }),
  )
  assert.ok(html.includes('读不到工具包目录'))
  assert.ok(html.includes('本机宿主未配置'))
  assert.ok(!html.includes('nuclei'))
})

// Install/update are the operator's explicit actions on the table: uninstalled
// rows offer 安装, installed rows offer 更新, and the panel says the download
// leaves through the public network.
test('rows offer install and update actions with the network hint', () => {
  const html = renderToStaticMarkup(
    React.createElement(ArsenalTable, {
      view: { kind: 'live', catalog: parseArsenalList(FIXTURE) },
      refreshing: false,
      onRefresh: () => {},
    }),
  )
  assert.ok(html.includes('安装'), 'an uninstalled row offers install')
  assert.ok(html.includes('更新'), 'an installed row offers update')
  assert.ok(html.includes('公网'), 'the panel says the download leaves through the network')
})

// While one action runs, every action button is disabled — no second download
// racing the first on the node.
test('a running action disables the row actions', () => {
  const html = renderToStaticMarkup(
    React.createElement(ArsenalTable, {
      view: { kind: 'live', catalog: parseArsenalList(FIXTURE) },
      refreshing: false,
      onRefresh: () => {},
      action: { busy: 'nuclei', result: null },
    }),
  )
  assert.ok(html.includes('disabled'), 'buttons are disabled while an action runs')
  assert.ok(html.includes('nuclei'), 'the busy row is named')
})

// The finished action speaks in the engine's words: connected shows its output
// with a neutral headline (the shell cannot tell an engine-reported failure
// from a success — the verbatim answer is the judgment), unavailable shows the
// reason — both verbatim, no summary.
test('the finished action shows the engine output verbatim', () => {
  const html = renderToStaticMarkup(
    React.createElement(ArsenalTable, {
      view: { kind: 'live', catalog: parseArsenalList(FIXTURE) },
      refreshing: false,
      onRefresh: () => {},
      action: { busy: null, result: { verb: 'install', tool: 'rg', state: 'connected', output: 'Installed rg (v16.0.0). Available via bash.' } },
    }),
  )
  assert.ok(html.includes('Installed rg (v16.0.0). Available via bash.'))
  assert.ok(html.includes('成败以引擎回答为准'), 'the headline stays neutral — the engine words carry success or failure')
  assert.ok(!html.includes('已执行，更新后刷新目录看新版本'), 'a connected answer must not be dressed as a success')

  const failed = renderToStaticMarkup(
    React.createElement(ArsenalTable, {
      view: { kind: 'live', catalog: parseArsenalList(FIXTURE) },
      refreshing: false,
      onRefresh: () => {},
      action: { busy: null, result: { verb: 'update', tool: 'rg', state: 'unavailable', error: '命令失败：update rg: connection refused' } },
    }),
  )
  assert.ok(failed.includes('命令失败：update rg: connection refused'), 'the engine failure words pass through')
})
