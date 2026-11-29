// The run detail's background-session panel: the operator's answer to "what is
// still running on the target after the turn ended". The mapping helpers are
// the contract — an unknown registry state is info, never a verdict — and the
// panel shell renders without a node dial (SSR fires no effects, matching the
// load-on-demand behaviour of the native session reads beside it).
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'
import { backgroundExitText, backgroundStatusKind, backgroundUnresolvedText } from '../src/lib/run-background.ts'
import type { RunBackgroundSession } from '../src/lib/types.ts'

function session(overrides: Partial<RunBackgroundSession>): RunBackgroundSession {
  return { id: 'abcd1234', ...overrides }
}

test('registry states map to status kinds; unknown states stay info', () => {
  assert.equal(backgroundStatusKind(session({ state: 'running' })), 'running')
  assert.equal(backgroundStatusKind(session({ state: 'exited', kill_cause: 'completed' })), 'success')
  assert.equal(backgroundStatusKind(session({ state: 'killed', kill_cause: 'operator' })), 'error')
  assert.equal(backgroundStatusKind(session({ state: '' })), 'info')
  assert.equal(backgroundStatusKind(session({ state: 'weird-new-engine-state' })), 'info')
})

test('exit text carries code and cause; a running session has none', () => {
  assert.equal(backgroundExitText(session({ state: 'running' })), '')
  assert.equal(backgroundExitText(session({ state: 'exited', exit_code: 1, kill_cause: 'completed' })), '退出码 1 · completed')
  assert.equal(backgroundExitText(session({ state: 'exited', kill_cause: 'killed by operator' })), 'killed by operator')
})

test('the unresolved line names the dropped sessions, not just a count', () => {
  assert.equal(backgroundUnresolvedText([]), '')
  assert.equal(
    backgroundUnresolvedText([{ id: 'eeee2222' }, { id: 'ffff3333', name: 'curl' }]),
    '另有 2 个已登记的后台会话不在节点注册表里（已退场被清走，或宿主重启过）：eeee2222、curl (ffff3333)。',
  )
})

let server: Awaited<ReturnType<typeof createTestServer>>
let RunBackgroundPanel: React.ComponentType<{ runID: string }>
let ConfirmProvider: React.ComponentType

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  const module = await server.ssrLoadModule('/src/components/RunBackground.tsx')
  RunBackgroundPanel = module.RunBackgroundPanel
  const ui = await server.ssrLoadModule('/packages/ui/src/confirm-dialog.tsx')
  ConfirmProvider = ui.ConfirmProvider
})

after(async () => {
  await server?.close()
})

test('the panel shell renders its contract without dialing the node', () => {
  // SSR runs no effects, so no fetch: the panel shows what it is and what
  // would appear here, exactly as the closed collapsible does in the view.
  // useConfirm needs the app's provider, exactly as the shell mounts it.
  const html = renderToStaticMarkup(
    React.createElement(ConfirmProvider, null, React.createElement(RunBackgroundPanel, { runID: 'r_1' })),
  )
  assert.match(html, /后台会话/)
  assert.match(html, /宿主退出即清场/)
  assert.match(html, /读取/)
})
