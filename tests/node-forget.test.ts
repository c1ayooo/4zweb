// The nodes page's removal entry (docs/14 §2): only a discovered scan whose
// process is gone and that no project binding needs may be forgotten — a
// configured node is removed in its declaration, a tunnel node through
// destroy — and the client call rides DELETE on the node's project path.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forgettable } from '../src/lib/nodes.ts'
import { api } from '../src/lib/api.ts'
import type { NodeInfo, RemoteNodeInfo } from '../src/lib/types.ts'

const node = (over: Partial<NodeInfo> = {}): NodeInfo => ({
  id: 'scan_worker',
  name: 'worker',
  discovered: true,
  online: false,
  endpoint: 'http://127.0.0.1:18766',
  ...over,
})

const tunnel = {
  deploy: 'command',
  recipe: 'full',
  state: 'online',
  tunnel_up: true,
  dispatch_ready: false,
} as RemoteNodeInfo

test('only an offline, unbound, discovered, non-tunnel node offers removal', () => {
  assert.equal(forgettable(node()), true)
  assert.equal(forgettable(node({ online: true })), false, 'an online node is load-bearing')
  assert.equal(forgettable(node({ online: undefined })), false, 'unknown is not proof the process is gone')
  assert.equal(forgettable(node({ bound: true })), false, 'unbind first')
  assert.equal(forgettable(node({ discovered: undefined })), false, 'a configured node is removed in its declaration')
  assert.equal(forgettable(node({ remote: tunnel })), false, 'a tunnel node goes through destroy')
})

test('forgetNode sends DELETE to the encoded node path on the project surface', async () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const originalFetch = globalThis.fetch
  const call = { url: '', method: '' }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { pathname: '/p/fixture/' } } })
  globalThis.fetch = async (url, init) => {
    call.url = String(url)
    call.method = init?.method ?? 'GET'
    return new Response('{"nodes":[],"default":"local","project_default":"local","discovery_error":""}')
  }
  try {
    await api.forgetNode('scan_worker/1')
    assert.deepEqual(call, { url: '/p/fixture/api/nodes/scan_worker%2F1', method: 'DELETE' })
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})
