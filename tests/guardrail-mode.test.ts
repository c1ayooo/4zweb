// The guardrail card's live switch (28 号工单 07): one button toggling
// 全部转人工 / 切回自动, one status line answering the standing mode — and a
// click's per-node answer, where "no rejection reported" must be worded as
// such instead of reading as a confirmed binding.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { createTestServer } from './helpers/vite.ts'
import type { GuardrailModeResult, SettingsView } from '../src/lib/types.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let GuardrailPolicyCard: React.ComponentType<any>
let api: any
let renderer: ReactTestRenderer | undefined

if (typeof (globalThis as any).HTMLFormElement === 'undefined') {
  (globalThis as any).HTMLFormElement = class HTMLFormElement {}
}

function settingsView(mode: string): SettingsView {
  return {
    base_url: 'http://gw/v1', model: 'm', provider: 'openai', api_key_set: true, configured: true,
    path: 'x', context_window: 0, max_tokens: 0,
    guardrail: {
      configured: true, provider: 'llm', mode, on_error: 'review', shadow: false,
      scope: [], llm: { configured: false },
    },
    jev: { configured: false },
  }
}

function asyncState(data: SettingsView): any {
  return {
    data, error: undefined, loading: false, refreshing: false, updatedAt: Date.now(),
    reload() {}, setData() {}, revalidate() {},
  }
}

after(async () => {
  await act(async () => { renderer?.unmount() })
  await server?.close()
})

async function mount(mode: string) {
  if (!server) {
    server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
    GuardrailPolicyCard = (await server.ssrLoadModule('/src/components/GuardrailPolicyCard.tsx')).GuardrailPolicyCard
    api = (await server.ssrLoadModule('/src/lib/api.ts')).api
  }
  const data = settingsView(mode)
  await act(async () => {
    renderer?.unmount()
    renderer = create(React.createElement(GuardrailPolicyCard, {
      guardrail: data.guardrail, jev: data.jev, settings: asyncState(data),
    }))
  })
  return JSON.stringify(renderer!.toJSON())
}

async function clickSwitch() {
  const labels = ['全部转人工', '切回自动']
  const button = labels
    .flatMap(label => renderer!.root.findAllByProps({ 'aria-label': label }))
    .find((n) => typeof n.props.onClick === 'function')
  assert.ok(button, 'switch button missing')
  await act(async () => { button.props.onClick(); await Promise.resolve() })
  return JSON.stringify(renderer!.toJSON())
}

function switchGuardrailMode(result: GuardrailModeResult) {
  const calls: string[] = []
  api.switchGuardrailMode = async (mode: string) => { calls.push(mode); return result }
  return calls
}

test('auto shows 全部转人工 and sends safe; the answer summarizes the nodes', async () => {
  await mount('auto')
  const calls = switchGuardrailMode({
    mode: 'safe', previous_mode: 'auto', applied: 'online',
    nodes: [
      { agent: 'a', name: 'local', state: 'applied', evidence: 'reject-window', detail: '窗口内未报告拒绝（引擎不为模式切换回报回执）' },
      { agent: 'b', name: 'tunnel-1', state: 'rejected', evidence: 'node-error', detail: 'invalid fence mode' },
      { agent: 'c', name: 'remote-2', state: 'unconfirmed', evidence: 'not-online', detail: '确认窗口内掉线，无法确认' },
    ],
  })
  assert.ok(JSON.stringify(renderer!.toJSON()).includes('全部转人工'), 'the auto state offers the switch to human review')
  const text = await clickSwitch()
  assert.deepEqual(calls, ['safe'], 'the switch targets safe')
  assert.ok(text.includes('1 个节点已生效'), text)
  assert.ok(text.includes('tunnel-1 未生效：invalid fence mode'), text)
  assert.ok(text.includes('remote-2 未确认'), text)
  // The honest absence wording must survive the summary — never a plain
  // "已确认" for a quiet window.
  assert.ok(text.includes('已切换为 safe'), text)
})

test('safe shows 切回自动 and sends auto', async () => {
  await mount('safe')
  const calls = switchGuardrailMode({ mode: 'auto', previous_mode: 'safe', applied: 'online', nodes: [] })
  assert.ok(JSON.stringify(renderer!.toJSON()).includes('切回自动'), 'the safe state offers switching back')
  const text = await clickSwitch()
  assert.deepEqual(calls, ['auto'])
  assert.ok(text.includes('Hub 没有已连接的节点'), text)
})

test('a hostless answer reports saved with the server note', async () => {
  await mount('auto')
  switchGuardrailMode({ mode: 'safe', previous_mode: 'auto', applied: 'saved', note: '配置已保存；本机没有运行中的宿主，下次启动时生效' })
  const text = await clickSwitch()
  assert.ok(text.includes('下次启动时生效'), text)
})

test('clicking the standing mode is answered as no-op', async () => {
  await mount('safe')
  const calls = switchGuardrailMode({ mode: 'safe', previous_mode: 'safe', applied: 'current', nodes: [] })
  // The card shows 切回自动 for safe; the stub still answers current — the
  // status must say nothing was switched.
  const text = await clickSwitch()
  assert.deepEqual(calls, ['auto'])
  assert.ok(text.includes('没有切换'), text)
})
