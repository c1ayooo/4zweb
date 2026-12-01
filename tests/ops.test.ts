// 工单 10 的前端接缝：连接列表分组/探测读法/表单→接口的纯函数，以及列表行、
// 详情与表单的真实渲染（密码明文、来源状态、复制按钮、危险操作入口）。

import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'
import { api } from '../src/lib/api.ts'
import {
  emptyOpsForm,
  formFromConnection,
  OPS_TLS_MODES,
  opsAddress,
  opsFormInput,
  opsDeleteConfirm,
  opsFormReady,
  opsGroups,
  opsHasTLS,
  opsProbeReading,
  opsSourceLabel,
  opsSourceStateLabel,
  opsTLSLabel,
  type OpsForm,
} from '../src/lib/ops.ts'
import type { OpsConnectionView } from '../src/lib/types.ts'

function withProjectWindow<T>(fn: () => Promise<T>): Promise<T> {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { pathname: '/p/fixture/' } } })
  return fn().finally(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  })
}

let server: Awaited<ReturnType<typeof createTestServer>>
let ConnectionRow: React.ComponentType<any>
let ConnectionDetail: React.ComponentType<any>
let ConnectionForm: React.ComponentType<any>
let ConfirmProvider: React.ComponentType<any>

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  const view = await server.ssrLoadModule('/src/views/Ops.tsx')
  ConnectionRow = view.ConnectionRow
  ConnectionDetail = view.ConnectionDetail
  ConnectionForm = view.ConnectionForm
  ConfirmProvider = (await server.ssrLoadModule('@cyber/ui')).ConfirmProvider
})

after(async () => {
  await server?.close()
})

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
    revision: 1,
    source: { kind: 'fact', fact_id: 'f_fixture' },
    source_run_id: 'r_fixture',
    source_state: 'withdrawn',
    last_probe: { at: '2026-12-01T00:00:00Z', ok: false, error_code: 'auth_failed', error_message: '口令错误' },
    created_by: 'operator',
    updated_by: 'operator',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    credential: { password: 'plain-secret', private_key: '-----BEGIN OPENSSH PRIVATE KEY-----' },
    ...over,
  }
}

test('connections split into the two groups and keep the ledger order', () => {
  const rows = [row(), row({ id: 'oc_db', kind: 'postgres' }), row({ id: 'oc_db2', kind: 'mysql' })]
  const groups = opsGroups(rows)
  assert.deepEqual(groups.ssh.map((r) => r.id), ['oc_fixture'])
  assert.deepEqual(groups.database.map((r) => r.id), ['oc_db', 'oc_db2'])
  assert.equal(opsAddress(groups.ssh[0]), '10.0.0.5:22')
})

test('probe reading names absence, success and failure without inventing a result', () => {
  assert.equal(opsProbeReading().label, '未探测')
  assert.equal(opsProbeReading({ at: '', ok: true, version: '16.4' }).detail, '16.4')
  const failed = opsProbeReading({ at: '', ok: false, error_code: 'auth_failed', error_message: '口令错误' })
  assert.equal(failed.label, '失败 · auth_failed')
  assert.equal(failed.tone, 'destructive')
  assert.equal(failed.detail, '口令错误')
})

test('source labels distinguish fact, manual and the stale states', () => {
  assert.equal(opsSourceLabel({ kind: 'fact', fact_id: 'f_1' }), '事实 f_1')
  assert.equal(opsSourceLabel({ kind: 'manual', operator: 'operator' }), '手工 · operator')
  assert.equal(opsSourceStateLabel('withdrawn'), '事实已撤回')
  assert.equal(opsSourceStateLabel('deleted'), '事实已删除')
  assert.equal(opsSourceStateLabel(undefined), '')
})

test('form maps to the manual API shape and defaults the kind port', () => {
  const created = emptyOpsForm({ id: 'f_prefill', host: 'db.example.test', username: 'reader' })
  assert.equal(created.kind, 'ssh')
  assert.equal(created.port, '22')
  assert.equal(created.auth, 'password')
  const input = opsFormInput({ ...created, kind: 'postgres', port: '5432', database: 'app', allowWrite: true, password: 'secret' })
  assert.equal(input.kind, 'postgres')
  assert.equal(input.auth, 'password')
  assert.equal(input.database, 'app')
  assert.equal(input.allow_write, true)
  assert.equal(input.fact_id, 'f_prefill')
  assert.equal(input.credential?.password, 'secret')
  const existing = formFromConnection(row())
  assert.equal(existing.password, 'plain-secret')
  assert.equal(existing.privateKey, '-----BEGIN OPENSSH PRIVATE KEY-----')
  assert.equal(existing.revision, 1)
  assert.equal(opsFormReady({ ...created, host: ' ', port: '22' }), false)
  assert.equal(opsFormReady({ ...created, host: 'h', port: '0' }), false)
})

test('the list row shows the plaintext password, source state and probe result', () => {
  const html = renderToStaticMarkup(React.createElement(ConnectionRow, { row: row(), selected: false, onSelect: () => {} }))
  assert.match(html, /10\.0\.0\.5:22/)
  assert.match(html, /root/)
  assert.match(html, /口令 plain-secret/)
  assert.match(html, /事实已撤回/)
  assert.match(html, /失败 · auth_failed/)
  assert.match(html, /aria-label="复制口令"/)
})

test('the detail renders both secrets with copy controls and the source warning', () => {
  const html = renderToStaticMarkup(
    React.createElement(ConfirmProvider, null, React.createElement(ConnectionDetail, {
      row: row(),
      busy: false,
      error: '',
      onEdit: () => {},
      onDelete: () => {},
      onProbe: () => {},
    })),
  )
  assert.match(html, /口令/)
  assert.match(html, /plain-secret/)
  assert.match(html, /私钥/)
  assert.match(html, /BEGIN OPENSSH PRIVATE KEY/)
  assert.match(html, /事实已撤回/)
  assert.match(html, /aria-label="复制口令"/)
  assert.match(html, /aria-label="复制私钥"/)
  assert.match(html, /删除连接/)
})

test('the form renders the database write switch and the SSH key fields by auth', () => {
  const dbForm: OpsForm = {
    ...emptyOpsForm(), kind: 'mysql', port: '3306', host: 'db.example.test', username: 'reader',
    database: 'app', allowWrite: true, password: 'secret',
  }
  const db = renderToStaticMarkup(React.createElement(ConfirmProvider, null, React.createElement(ConnectionForm, {
    form: dbForm, editing: false, busy: false, error: '', onChange: () => {}, onSubmit: () => {}, onCancel: () => {},
  })))
  assert.match(db, /允许写操作/)
  assert.match(db, /库名/)
  assert.doesNotMatch(db, /私钥/)

  const keyForm: OpsForm = { ...dbForm, kind: 'ssh', port: '22', auth: 'key', password: '', privateKey: 'KEY' }
  const key = renderToStaticMarkup(React.createElement(ConfirmProvider, null, React.createElement(ConnectionForm, {
    form: keyForm, editing: true, busy: false, error: '连接 JSON 无效', onChange: () => {}, onSubmit: () => {}, onCancel: () => {},
  })))
  assert.match(key, /私钥/)
  assert.match(key, /私钥口令/)
  assert.match(key, /连接 JSON 无效/)
  assert.match(key, /保存/)
})


test('the MongoDB TLS choice is one closed set, off by default, and only sent where it applies', () => {
  assert.deepEqual(OPS_TLS_MODES.map((mode) => mode.value), ['off', 'verify', 'skip-verify'])
  assert.deepEqual(OPS_TLS_MODES.map((mode) => mode.label), ['关闭（直连）', '校验证书', '不校验证书（自签靶场）'])
  assert.equal(opsTLSLabel('verify'), '校验证书')
  assert.equal(opsHasTLS('mongodb'), true)
  for (const kind of ['ssh', 'mysql', 'postgres', 'mssql', 'redis'] as const) {
    assert.equal(opsHasTLS(kind), false, kind)
  }

  const mongo = { ...emptyOpsForm(), kind: 'mongodb' as const, port: '27017', host: 'db.example.test', username: 'reader', database: 'app', password: 'secret' }
  assert.equal(mongo.tls, 'off')
  assert.equal(opsFormInput(mongo).tls, 'off')
  assert.equal(opsFormInput({ ...mongo, tls: 'skip-verify' }).tls, 'skip-verify')
  // A stale choice from a MongoDB form does not ride along when the kind changes.
  assert.equal(opsFormInput({ ...mongo, kind: 'mysql', port: '3306', tls: 'verify' }).tls, 'off')

  const existing = formFromConnection(row({ kind: 'mongodb', port: 27017, tls: 'verify' }))
  assert.equal(existing.tls, 'verify')
  assert.equal(formFromConnection(row()).tls, 'off')
})

test('the detail reports the TLS mode truthfully and the form offers it only for MongoDB', () => {
  const detail = (over: Partial<OpsConnectionView>) => renderToStaticMarkup(
    React.createElement(ConfirmProvider, null, React.createElement(ConnectionDetail, {
      row: row(over), busy: false, error: '', onEdit: () => {}, onDelete: () => {}, onProbe: () => {},
    })),
  )
  const verify = detail({ kind: 'mongodb', port: 27017, tls: 'verify' })
  assert.match(verify, /TLS/)
  assert.match(verify, /校验证书/)
  assert.match(detail({ kind: 'mongodb', port: 27017, tls: 'skip-verify' }), /不校验证书（自签靶场）/)
  assert.match(detail({ kind: 'mongodb', port: 27017, tls: 'off' }), /关闭（直连）/)
  // PostgreSQL has no transport choice, so the detail does not invent one.
  assert.doesNotMatch(detail({ kind: 'postgres', port: 5432 }), /关闭（直连）/)

  const form = (over: Partial<OpsForm>) => renderToStaticMarkup(
    React.createElement(ConfirmProvider, null, React.createElement(ConnectionForm, {
      form: { ...emptyOpsForm(), host: 'db.example.test', ...over },
      editing: false, busy: false, error: '', onChange: () => {}, onSubmit: () => {}, onCancel: () => {},
    })),
  )
  // The option labels are the closed set above; the server-rendered Select
  // only exposes the trigger, so the form test pins that the field appears for
  // MongoDB and nowhere else.
  assert.match(form({ kind: 'mongodb', port: '27017', tls: 'skip-verify' }), /aria-label="TLS"/)
  assert.doesNotMatch(form({ kind: 'mysql', port: '3306' }), /aria-label="TLS"/)
})

test('the client hits the project ops routes and sends the probe body', async () => {
  const originalFetch = globalThis.fetch
  const calls: { url: string; init?: RequestInit }[] = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init })
    return new Response(JSON.stringify({ connections: [], receipt: { ok: true }, connection: row() }))
  }
  try {
    await withProjectWindow(async () => {
      await api.opsConnections()
      await api.probeOpsConnection('oc_fixture', { node_id: 'node-1' })
      await api.opsCredentialFacts()
      await api.opsCredentialPrefill('f_fixture')
    })
    assert.deepEqual(calls.map((c) => c.url), [
      '/p/fixture/api/ops/connections',
      '/p/fixture/api/ops/connections/oc_fixture/probe',
      '/p/fixture/api/ops/credential-facts',
      '/p/fixture/api/ops/credential-facts/f_fixture/prefill',
    ])
    assert.deepEqual(JSON.parse(String(calls[1].init?.body)), { node_id: 'node-1' })
  } finally {
    globalThis.fetch = originalFetch
  }
})


test('delete confirmation names the ledger row as the only thing removed', () => {
  const copy = opsDeleteConfirm()
  assert.match(copy.title, /台账/)
  assert.match(copy.description, /只删除台账/)
  assert.match(copy.description, /目标主机与数据库本身不受影响/)
  assert.equal(copy.destructive, true)
})
