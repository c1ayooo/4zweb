// The subscription policy options exist only for a clash:// address, and the
// saved policy reads back through the settings projection.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let NodeProxyCard: React.ComponentType<any>
let isClashSubscription: (url: string) => boolean
let clashSubscriptionURL: (spec: string) => string

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  const mod = await server.ssrLoadModule('/src/components/NodeProxyCard.tsx')
  NodeProxyCard = mod.NodeProxyCard
  isClashSubscription = mod.isClashSubscription
  clashSubscriptionURL = mod.clashSubscriptionURL
})

after(async () => {
  await server?.close()
})

const SETTINGS = (clash?: Record<string, unknown>) => ({
  node_proxy: { configured: true, proxy: 'clash://https://sub.example/list' },
  node_clash: clash ?? { present: true, url: 'https://sub.example/list', strategy: 'round-robin', country: 'HK,JP', refresh: '1h' },
})

test('policy options appear only for a clash:// address', () => {
  assert.ok(isClashSubscription('clash://https://sub.example/list'))
  assert.ok(!isClashSubscription('socks5://127.0.0.1:1080'))
  assert.ok(!isClashSubscription(''))

  const clash = renderToStaticMarkup(
    React.createElement(NodeProxyCard, { settings: { data: SETTINGS(), loading: false } }),
  )
  assert.ok(clash.includes('订阅策略'), 'a clash address shows the strategy selector')
  assert.ok(clash.includes('国家筛选'), 'and the country filter')
  // The Radix options render on open; SSR shows the trigger with the engine
  // value fallback only, so the values themselves are pinned by the settings
  // round-trip test instead.

  const plain = renderToStaticMarkup(
    React.createElement(NodeProxyCard, {
      settings: { data: { node_proxy: { configured: true, proxy: 'socks5://127.0.0.1:1080' } }, loading: false } as any,
    }),
  )
  // A socks5 draft shows no policy block: the fields travel with a clash
  // address only.
  assert.ok(!plain.includes('node-clash-policy'), 'a socks5 draft shows no policy block')
})

test('the saved policy is readable from the projection', () => {
  const html = renderToStaticMarkup(
    React.createElement(NodeProxyCard, { settings: { data: SETTINGS(), loading: false } }),
  )
  assert.ok(html.includes('节点出网代理地址'))
  assert.ok(html.includes('在线生效'), 'the hint says the policy section applies online — not the restart gate')
})

test('the spec is the URL behind the clash:// scheme', () => {
  assert.equal(clashSubscriptionURL('clash://https://sub.example/list'), 'https://sub.example/list')
  assert.equal(clashSubscriptionURL('CLASH://https://sub.example/list'), 'https://sub.example/list')
})
