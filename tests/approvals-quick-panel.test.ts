// 态势页审批快捷面板的内容（不经 Radix Portal，直接喂文档渲染）：
//   - 有待批：两个队列的行、行内批准/拒绝、「还有 N 条」跳审批页；
//   - 无待批：没有数字，两行各说各的空态；
//   - 读取失败：如实显示失败与重试，不当成空队列；
//   - 守门未启用（unavailable）：工具审批给原因、徽标只算资产那一项；
//   - 谁来判：一行状态 + 切模式按钮（面板里没有 provider 选择）；
//   - JEV：无凭据置灰并说明原因。
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { act, create } from 'react-test-renderer'
import { createTestServer } from './helpers/vite.ts'
import { installFormElementShim } from './helpers/dom.ts'

installFormElementShim()
import type { SettingsView } from '../src/lib/types.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let ApprovalsQuickPanel: React.ComponentType<any>
let ConfirmProvider: React.ComponentType<any>

function settingsView(over: Partial<SettingsView> = {}): SettingsView {
  return {
    base_url: 'http://gw/v1', model: 'm', provider: 'openai', api_key_set: true, configured: true,
    path: 'x', context_window: 0, max_tokens: 0,
    guardrail: {
      configured: true, provider: 'llm', mode: 'auto', on_error: 'review', shadow: false,
      scope: [], llm: { configured: false }, jev_configured: false,
    },
    jev: { configured: false, mode: 'off', learning: 'auto' },
    ...over,
  }
}

function asyncState(data: SettingsView | undefined): any {
  return {
    data, error: data ? undefined : '读取失败', loading: !data, refreshing: false, updatedAt: Date.now(),
    reload() {}, setData() {}, revalidate() {},
  }
}

function pendingItem(over: Record<string, unknown> = {}) {
  return {
    session_id: 'sess-abcdef1234567890',
    operation_id: 'op_1',
    tool: 'shell.exec',
    arguments: { command: 'id' },
    ...over,
  }
}

function fenceRow(over: Record<string, unknown> = {}) {
  return { id: `as_${Math.random().toString(36).slice(2, 8)}`, kind: 'domain', key: 'new.example', fence: 'pending', ...over }
}

function renderPanel(props: Record<string, unknown>): string {
  // useConfirm（面板的资产拒绝确认）需要应用根上的 provider，与壳的挂法一致；
  // onRetry 与真实挂载一致（入口组件总是传两个轮询的 reload）。
  return renderToStaticMarkup(
    React.createElement(ConfirmProvider, null, React.createElement(ApprovalsQuickPanel, {
      settings: asyncState(settingsView()),
      fenceRows: [],
      onRetry: () => {},
      ...props,
    })),
  )
}

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  const module = await server.ssrLoadModule('/src/components/ApprovalsQuickEntry.tsx')
  ApprovalsQuickPanel = module.ApprovalsQuickPanel
  const ui = await server.ssrLoadModule('/packages/ui/src/confirm-dialog.tsx')
  ConfirmProvider = ui.ConfirmProvider
})

after(async () => {
  await server?.close()
})

test('pending rows from both queues render with inline decisions and the remainder jump', () => {
  const html = renderPanel({
    guardrail: {
      state: 'available', checked_at: '2026-11-30T00:00:00Z', attempts: 1, count: 2,
      pending: [pendingItem({}), pendingItem({ operation_id: 'op_2', tool: 'bash' })],
    },
    fenceRows: [fenceRow(), fenceRow({ key: '10.0.0.9', kind: 'host' }), fenceRow({ key: 'other.example' }), fenceRow({ key: 'fourth.example' })],
  })
  assert.match(html, /data-testid="approvals-quick-panel"/)
  // 两个队列的状态行都在。
  assert.match(html, /工具审批/)
  assert.match(html, /2 项待审批/)
  assert.match(html, /4 台待审/)
  // 行内决策与既有确认组件同源：工具行是「批准…/拒绝…」（二次确认在
  // GuardrailResolveDialog），资产行是「批准/拒绝」（拒绝走 useConfirm）。
  assert.match(html, /shell\.exec/)
  assert.match(html, /new\.example/)
  assert.match(html, /批准…/)
  assert.match(html, /拒绝…/)
  // 第四条资产收敛成「还有 N 条」，指向审批页。
  assert.match(html, /还有 1 条…/)
  assert.match(html, /打开审批页/)
  // 面板没有 provider 选择：谁来判只有状态与切模式按钮。
  assert.match(html, /谁来判/)
  assert.match(html, /当前：auto（机器裁决生效）/)
  assert.ok(!html.includes('守门裁判来源'), 'the popover must not carry the restart-class provider select')
})

test('nothing waiting renders two honest empty lines and no remainder jumps', () => {
  const html = renderPanel({
    guardrail: { state: 'available', checked_at: '2026-11-30T00:00:00Z', attempts: 1, count: 0, pending: [] },
    fenceRows: [],
  })
  assert.match(html, /已查询，暂无待审批/)
  assert.match(html, /没有范围外待审的资产/)
  assert.ok(!html.includes('还有'), 'no remainder line when every queue is empty')
})

test('a failed read is an alarm state with retry, never an empty queue', () => {
  const html = renderPanel({
    guardrail: undefined,
    guardrailError: '宿主不可达',
    fenceRows: [fenceRow()],
  })
  assert.match(html, /读取失败/)
  assert.match(html, /宿主不可达/)
  assert.match(html, /重试/)
  // 资产队列读到了：照常列出，不因为另一路失败而消失。
  assert.match(html, /new\.example/)
})

test('an unavailable guardrail names the reason instead of counting as zero', () => {
  const html = renderPanel({
    guardrail: { state: 'unavailable', reason: '未启用 guardrail/JEV', checked_at: '2026-11-30T00:00:00Z', attempts: 1, count: 0, pending: [] },
    fenceRows: [fenceRow()],
  })
  // 工具审批给不可用的原因（配置状态，不是空结果）。
  assert.match(html, /不可用/)
  assert.match(html, /未启用 guardrail\/JEV/)
  // 资产队列照常。
  assert.match(html, /1 台待审/)
})

test('the JEV switches grey out without credentials and say why', () => {
  const html = renderPanel({ settings: asyncState(settingsView()) })
  assert.match(html, /data-testid="quick-jev"/)
  assert.match(html, /disabled/)
  assert.match(html, /没有 JEV 凭据，接管与学习开关不可用/)
})

// ---- 页头按钮：徽标的真渲染（stub fetch，过 usePoll/useLoad 的挂载路径） ----

const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
const oldDoc = (globalThis as any).document

function installHeaderShims(): void {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      location: { pathname: '/p/p-fix/', search: '', hash: '' },
      setInterval: () => 0,
      clearInterval: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
    },
  })
  // usePoll 只读 visibilityState 并挂 visibilitychange；隐藏即可不排下一轮。
  ;(globalThis as any).document = { visibilityState: 'hidden', addEventListener: () => {}, removeEventListener: () => {} }
}

function restoreHeaderShims(): void {
  if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow)
  else Reflect.deleteProperty(globalThis, 'window')
  if (oldDoc !== undefined) (globalThis as any).document = oldDoc
  else Reflect.deleteProperty(globalThis, 'document')
}

async function renderHeader(fetchStub: (url: string) => Response | Promise<Response>): Promise<string> {
  const module = await server.ssrLoadModule('/src/components/ApprovalsQuickEntry.tsx')
  const ApprovalsQuickEntry = module.ApprovalsQuickEntry
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async (url: any) => fetchStub(String(url))) as typeof fetch
  let renderer: ReturnType<typeof create> | undefined
  try {
    await act(async () => {
      renderer = create(
        React.createElement(ConfirmProvider, null, React.createElement(ApprovalsQuickEntry, { onOpenPage: () => {} })),
      )
    })
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    return JSON.stringify(renderer!.toJSON())
  } finally {
    globalThis.fetch = originalFetch
    await act(async () => { renderer?.unmount() })
  }
}

test('the header badge counts both queues once they answered', async () => {
  installHeaderShims()
  try {
    const html = await renderHeader((url) => {
      if (url.includes('/api/guardrail/pending')) {
        return Response.json({ state: 'available', checked_at: 't', attempts: 1, count: 2, pending: [pendingItem({}), pendingItem({ operation_id: 'op_2' })] })
      }
      if (url.includes('/api/fence-pending')) return Response.json({ pending: [fenceRow(), fenceRow(), fenceRow()], count: 3 })
      if (url.includes('/api/settings')) return Response.json(settingsView())
      return Response.json({})
    })
    assert.match(html, /审批/)
    assert.ok(html.includes('"5"'), `badge should show 2 + 3 = 5, got: ${html.slice(0, 400)}`)
  } finally {
    restoreHeaderShims()
  }
})

test('an unavailable guardrail does not turn the badge into !; the count stays the fence term', async () => {
  installHeaderShims()
  try {
    const html = await renderHeader((url) => {
      if (url.includes('/api/guardrail/pending')) {
        return Response.json({ state: 'unavailable', reason: '未启用 guardrail/JEV', checked_at: 't', attempts: 1, count: 0, pending: [] })
      }
      if (url.includes('/api/fence-pending')) return Response.json({ pending: [fenceRow(), fenceRow()], count: 2 })
      if (url.includes('/api/settings')) return Response.json(settingsView())
      return Response.json({})
    })
    // 守门未启用是配置状态：徽标只算资产那一项（2），不显「!」，悬浮说明口径。
    assert.ok(html.includes('"2"'), `badge should show the fence-only count 2, got: ${html.slice(0, 400)}`)
    assert.match(html, /工具审批未启用，计数只含待审资产/)
  } finally {
    restoreHeaderShims()
  }
})

test('a queue that has not answered keeps the badge quiet', () => {
  const html = renderPanel({
    guardrail: undefined,
    guardrailError: '',
    fenceRows: undefined,
    fenceError: '',
  })
  // 未读 = 读取中：不显示「!」，也不把空态当结论（两个队列各一个读取中）。
  assert.ok((html.match(/读取中…/g) ?? []).length >= 2, html)
  assert.ok(!html.includes('读取失败'), 'unread must not be labelled failed')
})
