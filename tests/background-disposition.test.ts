// The pause-disposition panel: after a pause the operator must explicitly
// terminate or keep every background session the nodes still hold. Radix
// Dialog content does not render server-side, so the smoke test pins the
// extracted rows block — both dispositions per row, the honest bulk-keep
// escape, and failed nodes named rather than hidden.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'
import type { ProjectBackgroundsResponse } from '../src/lib/types.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let BackgroundRows: React.ComponentType<{
  rows: ProjectBackgroundsResponse['sessions']
  failures: ProjectBackgroundsResponse['nodes_failed']
  busy: string
  onDispose: (row: ProjectBackgroundsResponse['sessions'][number], action: 'kill' | 'keep') => void
}>

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  const module = await server.ssrLoadModule('/src/components/BackgroundDispositionDialog.tsx')
  BackgroundRows = module.BackgroundRows
})

after(async () => {
  await server?.close()
})

function fixture(): ProjectBackgroundsResponse {
  return {
    sessions: [
      { run_id: 'r_1', session: { id: 'abcd1234', name: 'nmap', command: 'nmap -i 10.0.0.5', state: 'running' } },
      { run_id: 'r_2', session: { id: 'eeee2222', name: 'curl', state: 'running' } },
    ],
    nodes_failed: [{ node: 'node-9', reason: '没有可拨号的 AOP 宿主' }],
  }
}

test('the rows name every session, both dispositions and the failed node', () => {
  const html = renderToStaticMarkup(
    React.createElement(BackgroundRows, {
      rows: fixture().sessions,
      failures: fixture().nodes_failed,
      busy: '',
      onDispose: () => {},
    }),
  )
  assert.match(html, /nmap/)
  assert.match(html, /curl/)
  assert.match(html, /终止/)
  assert.match(html, /保留/)
  assert.match(html, /run r_1/)
  // A node that could not answer is a warning, never an implicit clean bill.
  assert.match(html, /node-9/)
  assert.match(html, /无法盘点/)
})

test('an empty list says so instead of claiming a clean bill', () => {
  const html = renderToStaticMarkup(
    React.createElement(BackgroundRows, {
      rows: [],
      failures: [{ node: 'node-9', reason: '没有可拨号的 AOP 宿主' }],
      busy: '',
      onDispose: () => {},
    }),
  )
  assert.match(html, /没有仍在跑的后台会话/)
  assert.match(html, /以能盘点的节点为准/)
})
