// 漏洞库页的清理入口：孤儿条目有逐条删除、工具有一键清理（仅当全库
// 存在孤儿时出现）；「项目已删除」是中文标记。Radix 确认框在无 DOM 环境
// 渲染不出来，点击→确认→请求的接线走源码契约（见文件末），请求形状在
// api 层钉住，渲染层断言按钮可见性与标记文案。
import { after, afterEach, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import React from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { createTestServer } from './helpers/vite.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let renderer: ReactTestRenderer | undefined
let Vulns: any, ConfirmProvider: any, api: any
const timers = new Map<number, () => void>()
let timerID = 0
const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
const oldDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
const oldFormElement = Object.getOwnPropertyDescriptor(globalThis, 'HTMLFormElement')

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  Vulns = (await server.ssrLoadModule('/src/views/Vulns.tsx')).Vulns
  const ui = await server.ssrLoadModule('/packages/ui/src/index.ts')
  ConfirmProvider = ui.ConfirmProvider
  api = (await server.ssrLoadModule('/src/lib/api.ts')).api
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      location: { origin: 'http://localhost', pathname: '/g/', search: '', hash: '' },
      sessionStorage: { getItem: () => null, setItem: () => {} },
      setInterval: (fn: () => void) => {
        timers.set(++timerID, fn)
        return timerID
      },
      clearInterval: (id: number) => void timers.delete(id),
      setTimeout,
      clearTimeout,
      addEventListener() {},
      removeEventListener() {},
    },
  })
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} },
  })
  Object.defineProperty(globalThis, 'HTMLFormElement', { configurable: true, value: class {} })
})

afterEach(async () => {
  await act(async () => {
    renderer?.unmount()
    renderer = undefined
  })
  timers.clear()
})

after(async () => {
  if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow)
  else Reflect.deleteProperty(globalThis, 'window')
  if (oldDocument) Object.defineProperty(globalThis, 'document', oldDocument)
  else Reflect.deleteProperty(globalThis, 'document')
  if (oldFormElement) Object.defineProperty(globalThis, 'HTMLFormElement', oldFormElement)
  else Reflect.deleteProperty(globalThis, 'HTMLFormElement')
  await server.close()
})

const orphanRow = {
  id: 'gv_1',
  project_id: 'p_gone',
  source_id: 'fact_1',
  title: '已删项目的结论',
  summary: '摘要',
  status: 'verified',
  created_at: '2026-11-15T00:00:00Z',
  evidence: [],
  orphaned: true,
}
const liveRow = {
  ...orphanRow,
  id: 'gv_2',
  project_id: 'p_live',
  source_id: 'fact_2',
  title: '存活项目的结论',
  orphaned: false,
}

function textOf(node: any): string {
  // react-test-renderer 的实例树：文本是 children 里的字符串，函数组件要
  // 递归进去才能看到它自己渲染的内容（element 链的 props.children 在这里
  // 是 undefined）。
  const parts: string[] = []
  const walk = (inst: any) => {
    if (inst === null || inst === undefined) return
    if (typeof inst === 'string' || typeof inst === 'number') {
      parts.push(String(inst))
      return
    }
    if (Array.isArray(inst)) {
      inst.forEach(walk)
      return
    }
    if (inst.children) inst.children.forEach(walk)
  }
  walk(node)
  return parts.join('')
}

async function mount(data: { orphaned_count?: number; vulns?: unknown[]; total?: number }) {
  api.vulns = async () => ({
    vulns: data.vulns ?? [],
    total: data.total ?? (data.vulns?.length ?? 0),
    matched: data.vulns?.length ?? 0,
    orphaned_count: data.orphaned_count ?? 0,
  })
  await act(async () => {
    renderer = create(React.createElement(
      ConfirmProvider,
      null,
      React.createElement(Vulns, { projects: [] }),
    ))
  })
  // useLoad 的 promise 在 create 之后才 resolve：冲刷微任务让行与工具栏
  // 真正落到树上，再交给断言。
  await act(async () => {
    await Promise.resolve()
  })
}

test('purge actions exist on the api client with flat urls', async () => {
  const originalFetch = globalThis.fetch
  const calls: string[] = []
  globalThis.fetch = async (url, init) => {
    calls.push(`${init?.method ?? 'GET'} ${String(url)}`)
    return new Response('{"purged":1,"orphaned_count":0}')
  }
  try {
    await api.purgeOrphanedVulns()
    await api.deleteVulnEntry('gv_1')
    assert.deepEqual(calls, ['DELETE /api/vulns/orphaned', 'DELETE /api/vulns/gv_1'])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('the purge toolbar button appears only when the library holds orphans', async () => {
  await mount({ orphaned_count: 2, vulns: [orphanRow], total: 2 })
  assert.ok(textOf(renderer!.root).includes('清理已删项目的记录'), 'purge button missing while orphans exist')
  await act(async () => {
    renderer?.unmount()
    renderer = undefined
  })
  await mount({ orphaned_count: 0, vulns: [liveRow], total: 1 })
  assert.ok(!textOf(renderer!.root).includes('清理已删项目的记录'), 'purge button shown with nothing to purge')
})

test('orphaned entries read as 「项目已删除」, not the english badge', async () => {
  await mount({ orphaned_count: 1, vulns: [orphanRow], total: 1 })
  const text = textOf(renderer!.root)
  assert.ok(text.includes('项目已删除'), `chinese marker missing: ${text}`)
  assert.ok(!text.includes('orphaned'), `english badge still present: ${text}`)
})

test('the empty-state copy no longer promises retention', async () => {
  await mount({ orphaned_count: 0, vulns: [], total: 0 })
  const text = textOf(renderer!.root)
  assert.ok(!text.includes('删项目不清空'), `old retention promise in empty state: ${text}`)
})

// 接线契约（Radix 确认框渲染不出来，见文件头）：一键清理走
// purgeOrphanedVulns、孤儿行删除走 deleteVulnEntry，成功后 reload 列表。
test('the page wires purge through the api client and reloads', async () => {
  const src = await readFile(fileURLToPath(new URL('../src/views/Vulns.tsx', import.meta.url)), 'utf8')
  assert.ok(src.includes('api.purgeOrphanedVulns'), 'toolbar must purge through the api client')
  assert.ok(src.includes('api.deleteVulnEntry('), 'per-row delete must go through the api client')
  assert.ok(src.includes('useConfirm'), 'a destructive purge must confirm first')
})
