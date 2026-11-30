// 裁判决策编辑器的 compact 变体（审批页格一）：
//   - 保存是重启类改动：确认框必须先出现、写明「宿主重启 + 在跑 run 中断」，
//     取消就不发请求，确认才发；
//   - jev / hybrid 在没有 JEV 凭据时置灰并说明原因；
//   - full 变体（设置页）保持原有直发行为，不引入确认框。
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { createTestServer } from './helpers/vite.ts'
import { guardrailRestartConfirm } from '../src/lib/approvals-hub.ts'
import type { SettingsGuardrailSummary, SettingsView } from '../src/lib/types.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let GuardrailJudgeEditor: React.ComponentType<any>
let api: any
let renderer: ReactTestRenderer | undefined

if (typeof (globalThis as any).HTMLFormElement === 'undefined') {
  (globalThis as any).HTMLFormElement = class HTMLFormElement {}
}

function guardrail(over: Partial<SettingsGuardrailSummary> = {}): SettingsGuardrailSummary {
  return {
    configured: true, provider: 'none', mode: 'auto', on_error: 'review', shadow: false,
    scope: [], llm: { configured: false }, jev_configured: false,
    ...over,
  }
}

function asyncState(data?: SettingsView): any {
  return {
    data: data ?? { base_url: 'http://gw/v1', model: 'm', path: 'x', context_window: 0, max_tokens: 0 } as SettingsView,
    error: undefined, loading: false, refreshing: false, updatedAt: Date.now(),
    reload() {}, setData() {}, revalidate() {},
  }
}

after(async () => {
  await act(async () => { renderer?.unmount() })
  await server?.close()
})

async function mount(props: Record<string, unknown>) {
  if (!server) {
    server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
    GuardrailJudgeEditor = (await server.ssrLoadModule('/src/components/GuardrailJudgeControls.tsx')).GuardrailJudgeEditor
    api = (await server.ssrLoadModule('/src/lib/api.ts')).api
  }
  await act(async () => {
    renderer?.unmount()
    renderer = create(React.createElement(GuardrailJudgeEditor, { guardrail: guardrail(), settings: asyncState(), ...props }))
  })
}

function selectNode() {
  const node = renderer!.root.findAllByProps({ 'aria-label': '守门裁判来源' })
    .find((n) => typeof n.props.onChange === 'function')
  assert.ok(node, 'provider select missing')
  return node
}

async function clickSave() {
  const button = renderer!.root.findAllByProps({ 'aria-label': '保存守门决策' })
    .find((n) => typeof n.props.onClick === 'function')
  assert.ok(button, 'save button missing')
  await act(async () => { button.props.onClick(); await Promise.resolve() })
}

test('the compact save asks first and names the restart consequence; cancel sends nothing', async () => {
  await mount({ compact: true, confirmRestart: async () => false })
  const calls: any[] = []
  api.saveSettings = async (body: any) => { calls.push(body); return { guardrail: guardrail({ provider: 'llm' }) } }
  await act(async () => { selectNode().props.onChange({ target: { value: 'llm' } }) })
  await clickSave()
  assert.equal(calls.length, 0, 'a cancelled confirm must not reach the wire')

  // The wording is the one pinned constant: the consequence, not a footnote.
  assert.match(guardrailRestartConfirm.title, /保存裁判决策并重启宿主/)
  assert.match(guardrailRestartConfirm.description, /宿主会立即按新配置重启/)
  assert.match(guardrailRestartConfirm.description, /在跑的 run 会中断/)
})

test('a confirmed compact save sends the decision with unchanged fields carried along', async () => {
  let asked: any = null
  await mount({
    compact: true,
    confirmRestart: async (opts: any) => { asked = opts; return true },
  })
  const calls: any[] = []
  api.saveSettings = async (body: any) => { calls.push(body); return { guardrail: guardrail({ provider: 'llm' }) } }
  await act(async () => { selectNode().props.onChange({ target: { value: 'llm' } }) })
  await clickSave()
  assert.ok(asked, 'the confirm must have been consulted')
  assert.equal(calls.length, 1)
  const write = calls[0].guardrail_decision_write
  assert.equal(write.provider, 'llm')
  // 只改 provider：mode/on_error/shadow 照当前值随行，未列字段由服务端保留。
  assert.equal(write.mode, 'auto')
  assert.equal(write.on_error, 'review')
  assert.equal(write.shadow, false)
})

test('the settings-page editor keeps its direct save without a confirm', async () => {
  await mount({}) // full variant, no confirmRestart
  const calls: any[] = []
  api.saveSettings = async (body: any) => { calls.push(body); return { guardrail: guardrail({ provider: 'llm' }) } }
  await act(async () => { selectNode().props.onChange({ target: { value: 'llm' } }) })
  await clickSave()
  assert.equal(calls.length, 1, 'the full editor saves directly, exactly as before')
})

test('jev / hybrid grey out without credentials and re-enable with them', async () => {
  const without = await (async () => {
    await mount({ compact: true, confirmRestart: async () => true })
    return JSON.stringify(renderer!.toJSON())
  })()
  assert.match(without, /（无 JEV 凭据）/)
  const options = renderer!.root.findAll((n) => n.type === 'option')
  const disabled = Object.fromEntries(options.map((o) => [o.props.value, Boolean(o.props.disabled)]))
  assert.equal(disabled.jev, true)
  assert.equal(disabled.hybrid, true)
  assert.equal(disabled.llm, false)

  await mount({
    compact: true,
    confirmRestart: async () => true,
    guardrail: guardrail({ jev_configured: true }),
  })
  const enabled = Object.fromEntries(
    renderer!.root.findAll((n) => n.type === 'option').map((o) => [o.props.value, Boolean(o.props.disabled)]),
  )
  assert.equal(enabled.jev, false)
  assert.equal(enabled.hybrid, false)

  // 字段缺席（旧宿主没有投影）是未知，不是缺失：不能把有凭据的部署锁死。
  await mount({
    compact: true,
    confirmRestart: async () => true,
    guardrail: guardrail({ jev_configured: undefined }),
  })
  const unknown = Object.fromEntries(
    renderer!.root.findAll((n) => n.type === 'option').map((o) => [o.props.value, Boolean(o.props.disabled)]),
  )
  assert.equal(unknown.jev, false)
  assert.equal(unknown.hybrid, false)
})
