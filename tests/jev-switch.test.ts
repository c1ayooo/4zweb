// The JEV card's two switches: 接管 (jev.mode off/auto) and
// 学习 (jev.learning auto/frozen), saved online. Both are unavailable without
// credentials and say why; a push the engine refuses (an engine from before
// the online switch) is worded as a restart, never as an applied switch; and
// the card carries the one-line cost statement.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { createTestServer } from './helpers/vite.ts'
import { installFormElementShim } from './helpers/dom.ts'

installFormElementShim()
import type { JEVSwitchResult, SettingsView } from '../src/lib/types.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let GuardrailPolicyCard: React.ComponentType<any>
let api: any
let renderer: ReactTestRenderer | undefined

function settingsView(over: Partial<SettingsView> = {}): SettingsView {
  return {
    base_url: 'http://gw/v1', model: 'm', provider: 'openai', api_key_set: true, configured: true,
    path: 'x', context_window: 0, max_tokens: 0,
    guardrail: { configured: true, provider: 'hybrid', jev_configured: true },
    jev: { configured: true, base_url: 'https://relay.example/v1', model: 'judge-1', mode: 'off', learning: 'auto' },
    ...over,
  }
}

function asyncState(data: SettingsView): any {
  return {
    data, error: undefined, loading: false, refreshing: false, updatedAt: Date.now(),
    reload() {}, setData(next: SettingsView) { this.data = next }, revalidate() {},
  }
}

after(async () => {
  await act(async () => { renderer?.unmount() })
  await server?.close()
})

async function mount(data: SettingsView) {
  if (!server) {
    server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
    GuardrailPolicyCard = (await server.ssrLoadModule('/src/components/GuardrailPolicyCard.tsx')).GuardrailPolicyCard
    api = (await server.ssrLoadModule('/src/lib/api.ts')).api
  }
  await act(async () => {
    renderer?.unmount()
    renderer = create(React.createElement(GuardrailPolicyCard, {
      guardrail: data.guardrail, jev: data.jev, settings: asyncState(data),
    }))
  })
  return JSON.stringify(renderer!.toJSON())
}

function switchNode(label: string) {
  const node = renderer!.root.findAllByProps({ 'aria-label': label })
    .find((n) => typeof n.props.onCheckedChange === 'function')
  assert.ok(node, `${label} switch missing`)
  return node
}

async function toggle(label: string, next: boolean) {
  await act(async () => { switchNode(label).props.onCheckedChange(next); await Promise.resolve() })
  return JSON.stringify(renderer!.toJSON())
}

function stubSwitch(result: JEVSwitchResult) {
  const calls: Array<[string, string]> = []
  api.switchJEVSwitches = async (mode: string, learning: string) => {
    calls.push([mode, learning])
    return result
  }
  return calls
}

test('the card shows both switches, the standing values and the cost statement', async () => {
  const text = await mount(settingsView())
  assert.ok(text.includes('接管'), text)
  assert.ok(text.includes('学习'), text)
  assert.equal(switchNode('JEV 接管开关').props.checked, false)
  assert.equal(switchNode('JEV 学习开关').props.checked, true)
  assert.ok(text.includes('热接管通过不等于省钱，冷学习一次可能上百万 token'), text)
})

test('idle renders no status line: the switch rows already say the standing values', async () => {
  // 空闲状态行把开关行刚说的话用另一套词再说一遍，一信息两词表。
  // （守门模式切换器的「当前：」行是按钮旁的唯一现状出口，不在此列。）
  const text = await mount(settingsView())
  assert.ok(!text.includes('当前：接管'), `the idle JEV slot must stay empty: ${text}`)
})

test('a pending push shows 切换中…, and the answer replaces it', async () => {
  // 在线推送的确认窗口里只有开关变灰，二次点击会撞上旧状态，busy 要可读。
  await mount(settingsView())
  let release: ((result: JEVSwitchResult) => void) | undefined
  api.switchJEVSwitches = async () => new Promise<JEVSwitchResult>((resolve) => { release = resolve })
  await act(async () => { switchNode('JEV 接管开关').props.onCheckedChange(true); await Promise.resolve() })
  assert.ok(JSON.stringify(renderer!.toJSON()).includes('切换中…'), 'the busy state must be visible')
  await act(async () => { release!({ mode: 'auto', learning: 'auto', previous_mode: 'off', previous_learning: 'auto', applied: 'online', nodes: [] }) })
  const text = JSON.stringify(renderer!.toJSON())
  assert.ok(text.includes('已切换为 接管 自动 · 学习 自动'), text)
  assert.ok(!text.includes('切换中…'), 'the busy wording must not outlive the answer')
})

test('flipping takeover saves both switches and reports the online result', async () => {
  await mount(settingsView())
  const calls = stubSwitch({
    mode: 'auto', learning: 'auto', previous_mode: 'off', previous_learning: 'auto', applied: 'online',
    nodes: [{ agent: 'a', name: 'local', state: 'applied', evidence: 'reject-window', detail: '窗口内未报告拒绝（引擎不为开关切换回报回执）' }],
  })
  const text = await toggle('JEV 接管开关', true)
  assert.deepEqual(calls, [['auto', 'auto']], 'the takeover flip carries both standing values')
  // 与开关行同一套词：自动/关/冻结，不再是英文枚举。
  assert.ok(text.includes('已切换为 接管 自动 · 学习 自动'), text)
  assert.ok(!text.includes('接管 auto'), 'the result line must use the switch row vocabulary', )
  assert.ok(text.includes('1 个节点已生效'), text)
  assert.equal(switchNode('JEV 接管开关').props.checked, true)
})

test('flipping learning keeps takeover and sends frozen', async () => {
  await mount(settingsView())
  const calls = stubSwitch({
    mode: 'off', learning: 'frozen', previous_mode: 'off', previous_learning: 'auto', applied: 'online', nodes: [],
  })
  const text = await toggle('JEV 学习开关', false)
  assert.deepEqual(calls, [['off', 'frozen']])
  assert.ok(text.includes('已切换为 接管 关 · 学习 冻结'), text)
  assert.ok(text.includes('Hub 没有已连接的节点'), text)
})

test('without credentials both switches are disabled and say why', async () => {
  await mount(settingsView({ jev: { configured: false } }))
  assert.equal(switchNode('JEV 接管开关').props.disabled, true)
  assert.equal(switchNode('JEV 学习开关').props.disabled, true)
  assert.ok(JSON.stringify(renderer!.toJSON()).includes('没有 JEV 凭据'), 'the reason must be visible')
})

test('without credentials a standing takeover can still be switched off', async () => {
  await mount(settingsView({ jev: { configured: false, mode: 'auto', learning: 'auto' } }))
  assert.equal(switchNode('JEV 接管开关').props.disabled, false, 'turning takeover off must stay reachable')
  assert.equal(switchNode('JEV 学习开关').props.disabled, true)
  assert.ok(JSON.stringify(renderer!.toJSON()).includes('可以切回关'), 'the card must say the off direction stays open')
  const calls = stubSwitch({
    mode: 'off', learning: 'auto', previous_mode: 'auto', previous_learning: 'auto', applied: 'online', nodes: [],
  })
  const text = await toggle('JEV 接管开关', false)
  assert.deepEqual(calls, [['off', 'auto']])
  assert.ok(text.includes('已切换为 接管 关 · 学习 自动'), text)
})

test('a refused push is worded as a restart, never as an applied switch', async () => {
  await mount(settingsView())
  stubSwitch({
    mode: 'auto', learning: 'auto', previous_mode: 'off', previous_learning: 'auto',
    applied: 'saved', error: '宿主拒绝热更新：unknown configuration field jev',
  })
  const text = await toggle('JEV 接管开关', true)
  assert.ok(text.includes('需要重启'), text)
  assert.ok(text.includes('unknown configuration field jev'), text)
})

test('a hostless answer keeps the saved wording', async () => {
  await mount(settingsView())
  stubSwitch({
    mode: 'auto', learning: 'auto', previous_mode: 'off', previous_learning: 'auto',
    applied: 'saved', note: '配置已保存；本机没有运行中的宿主，下次启动时生效',
  })
  const text = await toggle('JEV 接管开关', true)
  assert.ok(text.includes('下次启动时生效'), text)
})

test('clearing the JEV key is disabled while takeover runs', async () => {
  await mount(settingsView({ jev: { configured: true, base_url: 'https://relay.example/v1', mode: 'auto', learning: 'auto' } }))
  const clear = renderer!.root.findAllByProps({ 'aria-label': '清除 JEV 密钥' })
    .find((n) => typeof n.props.onClick === 'function')
  assert.ok(clear, 'clear button missing')
  assert.equal(clear!.props.disabled, true)
  assert.ok(JSON.stringify(renderer!.toJSON()).includes('接管开启时'), 'the card must say why the clear is disabled')
})

test('takeover on a budget below the task-book floor carries one Warning line', async () => {
  const text = await mount(settingsView({ jev: { configured: true, mode: 'auto', learning: 'auto' } }))
  assert.ok(text.includes('低于平台任务书地板'), text)
  const textWith = await mount(settingsView({
    jev: { configured: true, mode: 'auto', learning: 'auto', projection_bytes: 53248 },
  }))
  assert.ok(!textWith.includes('低于平台任务书地板'), textWith)
})

test('a first enable that carried the budget renders the restart note verbatim', async () => {
  await mount(settingsView())
  const note = '接管所需的投影预算随本次保存一并写入（重启类）：节点重建一次，在跑的回合会被中断；之后开与关都在线。'
  stubSwitch({
    mode: 'auto', learning: 'auto', previous_mode: 'off', previous_learning: 'auto',
    applied: 'restart', requires_restart: true, note,
  })
  const text = await toggle('JEV 接管开关', true)
  assert.ok(text.includes('节点重建一次'), text)
  assert.ok(text.includes('之后开与关都在线'), text)
})
