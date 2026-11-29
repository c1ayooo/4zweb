// Settings surface: one tab stop for the tablist, autofill/input hints on the
// credential and address-like fields, and submit-time validation that marks the
// field instead of only showing a payload-level error.
import { after, afterEach, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { createTestServer } from './helpers/vite.ts'
import { installFormElementShim } from './helpers/dom.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let renderer: ReactTestRenderer | undefined
let SettingsPage: any, ConfirmProvider: any, api: any, ApiError: any
const storage = new Map<string, string>()
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')

before(async () => {
  // The settings page now contains a Switch; Radix reads `HTMLFormElement`
  // directly, and react-test-renderer has no DOM to provide it.
  installFormElementShim()
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  SettingsPage = (await server.ssrLoadModule('/src/views/Settings.tsx')).SettingsPage
  ConfirmProvider = (await server.ssrLoadModule('@cyber/ui')).ConfirmProvider
  ;({ api, ApiError } = await server.ssrLoadModule('/src/lib/api.ts'))
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      location: { pathname: '/g/', search: '', hash: '' },
      sessionStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) },
      addEventListener() {},
      removeEventListener() {},
      setInterval,
      clearInterval,
    },
  })
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} } })
})

afterEach(async () => {
  await act(async () => { renderer?.unmount(); renderer = undefined })
  storage.clear()
})

after(async () => {
  if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
  else Reflect.deleteProperty(globalThis, 'window')
  if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument)
  else Reflect.deleteProperty(globalThis, 'document')
  await server?.close()
})

async function mountSettings(saved: Record<string, unknown> = {}) {
  const settings = { base_url: 'http://gateway.test/v1', model: 'route', provider: 'openai', api_key_set: true, configured: true, ...saved }
  api.settings = async () => settings
  api.projectIndex = async () => ({ projects: [] })
  api.runtimeSettings = async () => ({ auxiliary_concurrency: 1, max_auxiliary_concurrency: 8, reviews_disabled: false })
  await act(async () => { renderer = create(React.createElement(ConfirmProvider, null, React.createElement(SettingsPage))) })
  return settings
}

function button(label: string) {
  return renderer!.root.findAllByType('button').find((node) => node.children.includes(label))!
}

test('a detected model can be selected before explicitly saving it', async () => {
  const original = await mountSettings()
  api.checkModel = async () => ({ available: true, source: 'host', returned_model: 'route', models: ['route', 'gateway/second'] })
  const writes: unknown[] = []
  api.saveSettings = async (patch: { model: string }) => { writes.push(patch.model); return { ...original, model: patch.model, applied: 'online' } }
  await act(async () => button('检测连接').props.onClick())
  const option = () => renderer!.root.findAllByType('button').find(node =>
    node.findAllByType('span').some(label => label.children.includes('gateway/second')))!
  // The catalogue used to render joined text, with no way to use a result.
  assert.ok(option())
  await act(async () => option().props.onClick())
  assert.equal(option().props['aria-pressed'], true)
  assert.equal(renderer!.root.findByProps({ 'aria-label': '模型名称' }).props.value, 'gateway/second')
  assert.deepEqual(writes, [], 'selecting fills the draft without changing the stored model')
  await act(async () => button('保存并应用').props.onClick())
  assert.deepEqual(writes, ['gateway/second'])
  assert.ok(JSON.stringify(renderer!.toJSON()).includes('已在线应用'), 'reported only after a confirmed online apply')
})

test('a failed online apply displays the model that was already saved', async () => {
  const original = await mountSettings()
  api.saveSettings = async () => {
    throw new ApiError(500, '设置已保存，但准备宿主运行配置失败。', 'settings_saved_apply_failed', {
      settings: { ...original, model: 'stored-model' },
    })
  }
  // The request may fail after writing to disk. The draft should be reconciled
  // with the persisted model while the runtime failure remains visible.
  const field = () => renderer!.root.findByProps({ 'aria-label': '模型名称' })
  await act(async () => field().props.onChange({ target: { value: 'stored-model' } }))
  await act(async () => button('保存并应用').props.onClick())
  assert.equal(button('保存并应用').props.disabled, true, 'this is already saved')
  const output = JSON.stringify(renderer!.toJSON())
  assert.ok(output.includes('已保存的模型') && output.includes('stored-model'))
  assert.ok(output.includes('准备宿主运行配置失败'))
  assert.ok(!output.includes('已在线应用'))
})

test('an uncertain save reads back the stored model without retrying the write', async () => {
  const original = await mountSettings()
  let saves = 0
  api.saveSettings = async () => { saves += 1; throw new Error('连接中断') }
  api.settings = async () => ({ ...original, model: 'stored-after-disconnect' })
  const field = () => renderer!.root.findByProps({ 'aria-label': '模型名称' })
  await act(async () => field().props.onChange({ target: { value: 'stored-after-disconnect' } }))
  await act(async () => button('保存并应用').props.onClick())
  const stored = renderer!.root.findAllByType('strong').find(node => node.children.includes('stored-after-disconnect'))
  assert.ok(stored, 'readback updates the saved model shown to the operator')
  assert.equal(saves, 1)
  assert.ok(JSON.stringify(renderer!.toJSON()).includes('应用状态未确认'))
})

test('saving model settings preserves drafts in initially empty settings fields', async () => {
  const original = await mountSettings()
  api.saveSettings = async (patch: { model: string }) => ({ ...original, model: patch.model })
  const field = (label: string) => renderer!.root.findAllByProps({ 'aria-label': label }).find((node) => typeof node.type === 'string')!
  const draft = '{"local":{"command":"local-preview"}}'
  // Blank stored values are valid baselines. Refreshing settings after a save
  // used to treat them as unloaded and replace unsaved changes in other cards.
  await act(async () => {
    field('MCP 服务器 JSON').props.onChange({ target: { value: draft } })
    field('捕获保留上限（MiB）').props.onChange({ target: { value: '4096' } })
    field('模型名称').props.onChange({ target: { value: 'changed-route' } })
  })
  await act(async () => { await button('保存并应用').props.onClick() })
  assert.equal(field('MCP 服务器 JSON').props.value, draft)
  assert.equal(field('捕获保留上限（MiB）').props.value, '4096')
})

test('changing the default review switch preserves an unsaved concurrency edit', async () => {
  await mountSettings()
  api.saveRuntimeSettings = async () => ({ auxiliary_concurrency: 1, max_auxiliary_concurrency: 8, reviews_disabled: true })
  const field = () => renderer!.root.findByProps({ 'aria-label': '复核与报告并发' })
  const toggle = renderer!.root.findAllByProps({ id: 'review-default' }).find((node) => typeof node.props.onCheckedChange === 'function')!
  // Updating the shared runtime response used to reset the other panel's input.
  await act(async () => field().props.onChange({ target: { value: '3' } }))
  await act(async () => toggle.props.onCheckedChange(false))
  assert.equal(field().props.value, '3')
})

test('the settings tablist has one tab stop and arrow keys move it with the panel', async () => {
  await mountSettings()
  const list = renderer!.root.findByProps({ role: 'tablist' })
  const tabs = () => renderer!.root.findAll((node) => node.type === 'button' && node.props.role === 'tab')
  assert.equal(tabs().length, 3)
  assert.deepEqual(tabs().map((node: any) => node.props['aria-selected']), [true, false, false])
  assert.deepEqual(tabs().map((node: any) => node.props.tabIndex), [0, -1, -1])
  assert.equal(tabs()[0].props['aria-controls'], 'settings-panel-model')

  await act(async () => { list.props.onKeyDown({ key: 'ArrowRight', preventDefault() {} }) })
  assert.deepEqual(tabs().map((node: any) => node.props['aria-selected']), [false, true, false])
  assert.deepEqual(tabs().map((node: any) => node.props.tabIndex), [-1, 0, -1])
  assert.equal(renderer!.root.findByProps({ id: 'settings-panel-model' }).props.hidden, true)
  assert.equal(renderer!.root.findByProps({ id: 'settings-panel-projects' }).props.hidden, false)

  await act(async () => { list.props.onKeyDown({ key: 'Home', preventDefault() {} }) })
  assert.deepEqual(tabs().map((node: any) => node.props['aria-selected']), [true, false, false])
})

test('the model tab groups cards into titled sections in a fixed order', async () => {
  // The optional cards render only when the server projects them, so the
  // grouping test supplies both and checks where they landed.
  await mountSettings({
    guardrail: { configured: true, provider: 'none', mode: 'auto', on_error: 'review', shadow: false, scope: [], llm: { configured: false } },
    jev: { configured: false },
    traffic_capture: { configured: true, capture_mode: 'relay', decrypt_https: false },
  })
  const flat = renderer!.root.findAll(() => true)
  const indexWhere = (predicate: (node: any) => boolean) => flat.findIndex(predicate)
  const heading = (text: string) => (node: any) => node.type === 'h2' && node.props.children === text
  const card = (testID: string) => (node: any) => node.props && node.props['data-testid'] === testID

  const headings = renderer!.root.findAll((node) => node.type === 'h2').map((node) => node.props.children)
  assert.deepEqual(headings, ['模型与扩展', '复核与护栏', '流量捕获'], 'exactly the three functional groups, in order')

  // 复核与护栏 owns review scheduling + the guardrail judge; 流量捕获 owns the
  // capture cards. A card placed in the wrong group fails both bounds.
  const guardrailCard = indexWhere(card('guardrail-policy'))
  const captureCard = indexWhere(card('traffic-capture'))
  const retentionCard = indexWhere(card('traffic-retention'))
  const reviewGroup = indexWhere(heading('复核与护栏'))
  const trafficGroup = indexWhere(heading('流量捕获'))
  assert.ok(guardrailCard > reviewGroup && guardrailCard < trafficGroup, 'the guardrail card sits inside 复核与护栏')
  assert.ok(captureCard > trafficGroup && retentionCard > trafficGroup, 'both capture cards sit inside 流量捕获')
})

test('connection fields carry the right autofill and input hints, and the key can be revealed', async () => {
  await mountSettings()
  const baseURL = renderer!.root.findByProps({ 'aria-label': '接口地址' })
  assert.equal(baseURL.props.autoComplete, 'url')
  assert.equal(baseURL.props.inputMode, 'url')
  assert.equal(baseURL.props.spellCheck, false)
  assert.equal(baseURL.props.enterKeyHint, 'next')
  assert.equal(renderer!.root.findByProps({ 'aria-label': '模型名称' }).props.autoComplete, 'off')
  const key = renderer!.root.findByProps({ 'aria-label': 'API Key' })
  assert.equal(key.props.type, 'password')
  assert.equal(key.props.autoComplete, 'new-password')
  await act(async () => { renderer!.root.findByProps({ 'aria-label': '显示 API Key' }).props.onClick() })
  assert.equal(renderer!.root.findByProps({ 'aria-label': 'API Key' }).props.type, 'text')
  assert.equal(renderer!.root.findByProps({ 'aria-label': '隐藏 API Key' }).props['aria-pressed'], true)
})

test('an invalid model-number draft is caught before the request and marked on the field', async () => {
  const writes: any[] = []
  api.saveSettings = async (body: any) => { writes.push(body); return { ...body, api_key_set: true, configured: true } }
  await mountSettings()
  const field = () => renderer!.root.findByProps({ 'aria-label': '上下文窗口' })
  await act(async () => { field().props.onChange({ target: { value: 'abc' } }) })
  await act(async () => { await button('保存并应用').props.onClick() })
  assert.equal(writes.length, 0, 'the invalid draft must not reach the API')
  assert.equal(field().props['aria-invalid'], true)
  assert.match(String(field().props['aria-describedby']), /-context_window-error$/)
  assert.ok(JSON.stringify(renderer!.toJSON()).includes('上下文窗口必须是非负整数'))

  await act(async () => { field().props.onChange({ target: { value: '128000' } }) })
  assert.equal(field().props['aria-invalid'], undefined, 'editing the field clears its error state')
  await act(async () => { await button('保存并应用').props.onClick() })
  assert.equal(writes.length, 1)
  assert.equal(writes[0].context_window, 128000)
})

test('runtime concurrency rejects an out-of-range value and focuses the field', async () => {
  const writes: any[] = []
  api.saveRuntimeSettings = async (body: any) => { writes.push(body); return { auxiliary_concurrency: body.auxiliary_concurrency, max_auxiliary_concurrency: 8 } }
  await mountSettings()
  const field = () => renderer!.root.findByProps({ 'aria-label': '复核与报告并发' })
  assert.equal(field().props.required, true)
  assert.equal(field().props.inputMode, 'numeric')
  await act(async () => { field().props.onChange({ target: { value: '99' } }) })
  await act(async () => { await button('保存并发').props.onClick() })
  assert.deepEqual(writes, [])
  assert.equal(field().props['aria-invalid'], true)
  assert.ok(JSON.stringify(renderer!.toJSON()).includes('1–8'))

  await act(async () => { field().props.onChange({ target: { value: '3' } }) })
  await act(async () => { await button('保存并发').props.onClick() })
  assert.deepEqual(writes, [{ auxiliary_concurrency: 3 }])
})

// 账号链的分支：链上还没有号时旧表单与起始态卡并存；一旦有号，卡片整体
// 替换旧表单（模型字段改由 /api/llm-route 保存，不再出现可编辑的「模型名称」）。
// 复现边界：keys 非空但可用号只有 1 个也必须替换——按链是否接管，不按可用数。
test('a chain replaces the model form; an empty chain keeps it plus the start card', async () => {
  const original = api.llmRoute
  const chain: any = {
    connections: [{ id: 'conn-1', label: '默认', base_url: 'http://gateway.test/v1', model: 'route' }],
    keys: [{ id: 'k1', connection_id: 'conn-1', label: '主号', hint: '····1111' }],
    run: {}, managed: false, current: { key_id: 'k1', configured: true },
  }
  try {
    api.llmRoute = async () => ({ ...chain, keys: [] })
    await mountSettings()
    assert.ok(renderer!.root.findAllByProps({ 'aria-label': '模型名称' }).length > 0)
    assert.ok(renderer!.root.findAllByProps({ 'data-testid': 'route-chain-start' }).length > 0)
    await act(async () => { renderer!.unmount(); renderer = undefined })

    api.llmRoute = async () => chain
    await mountSettings()
    assert.equal(renderer!.root.findAllByProps({ 'aria-label': '模型名称' }).length, 0,
      'the chain owns model fields; the old form must not be reachable')
    assert.ok(renderer!.root.findAllByProps({ 'data-testid': 'route-chain-current' }).length > 0)
  } finally {
    api.llmRoute = original
  }
})
