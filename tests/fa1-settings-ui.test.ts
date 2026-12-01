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
      setTimeout,
      clearTimeout,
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

// GET /api/llm-route 的空链形态：模型 tab 的记录表单在空链上渲染。
const emptyRoute = { connections: [] as unknown[], keys: [] as unknown[], run: {}, managed: false, current: { configured: false } }

async function mountSettings(saved: Record<string, unknown> = {}, route: Record<string, unknown> = emptyRoute) {
  const settings = { base_url: 'http://gateway.test/v1', model: 'route', provider: 'openai', api_key_set: true, configured: true, ...saved }
  api.settings = async () => settings
  api.llmRoute = async () => route
  api.projectIndex = async () => ({ projects: [] })
  api.runtimeSettings = async () => ({ auxiliary_concurrency: 1, max_auxiliary_concurrency: 8, reviews_disabled: false })
  await act(async () => { renderer = create(React.createElement(ConfirmProvider, null, React.createElement(SettingsPage))) })
  return settings
}

function button(label: string) {
  return renderer!.root.findAllByType('button').find((node) => node.children.some((child: unknown) => String(child).trim() === label))!
}

test('saving the extensions panel preserves an unsaved retention draft', async () => {
  const original = await mountSettings()
  api.saveSettings = async (patch: Record<string, unknown>) => ({ ...original, ...patch })
  const field = (label: string) => renderer!.root.findAllByProps({ 'aria-label': label }).find((node) => typeof node.type === 'string')!
  const draft = '{"local":{"command":"local-preview"}}'
  // Blank stored values are valid baselines. Refreshing settings after a save
  // used to treat them as unloaded and replace unsaved changes in other cards.
  await act(async () => {
    field('MCP 服务器 JSON').props.onChange({ target: { value: draft } })
    field('捕获保留上限（MiB）').props.onChange({ target: { value: '4096' } })
  })
  await act(async () => { await button('保存扩展工具').props.onClick() })
  // The MCP draft round-trips through the saved section (normalized by the
  // parser); the retention draft in the other card must survive untouched.
  assert.ok(field('MCP 服务器 JSON').props.value.includes('local-preview'))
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
  assert.equal(tabs().length, 5)
  assert.deepEqual(tabs().map((node: any) => node.props['aria-selected']), [true, false, false, false, false])
  assert.deepEqual(tabs().map((node: any) => node.props.tabIndex), [0, -1, -1, -1, -1])
  assert.equal(tabs()[0].props['aria-controls'], 'settings-panel-model')

  await act(async () => { list.props.onKeyDown({ key: 'ArrowRight', preventDefault() {} }) })
  assert.deepEqual(tabs().map((node: any) => node.props['aria-selected']), [false, true, false, false, false])
  assert.deepEqual(tabs().map((node: any) => node.props.tabIndex), [-1, 0, -1, -1, -1])
  assert.equal(renderer!.root.findByProps({ id: 'settings-panel-model' }).props.hidden, true)
  assert.equal(renderer!.root.findByProps({ id: 'settings-panel-extensions' }).props.hidden, false)

  await act(async () => { list.props.onKeyDown({ key: 'Home', preventDefault() {} }) })
  assert.deepEqual(tabs().map((node: any) => node.props['aria-selected']), [true, false, false, false, false])
})

test('settings cards live in the tab named after their function', async () => {
  // The optional cards render only when the server projects them, so the
  // grouping test supplies both and checks where they landed.
  await mountSettings({
    guardrail: { configured: true, provider: 'none', mode: 'auto', on_error: 'review', shadow: false, scope: [], llm: { configured: false } },
    jev: { configured: false },
    traffic_capture: { configured: true, capture_mode: 'relay', decrypt_https: false },
  })
  // 面板常驻 DOM（hidden 只摘出可达树）：卡片落在哪个 tabpanel 里，用祖先链判断。
  const insidePanel = (testID: string, panelID: string) => {
    const node = renderer!.root.findAllByProps({ 'data-testid': testID })[0]
    let cur = node?.parent
    while (cur) {
      if (cur.props?.id === panelID) return true
      cur = cur.parent
    }
    return false
  }
  // 项目设置已迁到项目工作区（/p/<id>/?view=settings），实例设置只剩五栏。
  for (const id of ['model', 'extensions', 'reviews', 'traffic', 'account']) {
    assert.ok(renderer!.root.findAllByProps({ id: `settings-panel-${id}` }).length > 0, `settings-panel-${id} exists`)
  }
  assert.equal(renderer!.root.findAllByProps({ id: 'settings-panel-projects' }).length, 0, 'the projects tab left the instance settings')
  assert.ok(insidePanel('guardrail-policy', 'settings-panel-reviews'), 'the guardrail card sits in 复核与护栏')
  assert.ok(insidePanel('traffic-capture', 'settings-panel-traffic'), 'the capture card sits in 流量捕获')
  assert.ok(insidePanel('traffic-retention', 'settings-panel-traffic'), 'the retention card sits in 流量捕获')
})

test('the three review cards share one row and the guardrail card stays full-width below', async () => {
  // 复核默认值 / 复核与报告并发 / 扫描器内建复核 三卡同一行（@3xl 两列、
  // @4xl 三列，沿用页面既有容器断点），等高由网格 stretch 承担；守门策略
  // 大卡不进这个网格，作为通栏块排在这行下面。
  await mountSettings({
    guardrail: { configured: true, provider: 'none', mode: 'auto', on_error: 'review', shadow: false, scope: [], llm: { configured: false } },
    jev: { configured: false },
    traffic_capture: { configured: true, capture_mode: 'relay', decrypt_https: false },
  })
  const rows = renderer!.root.findAll((node) => (
    typeof node.props.className === 'string' && node.props.className.includes('@4xl:grid-cols-3')
  ))
  assert.equal(rows.length, 1, 'exactly one three-column row grid in settings')
  const row = rows[0]
  const rowHas = (predicate: (node: any) => boolean) =>
    row.findAll(predicate).length > 0
  assert.ok(rowHas((n) => n.props?.id === 'review-default'), '复核默认值 is in the row')
  assert.ok(rowHas((n) => n.props?.['aria-label'] === '复核与报告并发'), '复核与报告并发 is in the row')
  assert.ok(rowHas((n) => n.props?.['aria-label'] === '扫描器内建复核'), '扫描器内建复核 is in the row')
  assert.match(row.props.className, /@3xl:grid-cols-2/, 'the two-column step survives below the three-column one')
  assert.ok(!row.props.className.includes('grid-cols-2 ') || row.props.className.indexOf('@4xl:grid-cols-3') > row.props.className.indexOf('@3xl:grid-cols-2'), 'three columns win at @4xl')
  // 守门策略卡不在这个网格里（通栏，排在这行下面）。
  const guardrail = renderer!.root.findAllByProps({ 'data-testid': 'guardrail-policy' })[0]
  assert.ok(guardrail, 'guardrail card rendered')
  let cur: any = guardrail.parent
  let insideRow = false
  while (cur) {
    if (cur === row) insideRow = true
    cur = cur.parent
  }
  assert.ok(!insideRow, 'the guardrail card must sit outside the three-column row grid')
})

test('the model record form carries autofill hygiene on address, model and key fields', async () => {
  await mountSettings()
  const baseURL = renderer!.root.findByProps({ 'aria-label': '接口地址' })
  assert.equal(baseURL.props.autoComplete, 'url')
  assert.equal(baseURL.props.inputMode, 'url')
  assert.equal(baseURL.props.spellCheck, false)
  assert.equal(renderer!.root.findByProps({ 'aria-label': '模型名称' }).props.autoComplete, 'off')
  const key = renderer!.root.findByProps({ 'aria-label': 'API Key' })
  assert.equal(key.props.type, 'password')
  assert.equal(key.props.autoComplete, 'off')
})

test('a failed connectivity check blocks saving the record and shows the reason', async () => {
  let checks = 0
  let routes: unknown[] = []
  api.checkModel = async () => { checks++; return { available: false, error: '网关拒绝：401' } }
  api.saveLlmRoute = async (body: unknown) => { routes.push(body); return { saved: true, managed: true } }
  await mountSettings()
  // 挂载本身不探测：校验只在点保存时发生。
  assert.equal(checks, 0)
  await act(async () => button('校验并保存').props.onClick())
  assert.equal(checks, 1)
  assert.equal(routes.length, 0, 'a failed probe must not reach the route API')
  assert.ok(JSON.stringify(renderer!.toJSON()).includes('网关拒绝：401'))
  // 探测通过后放行。
  api.checkModel = async () => ({ available: true, returned_model: 'route' })
  await act(async () => button('校验并保存').props.onClick())
  assert.equal(routes.length, 1)
  // Key 留空：第一条记录继承当前生效的 Key（写体不带 api_key）。
  assert.equal('api_key' in (routes[0] as any).keys[0], false)
})

test('an invalid model-number draft is caught before the request', async () => {
  let checks = 0
  let routes: any[] = []
  api.checkModel = async () => { checks++; return { available: true, returned_model: 'route' } }
  api.saveLlmRoute = async (body: any) => { routes.push(body); return { saved: true, managed: true } }
  await mountSettings()
  const field = () => renderer!.root.findByProps({ 'aria-label': '上下文窗口' })
  await act(async () => { field().props.onChange({ target: { value: 'abc' } }) })
  await act(async () => { await button('校验并保存').props.onClick() })
  assert.equal(checks, 0, 'the invalid draft must not even reach the probe')
  assert.equal(routes.length, 0, 'the invalid draft must not reach the route API')
  assert.ok(JSON.stringify(renderer!.toJSON()).includes('上下文窗口与输出上限必须是非负整数'))

  await act(async () => { field().props.onChange({ target: { value: '128000' } }) })
  await act(async () => { await button('校验并保存').props.onClick() })
  assert.equal(checks, 1)
  assert.equal(routes.length, 1)
  assert.equal(routes[0].connections[0].context_window, 128000)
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

// 模型记录的分支：链上还没有记录时渲染新建表单（预填自 GET /api/settings）；
// 一旦有记录，改为记录卡（模型字段改由 /api/llm-route 保存，不再出现可编辑
// 的「模型名称」）。
// 复现边界：keys 非空但可用号只有 1 个也必须替换——按链是否接管，不按可用数。
test('an empty chain shows the create form; a chain replaces it with record cards', async () => {
  const original = api.llmRoute
  const chain: any = {
    connections: [{ id: 'conn-1', label: '默认', base_url: 'http://gateway.test/v1', model: 'route' }],
    keys: [{ id: 'k1', connection_id: 'conn-1', label: '主号', hint: '····1111' }],
    run: {}, managed: false, current: { key_id: 'k1', configured: true },
  }
  try {
    api.llmRoute = async () => emptyRoute
    await mountSettings()
    assert.ok(renderer!.root.findAllByProps({ 'data-testid': 'record-form-create' }).length > 0)
    assert.equal(renderer!.root.findAllByProps({ 'data-testid': 'route-chain-current' }).length, 0)
    await act(async () => { renderer!.unmount(); renderer = undefined })

    api.llmRoute = async () => chain
    await mountSettings({}, chain)
    assert.equal(renderer!.root.findAllByProps({ 'data-testid': 'record-form-create' }).length, 0,
      'the chain owns model fields; the create form must not be reachable')
    assert.ok(renderer!.root.findAllByProps({ 'data-testid': 'route-chain-current' }).length > 0)
    assert.ok(renderer!.root.findAllByProps({ 'data-testid': 'route-record' }).length > 0)
    // 记录卡在编辑态之外没有可编辑的模型字段。
    assert.equal(renderer!.root.findAllByProps({ 'aria-label': '模型名称' }).length, 0)
  } finally {
    api.llmRoute = original
  }
})
