// 工单 12 的数据库客户端接缝：类型能力（有哪几层、能不能写 SQL）、分页与
// 截断的读法、写开关两个方向的确认文案，以及写开关请求体不回传凭据。
// 这里不测内部调用顺序，只钉住操作员看到的判断与后端接口的形状。

import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { createTestServer } from './helpers/vite.ts'
import { installFormElementShim } from './helpers/dom.ts'
installFormElementShim()
// Radix Tabs schedules its activation frame; the test renderer has no browser
// clock, so run the callback immediately instead of waiting for one.
if (typeof (globalThis as any).requestAnimationFrame === 'undefined') {
  ;(globalThis as any).requestAnimationFrame = (fn: (time: number) => void) => { fn(0); return 0 }
  ;(globalThis as any).cancelAnimationFrame = () => {}
}
import { api } from '../src/lib/api.ts'
import {
  DB_PAGE_SIZE,
  dbBrowseOffset,
  dbCanBrowseNext,
  dbCapabilities,
  dbCellView,
  dbClampPage,
  dbHistoryVerdict,
  dbPageCount,
  dbPageSlice,
  dbStatementPreview,
  dbWriteSwitchConfirm,
  dbWriteSwitchInput,
} from '../src/lib/database.ts'
import type { OpsConnectionView, OpsQueryRecord } from '../src/lib/types.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let DatabaseResultTable: React.ComponentType<any>
let DatabaseHistory: React.ComponentType<any>
let DatabaseClient: React.ComponentType<any>
let ConfirmProvider: React.ComponentType<any>
let liveApi: any
let renderer: ReactTestRenderer | undefined

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  const view = await server.ssrLoadModule('/src/views/DatabaseClient.tsx')
  DatabaseResultTable = view.DatabaseResultTable
  DatabaseHistory = view.DatabaseHistory
  DatabaseClient = view.DatabaseClient
  ConfirmProvider = (await server.ssrLoadModule('@cyber/ui')).ConfirmProvider
  liveApi = (await server.ssrLoadModule('/src/lib/api.ts')).api
})

after(async () => {
  await act(async () => { renderer?.unmount() })
  await server?.close()
})

function row(over: Partial<OpsConnectionView> = {}): OpsConnectionView {
  return {
    id: 'oc_db',
    kind: 'postgres',
    host: 'db.example.test',
    port: 5432,
    username: 'reader',
    auth: 'password',
    database: 'app',
    allow_write: false,
    tls: 'off',
    revision: 7,
    source: { kind: 'manual', operator: 'operator' },
    created_by: 'operator',
    updated_by: 'operator',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...over,
  }
}

function record(over: Partial<OpsQueryRecord> = {}): OpsQueryRecord {
  return {
    id: 'oq_1',
    connection_id: 'oc_db',
    at: '2026-12-01T08:00:00Z',
    by: 'operator',
    node_id: 'local',
    statement: 'SELECT * FROM users',
    read_only: true,
    affected: 0,
    ...over,
  }
}

test('each kind only claims the levels it really has', () => {
  const sql = dbCapabilities('postgres')
  assert.equal(sql.query, true)
  assert.deepEqual(sql.levels, ['databases', 'tables', 'columns'])
  assert.equal(sql.objectLabel, '表')

  const mongo = dbCapabilities('mongodb')
  assert.equal(mongo.query, false, 'MongoDB has no SQL query endpoint')
  assert.deepEqual(mongo.levels, ['databases', 'tables', 'columns'])
  assert.equal(mongo.objectLabel, '集合')

  const redis = dbCapabilities('redis')
  assert.equal(redis.query, false, 'Redis has no SQL query endpoint')
  assert.deepEqual(redis.levels, ['databases'], 'Redis has no table or column level')
  assert.equal(redis.objectLabel, '键')
  assert.equal(redis.pattern, true, 'Redis browses by key pattern')
})

test('a cell keeps the server truncation mark and says it was cut', () => {
  assert.deepEqual(dbCellView('short'), { text: 'short', truncated: false })
  assert.deepEqual(dbCellView(''), { text: '', truncated: false })
  const cut = 'x'.repeat(512) + '…'
  assert.deepEqual(dbCellView(cut), { text: cut, truncated: true })
})

test('query rows page locally and the page number is clamped', () => {
  const rows = Array.from({ length: 123 }, (_, i) => String(i))
  assert.equal(dbPageCount(0), 1)
  assert.equal(dbPageCount(123), 3)
  assert.equal(dbPageSlice(rows, 0).length, DB_PAGE_SIZE)
  assert.deepEqual(dbPageSlice(rows, 2), rows.slice(100))
  assert.equal(dbClampPage(-1, dbPageCount(123)), 0)
  assert.equal(dbClampPage(9, dbPageCount(123)), 2)
})

test('browse pages by offset and only offers the next page when the server says so', () => {
  assert.equal(dbBrowseOffset('next', 0), DB_PAGE_SIZE)
  assert.equal(dbBrowseOffset('prev', 0), 0, 'offset never goes negative')
  assert.equal(dbCanBrowseNext({ columns: [], rows: [] }), false)
  assert.equal(dbCanBrowseNext({ columns: [], rows: [], rows_truncated: true }), true)
})

test('the write switch asks in both directions and states the consequence', () => {
  const on = dbWriteSwitchConfirm(true)
  assert.match(on.title, /允许/)
  assert.match(on.description, /写语句会真正执行/)
  assert.match(on.description, /记账/)
  assert.equal(on.destructive, true, 'granting writes is the dangerous direction')

  const off = dbWriteSwitchConfirm(false)
  assert.match(off.title, /关闭/)
  assert.match(off.description, /write_disabled/)
  assert.match(off.description, /记账/)
  assert.equal(off.destructive, false)
})

test('toggling the switch sends the row revision and never resends the credential', () => {
  const input = dbWriteSwitchInput(row({ credential: { password: 'plain-secret' } }), true)
  assert.equal(input.allow_write, true)
  assert.equal(input.revision, 7)
  assert.equal(input.kind, 'postgres')
  assert.equal(input.database, 'app')
  assert.equal(input.credential, undefined, 'the sealed block stays on the server')
  // The update replaces the whole row: a TLS MongoDB must not fall back to
  // plaintext just because the write switch was toggled.
  assert.equal(dbWriteSwitchInput(row({ kind: 'mongodb', port: 27017, tls: 'verify' }), true).tls, 'verify')
})

test('history rows name the statement and verdict without inventing one', () => {
  assert.deepEqual(dbHistoryVerdict(record()), { label: '只读', tone: 'success' })
  assert.deepEqual(dbHistoryVerdict(record({ read_only: false, affected: 3 })), { label: '写 · 影响 3 行', tone: 'success' })
  assert.deepEqual(
    dbHistoryVerdict(record({ read_only: false, affected: 0, error_code: 'write_disabled', error_message: '没有打开写操作' })),
    { label: '失败 · write_disabled', tone: 'destructive' },
  )
  assert.equal(dbStatementPreview('SELECT\n  *\nFROM users'), 'SELECT * FROM users')
  assert.ok(dbStatementPreview('x'.repeat(300)).endsWith('…'))
})

test('the result table renders columns, the truncation mark and the server note', () => {
  const html = renderToStaticMarkup(React.createElement(DatabaseResultTable, {
    result: {
      columns: ['id', 'payload'],
      rows: [['1', 'x'.repeat(512) + '…'], ['2', 'ok']],
      note: '只读浏览，返回 2 行；单元格超过 512 字节已截断',
      cells_truncated: true,
    },
  }))
  assert.match(html, />id</)
  assert.match(html, />payload</)
  assert.match(html, /单元格超过 512 字节已截断/)
  assert.match(html, /截断/, 'a cut cell carries a visible mark')
})

test('history renders the statement and offers rerun in place', () => {
  const html = renderToStaticMarkup(React.createElement(ConfirmProvider, null, React.createElement(DatabaseHistory, {
    records: [record(), record({ id: 'oq_2', statement: 'UPDATE users SET note=1', read_only: false, affected: 2 })],
    loading: false,
    error: '',
    rerunning: '',
    onRerun: () => {},
    onRetry: () => {},
  })))
  assert.match(html, /SELECT \* FROM users/)
  assert.match(html, /UPDATE users SET note=1/)
  assert.match(html, /写 · 影响 2 行/)
  assert.match(html, /重跑/)
})

test('the database client hits the 06 routes with the operator\'s payload', async () => {
  const originalFetch = globalThis.fetch
  const calls: { url: string; init?: RequestInit }[] = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init })
    return new Response(JSON.stringify({ receipt: { ok: true }, history_id: 'oq_2', queries: [], write_switches: [] }))
  }
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { pathname: '/p/fixture/' } } })
  try {
    await api.opsCatalog('oc_db', { level: 'tables', database: 'app' })
    await api.opsBrowse('oc_db', { database: 'app', table: 'users', limit: 50, offset: 50 })
    await api.opsQuery('oc_db', { statement: 'SELECT 1' })
    await api.opsQueryHistory('oc_db', 20)
    await api.opsRerunQuery('oc_db', 'oq_1', { node_id: 'node-1' })
    assert.deepEqual(calls.map((c) => c.url), [
      '/p/fixture/api/ops/connections/oc_db/catalog',
      '/p/fixture/api/ops/connections/oc_db/browse',
      '/p/fixture/api/ops/connections/oc_db/query',
      '/p/fixture/api/ops/connections/oc_db/history?limit=20',
      '/p/fixture/api/ops/connections/oc_db/history/oq_1/rerun',
    ])
    assert.deepEqual(JSON.parse(String(calls[0].init?.body)), { level: 'tables', database: 'app' })
    assert.deepEqual(JSON.parse(String(calls[1].init?.body)), { database: 'app', table: 'users', limit: 50, offset: 50 })
    assert.deepEqual(JSON.parse(String(calls[2].init?.body)), { statement: 'SELECT 1' })
    assert.deepEqual(JSON.parse(String(calls[4].init?.body)), { node_id: 'node-1' })
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

// ---- 组件渲染与交互 ----

function markup(): string {
  return JSON.stringify(renderer!.toJSON())
}

function buttonByLabel(label: string) {
  return renderer!.root.findAll((n: any) => n.type === 'button' && n.props['aria-label'] === label)[0]
}

function textOf(value: any): string {
  if (value == null || typeof value === 'boolean') return ''
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (Array.isArray(value)) return value.map(textOf).join('')
  if (typeof value === 'object' && value.props) return textOf(value.props.children)
  return ''
}

function buttonContaining(text: string) {
  return renderer!.root.findAll((n: any) => n.type === 'button' && textOf(n.props.children).includes(text))[0]
}

async function settle() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    // Radix Presence settles a tab panel on its next frame; one macrotask lets
    // that frame run before the assertions read the tree.
    await new Promise((resolve) => setTimeout(resolve, 0))
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

async function mountClient(connection: OpsConnectionView) {
  await act(async () => {
    renderer?.unmount()
    renderer = create(React.createElement(ConfirmProvider, null, React.createElement(DatabaseClient, {
      row: connection,
      onClose() {},
      onChanged() {},
    })))
  })
  await settle()
}

async function clickButton(node: any) {
  assert.ok(node, 'button missing')
  await act(async () => { node.props.onClick() })
  await settle()
}

/** Radix tabs activate on mousedown (a plain click handler does not exist). */
async function clickTab(text: string) {
  const node = buttonContaining(text)
  assert.ok(node, `tab ${text} missing`)
  await act(async () => {
    node.props.onMouseDown({ button: 0, ctrlKey: false, currentTarget: { focus() {} }, preventDefault() {} })
  })
  await settle()
}

function historyApi(records: OpsQueryRecord[]) {
  liveApi.opsQueryHistory = async () => ({ queries: records, write_switches: [] })
}

function catalogApi(next: (body: any) => any) {
  liveApi.opsCatalog = async (_id: string, body: any) => next(body)
}

test('the client loads the tree, browses a clicked table and shows its columns', async () => {
  const calls: any[] = []
  catalogApi((body) => {
    calls.push(['catalog', body])
    if (body.level === 'databases') return { receipt: { ok: true, catalog: { level: 'databases', items: [{ name: 'app', rows: 12 }] } } }
    if (body.level === 'tables') return { receipt: { ok: true, catalog: { level: 'tables', items: [{ name: 'users', rows: 4 }] } } }
    return { receipt: { ok: true, catalog: { level: 'columns', items: [{ name: 'id', type: 'int', nullable: true }] } } }
  })
  liveApi.opsBrowse = async (_id: string, body: any) => {
    calls.push(['browse', body])
    return { receipt: { ok: true, rows: { columns: ['id', 'name'], rows: [['1', 'ann']], note: '只读浏览，返回 1 行' } } }
  }
  historyApi([])
  await mountClient(row({ kind: 'postgres' }))

  assert.match(markup(), /app/)
  assert.doesNotMatch(markup(), /users/, 'a collapsed database shows no table')
  await clickButton(buttonByLabel('展开 app'))
  assert.match(markup(), /users/)
  await clickButton(buttonByLabel('浏览 users'))
  const browse = calls.find((call) => call[0] === 'browse')[1]
  assert.equal(browse.database, 'app')
  assert.equal(browse.table, 'users')
  assert.equal(browse.offset, 0)
  assert.equal(browse.limit, DB_PAGE_SIZE)
  assert.match(markup(), /ann/)
  assert.match(markup(), /只读浏览，返回 1 行/)
  await clickButton(buttonByLabel('展开 users 的列'))
  assert.match(markup(), /int/)
  assert.match(markup(), /可空/)
})

test('Redis shows no query editor and browses keys by pattern', async () => {
  const calls: any[] = []
  catalogApi((body) => {
    calls.push(['catalog', body])
    return { receipt: { ok: true, catalog: { level: 'databases', items: [{ name: 'db0', rows: 3 }] } } }
  })
  liveApi.opsBrowse = async (_id: string, body: any) => {
    calls.push(['browse', body])
    return { receipt: { ok: true, rows: { columns: ['键', '类型'], rows: [['user:1', 'string']] } } }
  }
  historyApi([])
  await mountClient(row({ kind: 'redis', port: 6379, database: '0' }))

  assert.equal(renderer!.root.findAll((n: any) => n.type === 'textarea').length, 0, 'Redis has no SQL editor')
  assert.equal(buttonByLabel('展开 db0'), undefined, 'Redis has no table level to expand')
  await clickButton(buttonByLabel('浏览 db0 的键'))
  const browse = calls.find((call) => call[0] === 'browse')[1]
  assert.equal(browse.database, 'db0')
  assert.equal(browse.table, '*', 'an empty pattern browses everything')
  assert.match(markup(), /user:1/)
})

test('MongoDB shows collections and samples fields without a query editor', async () => {
  const calls: any[] = []
  catalogApi((body) => {
    calls.push(['catalog', body])
    if (body.level === 'databases') return { receipt: { ok: true, catalog: { level: 'databases', items: [{ name: 'logs' }] } } }
    return { receipt: { ok: true, catalog: { level: 'tables', items: [{ name: 'events', rows: 9 }], note: '行数为服务端估算' } } }
  })
  liveApi.opsBrowse = async (_id: string, body: any) => {
    calls.push(['browse', body])
    return { receipt: { ok: true, rows: { columns: ['_id'], rows: [['abc']] } } }
  }
  historyApi([])
  await mountClient(row({ kind: 'mongodb', port: 27017, database: 'admin' }))

  assert.equal(renderer!.root.findAll((n: any) => n.type === 'textarea').length, 0, 'MongoDB has no SQL editor')
  await clickButton(buttonByLabel('展开 logs'))
  assert.match(markup(), /events/)
  assert.match(markup(), /行数为服务端估算/)
  await clickButton(buttonByLabel('浏览 events'))
  const browse = calls.find((call) => call[0] === 'browse')[1]
  assert.equal(browse.database, 'logs')
  assert.equal(browse.table, 'events')
  assert.match(markup(), /abc/)
})

test('a refused statement shows the server code and message verbatim', async () => {
  catalogApi((body) => ({ receipt: { ok: true, catalog: { level: body.level, items: [] } } }))
  liveApi.opsBrowse = async () => ({ receipt: { ok: false, error: { code: 'invalid', message: '不需要浏览' } } })
  liveApi.opsQuery = async () => ({
    receipt: { ok: false, error: { code: 'syntax', message: '语法错误：near "SELEC"' } },
    history_id: 'oq_1',
  })
  historyApi([])
  await mountClient(row({ kind: 'mysql', port: 3306 }))

  const textarea = renderer!.root.findAll((n: any) => n.type === 'textarea')[0]
  await act(async () => { textarea.props.onChange({ target: { value: 'SELEC 1' } }) })
  await clickButton(buttonContaining('执行'))
  assert.match(markup(), /syntax/)
  assert.match(markup(), /语法错误：near \\"SELEC\\"/)
})

test('a history row hands its record to rerun', async () => {
  const calls: string[] = []
  await act(async () => {
    renderer?.unmount()
    renderer = create(React.createElement(DatabaseHistory, {
      records: [record({ id: 'oq_1', statement: 'SELECT 1 AS n' })],
      loading: false,
      error: '',
      rerunning: '',
      onRerun: (row: OpsQueryRecord) => calls.push(row.id),
      onRetry: () => {},
    }))
  })
  await settle()
  assert.match(markup(), /SELECT 1 AS n/)
  await clickButton(buttonContaining('重跑'))
  assert.deepEqual(calls, ['oq_1'])
})

test("the write switch waits for the operator's confirmation before writing", async () => {
  const updates: any[] = []
  catalogApi((body) => ({ receipt: { ok: true, catalog: { level: body.level, items: [] } } }))
  liveApi.opsBrowse = async () => ({ receipt: { ok: true, rows: { columns: [], rows: [] } } })
  liveApi.opsQueryHistory = async () => ({ queries: [], write_switches: [] })
  liveApi.updateOpsConnection = async (_id: string, body: any) => {
    updates.push(body)
    return { connection: { ...row({ kind: 'postgres' }), allow_write: body.allow_write, revision: 8 } }
  }
  await mountClient(row({ kind: 'postgres' }))

  const toggle = renderer!.root.findAll((n: any) => n.props?.['aria-label'] === '允许写操作' && typeof n.props.onCheckedChange === 'function')[0]
  assert.ok(toggle, 'write switch missing')
  await act(async () => { toggle.props.onCheckedChange(true) })
  await settle()
  assert.equal(updates.length, 0, 'nothing is written before the operator confirms')
})
