import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { createTestServer } from './helpers/vite.ts'
import { isReflexToolRow, groupRunEvents, runEventMetrics } from '../src/lib/run-events.ts'
import { parseJevRows } from '../src/lib/run-jev.ts'
import type { Event } from '../src/lib/types.ts'

// 夹具形状与后端 internal/aopexec/jev.go 的 journal 行一致。

const jevTakeover: Event = {
  kind: 'jev_takeover', at: '2026-11-30T09:00:01Z', jev_reflex_id: 'reflex-9',
  text: 'JEV 接管：reflex reflex-9',
}

test('takeover, handoff and library rows parse into the section view', () => {
  const view = parseJevRows([
    jevTakeover,
    { kind: 'jev_handoff', at: '', jev_reason: '参数缺失', jev_code: 'defer', text: 'JEV 交回：参数缺失（defer）' },
    { kind: 'jev_library_change', at: '', jev_state: 'reflex_published', jev_reason: '验证通过', jev_reflex_id: 'reflex-9', jev_background: true },
    { kind: 'tool_result', at: '', ok: true },
  ])
  assert.ok(view)
  assert.deepEqual(view.takeovers.map((row) => row.reflexID), ['reflex-9'])
  assert.deepEqual(view.handoffs[0], { index: 1, reason: '参数缺失', code: 'defer' })
  assert.deepEqual(view.library[0], { index: 2, state: 'reflex_published', reason: '验证通过', background: true })
})

test('a run without jev rows parses to null, and missing ids stay missing', () => {
  assert.equal(parseJevRows([{ kind: 'tool_call', at: '' }, { kind: 'turn_started', at: '' }]), null)
  assert.equal(parseJevRows([]), null)
  const view = parseJevRows([jevTakeover, { kind: 'jev_handoff', at: '', text: 'JEV 交回' }])!
  assert.equal(view.handoffs[0].reason, '')
  assert.equal(view.handoffs[0].code, '')
})

test('reflex tool rows are exactly the tool rows the Reflex executed', () => {
  assert.equal(isReflexToolRow({ kind: 'tool_call', emitter: 'jev', at: '' }), true)
  assert.equal(isReflexToolRow({ kind: 'tool_result', emitter: 'jev', at: '', ok: false }), true)
  // 同一 kind 而没有 jev emitter 的是模型自己的调用。
  assert.equal(isReflexToolRow({ kind: 'tool_call', at: '' }), false)
  assert.equal(isReflexToolRow({ kind: 'tool_result', emitter: 'guardrail', at: '' }), false)
  assert.equal(isReflexToolRow({ kind: 'jev_takeover', emitter: 'jev', at: '' }), false)
})

test('reflex dispatch/result pair by call id like core tool rows', () => {
  const events: Event[] = [
    { kind: 'tool_call', at: '2026-11-30T09:00:01Z', tool: 'bash', call_id: 'c-jev', emitter: 'jev' },
    { kind: 'tool_result', at: '2026-11-30T09:00:02Z', tool: 'bash', call_id: 'c-jev', ok: false, emitter: 'jev' },
  ]
  const groups = groupRunEvents(events)
  assert.equal(groups.length, 1)
  assert.deepEqual(groups[0].indices, [0, 1])
  assert.ok(groups[0].call)
  assert.ok(groups[0].result)
  // 失败的 Reflex 结果计入工具失败，与模型驱动的调用同口径。
  assert.equal(runEventMetrics(events).failures, 1)
})

test('RenderSection: takeover, handoff and library status are visible; plain runs render nothing', async () => {
  const server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  let renderer: ReactTestRenderer | undefined
  try {
    const { RunJevTakeover } = await server.ssrLoadModule('/src/components/RunJevTakeover.tsx')
    const events: Event[] = [
      { kind: 'turn_started', at: '2026-11-30T09:00:00Z' },
      jevTakeover,
      { kind: 'tool_call', at: '2026-11-30T09:00:02Z', tool: 'bash', call_id: 'c-jev', emitter: 'jev' },
      { kind: 'jev_handoff', at: '2026-11-30T09:00:03Z', jev_reason: '预算用尽', jev_code: 'defer', text: 'JEV 交回：预算用尽（defer）' },
      { kind: 'jev_library_change', at: '2026-11-30T09:00:04Z', jev_state: 'compiling', jev_background: true },
      { kind: 'jev_library_change', at: '2026-11-30T09:00:05Z', jev_state: 'some_future_state' },
    ]
    await act(async () => {
      renderer = create(React.createElement(RunJevTakeover, { events }))
    })
    const text = JSON.stringify(renderer!.toJSON())
    assert.ok(text.includes('JEV 接管'), text)
    assert.ok(text.includes('reflex-9'), text)
    assert.ok(text.includes('由 JEV 的 Reflex 执行'), text)
    assert.ok(text.includes('交回主模型'), text)
    assert.ok(text.includes('预算用尽'), text)
    assert.ok(text.includes('defer'), text)
    // 与后台学习面板同一套 zh-CN 状态标签，原文留在 title 里。
    assert.ok(text.includes('编译中'), text)
    assert.ok(text.includes('compiling'), 'the raw state stays reachable as the title')
    // 未知状态仍原样显示，不猜标签。
    assert.ok(text.includes('some_future_state'), text)
    assert.ok(text.includes('后台'), text)
    await act(async () => { renderer!.unmount() })

    // 普通 run 的事件流不出现这一段。
    await act(async () => {
      renderer = create(React.createElement(RunJevTakeover, { events: [{ kind: 'tool_call', at: '', tool: 'bash' }] }))
    })
    assert.equal(renderer!.toJSON(), null)
  } finally {
    await act(async () => { renderer?.unmount() })
    await server.close()
  }
})

after(() => { /* node --test bookkeeping */ })
