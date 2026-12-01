// 工单 11 的终端接缝：08 的 WebSocket URL、首次信任/指纹变化的判定，以及
// 信任面板与操作入口的真实渲染。

import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'
import {
  opsFingerprintFromMessage,
  opsTerminalURL,
  opsTrustFromReceipt,
  opsTrustInput,
  opsTrustIssue,
  type OpsTrustPrompt,
} from '../src/lib/ops-terminal.ts'
import type { OpsConnectionView, OpsReceipt } from '../src/lib/types.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let TrustPromptBody: React.ComponentType<{ prompt: OpsTrustPrompt }>
let TerminalFilesActions: React.ComponentType<{ row: OpsConnectionView }>
let ConfirmProvider: React.ComponentType<any>

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  TrustPromptBody = (await server.ssrLoadModule('/src/components/TerminalFilesTrustDialog.tsx')).TrustPromptBody
  TerminalFilesActions = (await server.ssrLoadModule('/src/components/TerminalFilesActions.tsx')).TerminalFilesActions
  ConfirmProvider = (await server.ssrLoadModule('@cyber/ui')).ConfirmProvider
})

after(async () => {
  await server?.close()
})

function withProjectWindow<T>(fn: () => T, pathname = '/p/fixture/'): T {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { pathname, protocol: 'https:', host: 'console.example.test' } },
  })
  try {
    return fn()
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
}

function row(over: Partial<OpsConnectionView> = {}): OpsConnectionView {
  return {
    id: 'oc_fixture',
    kind: 'ssh',
    host: '10.0.0.5',
    port: 22,
    username: 'root',
    auth: 'password',
    allow_write: false,
    tls: 'off',
    revision: 7,
    fingerprint: 'SHA256:' + 'a'.repeat(43),
    source: { kind: 'manual', operator: 'operator' },
    created_by: 'operator',
    updated_by: 'operator',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    credential: { password: 'secret' },
    ...over,
  }
}

test('terminal URL is the 08 project route and carries only size/node', () => {
  const url = withProjectWindow(() => opsTerminalURL('oc_fixture', 120, 40))
  assert.equal(
    url,
    'wss://console.example.test/p/fixture/api/ops/connections/oc_fixture/terminal?cols=120&rows=40',
  )
  const plain = withProjectWindow(() => opsTerminalURL('oc_x', 80, 24), '/')
  assert.equal(plain, 'wss://console.example.test/api/ops/connections/oc_x/terminal?cols=80&rows=24')
})

test('trust markers distinguish a missing key from a changed key', () => {
  assert.equal(opsTrustIssue('ops: 主机指纹未记录，请先探测并确认'), 'first')
  assert.equal(opsTrustIssue('ops: 主机指纹变了'), 'changed')
  assert.equal(opsTrustIssue('ops: SSH 握手或认证失败'), '')
  assert.equal(opsTrustIssue(''), '')
})

test('the actual fingerprint is only read from an explicit 实际 field', () => {
  const actual = 'SHA256:' + 'b'.repeat(43)
  assert.equal(opsFingerprintFromMessage(`ops: 主机指纹变了：记录 SHA256:${'a'.repeat(43)}，实际 ${actual}`), actual)
  assert.equal(opsFingerprintFromMessage(`只提到记录 SHA256:${'a'.repeat(43)}`), '')
  assert.equal(opsFingerprintFromMessage('nothing here'), '')
})

test('first trust and changed key receipts become explicit prompts', () => {
  const fingerprint = 'SHA256:' + 'c'.repeat(43)
  const first: OpsReceipt = { ok: true, trust: 'first_trust', fingerprint }
  assert.deepEqual(opsTrustFromReceipt(first, ''), { kind: 'first', recorded: '', actual: fingerprint, message: '' })

  const changed: OpsReceipt = {
    ok: false,
    error: { code: 'trust_changed', message: `ops: 主机指纹变了：记录 SHA256:${'a'.repeat(43)}，实际 ${fingerprint}` },
  }
  assert.equal(opsTrustFromReceipt(changed, 'SHA256:' + 'a'.repeat(43))?.actual, fingerprint)
  assert.equal(opsTrustFromReceipt({ ok: false, error: { code: 'auth_failed', message: 'denied' } }, ''), null)
})

test('recording a key updates only the fingerprint and keeps the revision', () => {
  const input = opsTrustInput(row(), 'SHA256:' + 'd'.repeat(43))
  assert.equal(input.fingerprint, 'SHA256:' + 'd'.repeat(43))
  assert.equal(input.revision, 7)
  assert.equal(input.credential, undefined)
  assert.equal(input.kind, 'ssh')
})

test('the trust panel names both keys and warns on a change', () => {
  const html = renderToStaticMarkup(React.createElement(TrustPromptBody, {
    prompt: {
      kind: 'changed',
      recorded: 'SHA256:' + 'a'.repeat(43),
      actual: 'SHA256:' + 'b'.repeat(43),
      message: 'differs',
    },
  }))
  assert.match(html, /主机密钥与台账记录不同/)
  assert.match(html, new RegExp('SHA256:' + 'a'.repeat(43)))
  assert.match(html, new RegExp('SHA256:' + 'b'.repeat(43)))
  assert.match(html, /可能有人在中间/)
})

test('the detail actions expose terminal and files only for SSH rows', () => {
  const ssh = renderToStaticMarkup(React.createElement(ConfirmProvider, null, React.createElement(TerminalFilesActions, { row: row() })))
  assert.match(ssh, /终端/)
  assert.match(ssh, /文件/)
  const database = renderToStaticMarkup(React.createElement(ConfirmProvider, null, React.createElement(TerminalFilesActions, { row: row({ kind: 'mysql' }) })))
  assert.doesNotMatch(database, /终端/)
})
