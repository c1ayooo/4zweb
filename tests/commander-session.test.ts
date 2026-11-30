// The commander session card, actually rendered: the health text passes
// through verbatim, a running round disables the compact button with the
// reason, and the finished compaction reads as tokens with the honest
// unknown — never a silent zero.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let CommanderSessionCard: React.ComponentType<any>
let compactResultLine: (view: any) => string
let compactBusyLabel: (phase: string) => string

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  const mod = await server.ssrLoadModule('/src/components/CommanderSession.tsx')
  CommanderSessionCard = mod.CommanderSessionCard
  compactResultLine = mod.compactResultLine
  compactBusyLabel = mod.compactBusyLabel
})

after(async () => {
  await server?.close()
})

const HEALTH = { state: 'connected', output: 'Provider: openai\nModel: test-model\nContext: 62% used', session_id: 'sess-x', busy: false }

test('the health text renders verbatim with the session id', () => {
  const html = renderToStaticMarkup(
    React.createElement(CommanderSessionCard, {
      view: HEALTH,
      phase: 'idle',
      onCompact: () => {},
      onReload: () => {},
    }),
  )
  assert.ok(html.includes('Context: 62% used'), 'the engine status passes through')
  assert.ok(html.includes('sess-x'), 'the session id is named')
  assert.ok(html.includes('压缩会话'), 'the compact button is there')
  assert.ok(!html.includes('等它收口再压缩'), 'an idle healthy session enables compaction')
})

test('a running round disables compaction and says why', () => {
  const html = renderToStaticMarkup(
    React.createElement(CommanderSessionCard, {
      view: { ...HEALTH, busy: true },
      phase: 'idle',
      onCompact: () => {},
      onReload: () => {},
    }),
  )
  assert.ok(html.includes('有轮次在跑'), 'the busy state is visible')
  assert.ok(html.includes('disabled'), 'the button is held while a run is in flight')
  assert.ok(html.includes('等它收口再压缩'), 'the reason is the title')
})

test('the engine refusal names the unlock path', () => {
  const html = renderToStaticMarkup(
    React.createElement(CommanderSessionCard, {
      view: HEALTH,
      phase: 'idle',
      result: { error: '引擎拒绝：宿主拒绝命令：task is running — use /stop first。确认后带 unlock 重试', unlockable: true },
      onCompact: () => {},
      onReload: () => {},
    }),
  )
  assert.ok(html.includes('task is running'), "the engine's words pass through")
  assert.ok(html.includes('取消卡住的回合并压缩'), 'the unlock action is offered')
})

test('a finished compaction reads as tokens with the unknown usage', () => {
  const line = compactResultLine({
    text: 'Compacted: ~20000 -> ~8000 tokens (12 messages kept)',
    tokens_before: 20000,
    tokens_after: 8000,
    kept_messages: 12,
    usage_known: false,
    usage_reason: '压缩的摘要调用不带 usage 事件（引擎不为它上报），用量记未知，不记 0',
  })
  assert.ok(line.includes('~20000 → ~8000'), 'the accounting is the numbers')
  assert.ok(line.includes('用量记未知'), 'the unknown is stated, not filled')
  assert.ok(!line.includes('usage_known'), 'no internal field leaks')

  assert.equal(compactBusyLabel('compacting'), '压缩中…')
  assert.equal(compactBusyLabel('unlocking'), '取消卡住回合…')
})
