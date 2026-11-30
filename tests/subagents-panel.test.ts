// The run page's live subagent rows (29 号 10): the smoke test pins what an
// operator needs on each row — the instance name, its type, the start time and
// the terminate action — plus the two honest states: an empty registry reads
// as an empty answer, and the panel never renders rows without the kill.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'
import type { RunSubagentInstance } from '../src/lib/types.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let SubagentRows: React.ComponentType<{
  rows: RunSubagentInstance[]
  busy: string
  onKill: (instance: RunSubagentInstance) => void
}>
let subagentTypeText: (instance: RunSubagentInstance) => string

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  const module = await server.ssrLoadModule('/src/components/RunSubagents.tsx')
  SubagentRows = module.SubagentRows
  subagentTypeText = module.subagentTypeText
})

after(async () => {
  await server?.close()
})

function fixture(): RunSubagentInstance[] {
  return [
    { session_id: 'child-1', label: 'worker', type: 'verify', mode: 'async', started_at: '2026-11-30T03:00:00Z', status: 'running' },
    { session_id: 'child-2', label: 'anonymous', status: 'running' },
  ]
}

test('a row names the instance, its type, start time and the terminate action', () => {
  const html = renderToStaticMarkup(React.createElement(SubagentRows, { rows: fixture(), busy: '', onKill: () => {} }))
  assert.match(html, /worker/)
  assert.match(html, /verify/)
  assert.match(html, /2026-11-30 03:00:00/)
  assert.match(html, /终止/)
  assert.match(html, /async/)
})

test('an anonymous instance reads as 匿名 instead of an empty badge', () => {
  const rows = fixture()
  assert.equal(subagentTypeText(rows[0]), 'verify')
  assert.equal(subagentTypeText(rows[1]), '匿名')
  const html = renderToStaticMarkup(React.createElement(SubagentRows, { rows, busy: '', onKill: () => {} }))
  assert.match(html, /匿名/)
  assert.match(html, /child-2/)
})

test('an empty registry is an empty answer, not an error', () => {
  const html = renderToStaticMarkup(React.createElement(SubagentRows, { rows: [], busy: '', onKill: () => {} }))
  assert.match(html, /没有活着的子代理/)
  assert.doesNotMatch(html, /读取失败/)
})
