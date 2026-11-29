// The egress-default card tells the truth about delivery (docs/nodes.md
// §7.6): no restart promise, no env-override badge, and a delivery summary
// that names the nodes that need attention.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'
import type { AsyncState } from '../src/lib/hooks.ts'
import type { SettingsView } from '../src/lib/types.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let NodeProxyCard: React.ComponentType<any>

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  NodeProxyCard = (await server.ssrLoadModule('/src/components/NodeProxyCard.tsx')).NodeProxyCard
})

after(async () => {
  await server?.close()
})

function settingsState(nodeProxy: SettingsView['node_proxy']): AsyncState<SettingsView> {
  return { data: { node_proxy: nodeProxy } as SettingsView, loading: false, error: '' }
}

test('the card promises an online delivery instead of a restart', () => {
  const html = renderToStaticMarkup(React.createElement(NodeProxyCard, {
    settings: settingsState({ configured: true, proxy: 'socks5://127.0.0.1:1080' }),
  }))
  assert.ok(html.includes('保存即在线下发'), 'the badge must say the value delivers online')
  assert.ok(html.includes('立即下发到在线节点'), 'the footer must describe the online push')
  for (const gone of ['需重启本机宿主后生效', 'scan 启动时读取', '环境变量覆盖中', '生效来源']) {
    assert.ok(!html.includes(gone), `the card still says ${gone}`)
  }
})

test('the delivery summary counts delivered nodes and names the exceptions', () => {
  const html = renderToStaticMarkup(React.createElement(NodeProxyCard, {
    settings: settingsState({
      configured: true,
      proxy: 'socks5://127.0.0.1:1080',
      delivery: {
        delivered: [{ node: 'local' }, { node: 'scan_edge' }],
        inherited: [{ node: 'scan_own', egress: 'http://10.0.0.9:8080' }],
        failed: [{ node: 'scan_bad', reason: 'subscription unreachable' }],
      },
    }),
  }))
  assert.ok(html.includes('已送达 2 个节点'), 'the summary must count the delivered nodes')
  assert.ok(html.includes('scan_own'), 'the inherited node must be named')
  assert.ok(html.includes('节点自带出口') && html.includes('http://10.0.0.9:8080'), 'the inherited exit must show')
  assert.ok(html.includes('scan_bad') && html.includes('subscription unreachable'), 'the failure must carry its reason')
  assert.ok(html.includes('再次保存即重试'), 'the retry path must be named')
})

test('a summary with nothing to say renders no rows', () => {
  const html = renderToStaticMarkup(React.createElement(NodeProxyCard, {
    settings: settingsState({
      configured: true,
      proxy: 'socks5://127.0.0.1:1080',
      delivery: { delivered: [], inherited: [], failed: [] },
    }),
  }))
  assert.ok(!html.includes('已送达 0'), 'an empty summary must not render a zero count')
  assert.ok(!html.includes('下发失败'), 'an empty summary must not render failure rows')
})
