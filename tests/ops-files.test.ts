// 工单 11 的文件接缝：路径/排序/确认/进度与 09 帧解析，以及目录表四态与
// 07 接口的请求形状。

import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'
import { api } from '../src/lib/api.ts'
import {
  opsDeleteEntryConfirm,
  opsFilesChild,
  opsFilesName,
  opsFilesNameProblem,
  opsFilesParent,
  opsOverwriteConfirm,
  opsSortEntries,
  opsUploadConflict,
  opsTransferPercent,
  opsTransferURL,
  parseOpsTransferEvent,
} from '../src/lib/ops-files.ts'
import type { OpsDirEntry, OpsDirListing } from '../src/lib/types.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let FilesBrowserBody: React.ComponentType<any>

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  FilesBrowserBody = (await server.ssrLoadModule('/src/components/FilesBrowserDialog.tsx')).FilesBrowserBody
})

after(async () => {
  await server?.close()
})

function withProjectWindow<T>(fn: () => T): T {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { pathname: '/p/fixture/', protocol: 'http:', host: 'console.example.test' } },
  })
  try {
    return fn()
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
}

async function withProjectWindowAsync<T>(fn: () => Promise<T>): Promise<T> {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { pathname: '/p/fixture/', protocol: 'http:', host: 'console.example.test' } },
  })
  try {
    return await fn()
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
}

function entry(name: string, over: Partial<OpsDirEntry> = {}): OpsDirEntry {
  return {
    name,
    size: 0,
    mode: '-rw-r--r--',
    mod_time: '2026-12-01T00:00:00Z',
    is_dir: false,
    ...over,
  }
}

test('paths join, split and name without rewriting the remote value', () => {
  assert.equal(opsFilesChild('/', 'etc'), '/etc')
  assert.equal(opsFilesChild('/var/log', 'app.log'), '/var/log/app.log')
  assert.equal(opsFilesParent('/'), '/')
  assert.equal(opsFilesParent('/etc'), '/')
  assert.equal(opsFilesParent('/var/log/app.log'), '/var/log')
  assert.equal(opsFilesName('/var/log/app.log'), 'app.log')
  assert.equal(opsFilesNameProblem(''), 'path 不能为空')
  assert.equal(opsFilesNameProblem('..'), '不能包含 .、..、重复斜杠或末尾斜杠')
  assert.equal(opsFilesNameProblem('ok.txt'), '')
})

test('directories sort before files and each group by name', () => {
  const sorted = opsSortEntries([entry('z.txt'), entry('b-dir', { is_dir: true }), entry('a.txt'), entry('a-dir', { is_dir: true })])
  assert.deepEqual(sorted.map((row) => row.name), ['a-dir', 'b-dir', 'a.txt', 'z.txt'])
})

test('upload overwrite only asks for a same-named file and stops on a directory', () => {
  const entries = [entry('app.log'), entry('logs', { is_dir: true })]
  assert.equal(opsUploadConflict(entries, 'app.log'), 'file')
  assert.equal(opsUploadConflict(entries, 'logs'), 'directory')
  assert.equal(opsUploadConflict(entries, 'fresh.txt'), '')
  const copy = opsOverwriteConfirm('app.log')
  assert.match(copy.title, /覆盖 app\.log/)
  assert.match(copy.description, /替换/)
  assert.equal(copy.destructive, true)
})

test('delete copy states the non-recursive directory consequence', () => {
  const dir = opsDeleteEntryConfirm(entry('logs', { is_dir: true }))
  assert.match(dir.title, /删除目录 logs/)
  assert.match(dir.description, /非空目录会被执行体拒绝/)
  assert.match(dir.description, /未做递归删除/)
  assert.equal(dir.destructive, true)
  const file = opsDeleteEntryConfirm(entry('id_rsa'))
  assert.match(file.title, /删除文件 id_rsa/)
})

test('transfer percent is bounded and zero for an unknown total', () => {
  assert.equal(opsTransferPercent(0, 10), 0)
  assert.equal(opsTransferPercent(5, 10), 50)
  assert.equal(opsTransferPercent(10, 0), 0)
  assert.equal(opsTransferPercent(20, 10), 100)
})

test('transfer URL is the 09 route with upload size and no size on download', () => {
  const upload = withProjectWindow(() => opsTransferURL('oc_fixture', 'upload', '/tmp/a b.bin', 12))
  const parsed = new URL(upload)
  assert.equal(parsed.protocol, 'ws:')
  assert.equal(parsed.pathname, '/p/fixture/api/ops/connections/oc_fixture/files/transfer')
  assert.equal(parsed.searchParams.get('direction'), 'upload')
  assert.equal(parsed.searchParams.get('path'), '/tmp/a b.bin')
  assert.equal(parsed.searchParams.get('size'), '12')
  const download = withProjectWindow(() => opsTransferURL('oc_fixture', 'download', '/tmp/a.bin'))
  assert.equal(new URL(download).searchParams.has('size'), false)
})

test('transfer events accept the closed set and reject fabricated frames', () => {
  assert.deepEqual(parseOpsTransferEvent('{"type":"progress","sent":3,"total":9}'), {
    type: 'progress', path: undefined, size: undefined, max: undefined, sent: 3, total: 9,
    bytes: undefined, code: undefined, message: undefined,
  })
  assert.equal(parseOpsTransferEvent('{"type":"done","bytes":0}')?.type, 'done')
  assert.equal(parseOpsTransferEvent('{"type":"invented"}'), null)
  assert.equal(parseOpsTransferEvent('not json'), null)
  assert.equal(parseOpsTransferEvent('{"type":"error","code":"residual","message":"临时文件"}')?.code, 'residual')
})

test('the directory table shows directories first and download only on files', () => {
  const listing: OpsDirListing = {
    path: '/tmp',
    entries: [entry('b.txt', { size: 2048 }), entry('a-dir', { is_dir: true, mode: 'drwxr-xr-x' })],
  }
  const html = renderToStaticMarkup(React.createElement(FilesBrowserBody, {
    listing,
    loading: false,
    error: '',
    transfer: null,
    busy: '',
    onOpenDir: () => {},
    onDownload: () => {},
    onRename: () => {},
    onDelete: () => {},
    onRetry: () => {},
  }))
  assert.ok(html.indexOf('a-dir') < html.indexOf('b.txt'))
  assert.match(html, /drwxr-xr-x/)
  assert.match(html, /aria-label="下载 b\.txt"/)
  assert.doesNotMatch(html, /aria-label="下载 a-dir"/)
  assert.match(html, /aria-label="重命名 a-dir"/)
  assert.match(html, /aria-label="删除 b\.txt"/)
})

test('the directory table covers loading, empty, error and truncation', () => {
  const props = {
    listing: null,
    loading: false,
    error: '',
    transfer: null,
    busy: '',
    onOpenDir: () => {},
    onDownload: () => {},
    onRename: () => {},
    onDelete: () => {},
    onRetry: () => {},
  }
  const empty = renderToStaticMarkup(React.createElement(FilesBrowserBody, { ...props, listing: { path: '/', entries: [] } }))
  assert.match(empty, /目录为空/)
  const failed = renderToStaticMarkup(React.createElement(FilesBrowserBody, { ...props, error: '权限不足' }))
  assert.match(failed, /权限不足/)
  assert.match(failed, /重试/)
  const truncated = renderToStaticMarkup(React.createElement(FilesBrowserBody, {
    ...props,
    listing: { path: '/', entries: [entry('x')], truncated: true, note: '达到 1000 条读取上限' },
  }))
  assert.match(truncated, /达到 1000 条读取上限/)
  const loading = renderToStaticMarkup(React.createElement(FilesBrowserBody, { ...props, loading: true }))
  assert.doesNotMatch(loading, /目录为空/)
})

test('the client posts the 07 file routes with path and target', async () => {
  const originalFetch = globalThis.fetch
  const calls: { url: string; init?: RequestInit }[] = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init })
    return new Response(JSON.stringify({ receipt: { ok: true } }))
  }
  try {
    await withProjectWindowAsync(async () => {
      await api.listOpsFiles('oc_fixture', { path: '/tmp' })
      await api.mkdirOpsFiles('oc_fixture', { path: '/tmp/logs' })
      await api.renameOpsFiles('oc_fixture', { path: '/tmp/a', target: '/tmp/b' })
      await api.deleteOpsFiles('oc_fixture', { path: '/tmp/a' })
    })
    assert.deepEqual(calls.map((c) => c.url), [
      '/p/fixture/api/ops/connections/oc_fixture/files/list',
      '/p/fixture/api/ops/connections/oc_fixture/files/mkdir',
      '/p/fixture/api/ops/connections/oc_fixture/files/rename',
      '/p/fixture/api/ops/connections/oc_fixture/files/delete',
    ])
    assert.deepEqual(JSON.parse(String(calls[2].init?.body)), { path: '/tmp/a', target: '/tmp/b' })
  } finally {
    globalThis.fetch = originalFetch
  }
})
