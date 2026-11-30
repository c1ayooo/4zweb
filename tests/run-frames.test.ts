// The model-request originals panel, actually rendered: the index rows carry
// direction/provider/size, a truncated index says so with the honest total,
// and an opened frame shows its truncation marker before its masked body.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let RunFramesPanel: React.ComponentType<any>
let RunFrameRow: React.ComponentType<any>
let RunFrameBodyView: React.ComponentType<any>
let frameDirectionLabel: (direction: string) => string

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  const mod = await server.ssrLoadModule('/src/components/RunFrames.tsx')
  RunFramesPanel = mod.RunFramesPanel
  RunFrameRow = mod.RunFrameRow
  RunFrameBodyView = mod.RunFrameBodyView
  frameDirectionLabel = mod.frameDirectionLabel
})

after(async () => {
  await server?.close()
})

test('direction labels stay readable', () => {
  assert.equal(frameDirectionLabel('request'), '请求')
  assert.equal(frameDirectionLabel('response'), '回复')
  assert.equal(frameDirectionLabel(''), '未知')
})

test('an unopened panel is the quiet hint, not a fetch', () => {
  const html = renderToStaticMarkup(React.createElement(RunFramesPanel, { runID: 'r_1' }))
  assert.ok(html.includes('模型请求原件'))
  assert.ok(html.includes('密钥已打码'), 'the hint says what the view is and what it does to keys')
  assert.ok(!html.includes('帧</span>'), 'no count badge before a read')
})

test('index rows carry direction, provider and size; the cap says what was cut', () => {
  const rows = [
    { index: 0, direction: 'request', provider: 'openai', bytes: 32100, at: '2026-11-30T08:00:00Z' },
    { index: 1, direction: 'response', provider: 'openai', bytes: 812 },
  ]
  const html = renderToStaticMarkup(
    React.createElement(
      'ul',
      null,
      rows.map((frame) =>
        React.createElement(RunFrameRow, { key: frame.index, frame, onOpen: () => {}, active: false }),
      ),
    ),
  )
  for (const text of ['请求', '回复', 'openai', '31K']) {
    assert.ok(html.includes(text), `missing ${text}`)
  }
  const body = renderToStaticMarkup(
    React.createElement(RunFrameBodyView, {
      body: '{"api_key":"***"}',
      truncated: true,
      reason: '帧超过单条上限 262144 字节',
      loading: false,
    }),
  )
  assert.ok(body.includes('帧超过单条上限'), 'the truncation reason is visible')
  assert.ok(body.includes('api_key') && body.includes('***'), 'the masked body renders as-is')
})
