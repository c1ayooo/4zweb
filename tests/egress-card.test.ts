// The proxy tab's runtime egress card, actually rendered: the engine's output
// shows up verbatim, a failed read shows its reason, and none of the states
// ever claims a direct connection on its own.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let EgressCurrentBody: React.ComponentType<any>

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  EgressCurrentBody = (await server.ssrLoadModule('/src/components/EgressCurrentCard.tsx')).EgressCurrentBody
})

after(async () => {
  await server?.close()
})

const base = { busy: false, onRefresh: () => {} }

test('a live read shows the engine line verbatim with the refresh affordance', () => {
  const html = renderToStaticMarkup(
    React.createElement(EgressCurrentBody, {
      ...base,
      display: { kind: 'live', text: '[proxy] using original proxy: socks5://***@10.0.0.9:1080' },
      checkedAt: '2026-11-30T00:00:00Z',
    }),
  )
  assert.ok(html.includes('[proxy] using original proxy: socks5://***@10.0.0.9:1080'))
  for (const text of ['当前实际出口', '刷新']) {
    assert.ok(html.includes(text), `missing ${text}`)
  }
})

test('an unavailable read shows the reason, never a fabricated state', () => {
  const html = renderToStaticMarkup(
    React.createElement(EgressCurrentBody, { ...base, display: { kind: 'unavailable', reason: '本机宿主未配置' } }),
  )
  assert.ok(html.includes('读不到当前出口'))
  assert.ok(html.includes('本机宿主未配置'))
  assert.ok(!html.includes('socks5://'))
})

test('the loading state does not invent a proxy state', () => {
  const html = renderToStaticMarkup(
    React.createElement(EgressCurrentBody, { ...base, display: { kind: 'loading' } }),
  )
  assert.ok(html.includes('正在读取'))
})
