// The manual single-row asset entry: the wire the add form rides. The URL is
// project-scoped (the row belongs to one engagement), the body carries the
// declared shape plus ports only when the operator filled any, and a 409
// (identity already exists) surfaces as the error the form shows instead of
// being retried or swallowed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { api } from '../src/lib/api.ts'

test('adding an asset by hand posts the declared shape to the project endpoint', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { pathname: '/p/p_example/', search: '', hash: '' } },
  })
  let sent: { url?: string; method?: string; body?: unknown } = {}
  globalThis.fetch = async (url, init) => {
    sent = { url: String(url), method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined }
    return new Response(JSON.stringify({ asset: { id: 'as_1', kind: 'domain', key: 'corp.example' } }), { status: 201 })
  }
  try {
    await api.addAsset({ kind: 'domain', value: 'Corp.Example', ports: ['80', '443'] })
    assert.equal(sent.url, '/p/p_example/api/assets')
    assert.equal(sent.method, 'POST')
    assert.deepEqual(sent.body, { kind: 'domain', value: 'Corp.Example', ports: ['80', '443'] })

    // An empty port list stays off the wire: an absent key and an empty list
    // must not be distinguishable server-side shapes.
    await api.addAsset({ kind: 'cidr', value: '10.0.0.0/8' })
    assert.deepEqual(sent.body, { kind: 'cidr', value: '10.0.0.0/8' })
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('a 409 for an existing identity surfaces as an error, never a retry', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { pathname: '/p/p_example/', search: '', hash: '' } },
  })
  let calls = 0
  globalThis.fetch = async () => {
    calls++
    return new Response(JSON.stringify({ error: '资产已存在：corp.example' }), { status: 409 })
  }
  try {
    await assert.rejects(
      () => api.addAsset({ kind: 'domain', value: 'corp.example' }),
      /资产已存在/,
    )
    assert.equal(calls, 1, 'the form shows the conflict; it must not retry the write')
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})
