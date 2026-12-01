// The four per-call kinds come from the shell's registry with per_call set:
// the page disables them in the pickers and never opens the editor for one.
// A registry with only a per-call kind is not a shape the shell returns today,
// but it is the cheapest way to prove the page cannot write one anyway.
import { after, afterEach, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { createTestServer } from './helpers/vite.ts'
import { installFormElementShim } from './helpers/dom.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let Rules: React.ComponentType
let ConfirmProvider: React.ComponentType<any>
let renderer: ReactTestRenderer | undefined

const DICTS = {
  id: 'dicts', label: '字典', extensions: ['.txt'],
  format: '每行一个词', layout: 'dicts/<文件名>.txt',
  identity: 'file', builtin_content: false, category: false, per_call: false,
}
const PORT = {
  id: 'port', label: '端口表', extensions: ['.yaml', '.yml'],
  format: 'YAML 列表，每条有 name', layout: 'port/<文件名>.yaml',
  identity: 'name', builtin_content: false, category: false,
  per_call: true, per_call_hint: 'gogo --port-config <文件>',
}

let kinds: unknown[] = [DICTS, PORT]
const listURLs: string[] = []

const globals = globalThis as Record<string, any>
const saved: Record<string, any> = {}
const noop = () => {}

before(async () => {
  installFormElementShim()
  for (const key of ['window', 'document', 'fetch', 'HTMLFormElement']) saved[key] = globals[key]
  globals.window = {
    location: { pathname: '/g/rules', search: '', hash: '', origin: 'http://localhost' },
    sessionStorage: { getItem: () => null, setItem: noop },
    addEventListener: noop,
    removeEventListener: noop,
    dispatchEvent: noop,
    setInterval: () => 0,
    clearInterval: noop,
    setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms),
    clearTimeout: (id: any) => clearTimeout(id),
    requestAnimationFrame: (fn: () => void) => { fn(); return 0 },
    cancelAnimationFrame: noop,
  }
  globals.document = {
    visibilityState: 'visible',
    addEventListener: noop,
    removeEventListener: noop,
  }
  globals.fetch = async (url: string) => {
    const path = String(url)
    let body: unknown = {}
    if (path.startsWith('/api/rules/kinds')) body = { kinds }
    else if (path.startsWith('/api/rules/status')) body = { reported: false }
    else if (path.startsWith('/api/rules')) {
      listURLs.push(path)
      body = { rules: [], matched: 0, builtin: {}, fallback_kinds: [] }
    }
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  Rules = (await server.ssrLoadModule('/src/views/Rules.tsx')).Rules
  ConfirmProvider = (await server.ssrLoadModule('/packages/ui/src/index.ts')).ConfirmProvider
})

afterEach(async () => {
  await act(async () => {
    renderer?.unmount()
    renderer = undefined
  })
  listURLs.length = 0
  kinds = [DICTS, PORT]
})

after(async () => {
  await server?.close()
  for (const [key, value] of Object.entries(saved)) globals[key] = value
})

async function mount(): Promise<void> {
  await act(async () => {
    renderer = create(React.createElement(ConfirmProvider, null, React.createElement(Rules)))
  })
  for (let i = 0; i < 8; i++) {
    await act(async () => { await Promise.resolve() })
  }
}

function button(id: string): any {
  return renderer!.root.findAll(
    (node: any) => node.type === 'button' && node.props['data-testid'] === id,
  )[0]
}

test('a per-call kind is not the default kind and does not open the editor', async () => {
  await mount()
  assert.ok(listURLs.some(url => url.includes('kind=dicts')), `list URL should keep the enterable kind: ${listURLs}`)
  assert.equal(button('rule-new').props.disabled, false)

  await act(async () => { renderer?.unmount() })
  listURLs.length = 0
  kinds = [PORT]
  await mount()
  assert.ok(listURLs.some(url => url.includes('kind=port')), 'the registry alone decides the kind')
  assert.equal(button('rule-new').props.disabled, true, 'a per-call kind has no new-rule action')
  await act(async () => { button('rule-new').props.onClick() })
  assert.equal(
    renderer!.root.findAll((node: any) => node.props['aria-label'] === '规则内容').length,
    0,
    'clicking the disabled action must not open an editor for a per-call kind',
  )
})
