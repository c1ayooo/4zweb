import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { createTestServer } from './helpers/vite.ts'
import {
  jevBackgroundCounts,
  jevBackgroundEmptyText,
  jevBackgroundNotes,
  jevLibraryRows,
  jevUsageRows,
} from '../src/lib/run-jev-background.ts'
import type { RunJevBackgroundResponse } from '../src/lib/types.ts'

const report: RunJevBackgroundResponse = {
  run_id: 'r_1',
  session_id: 'sess-1',
  usage: {
    judgment: { calls: 2, input: 60, output: 10, total: 70 },
    parameters: { calls: 0 },
    claims: { calls: 1, input: 14, output: 6, total: 20 },
    compile: { calls: 2, input: 300, output: 30, total: 330 },
    total: { calls: 5, input: 374, output: 46, total: 420 },
  },
  library: [
    { state: 'reflex_published', reason: '验证通过', reflex_id: 'reflex-9', at: '2026-11-30T10:00:00Z' },
    { state: 'retired', reason: '程序失败', reflex_id: 'reflex-8' },
  ],
  events_scanned: 120,
  background_events: 9,
  deduped: 1,
}

test('the four classes and their total carry reported numbers; absent ones stay —', () => {
  const rows = jevUsageRows(report.usage)
  assert.deepEqual(rows.map((row) => [row.label, row.total]), [
    ['判断', '70'],
    ['参数提取', '—'],
    ['Claim 生成', '20'],
    ['编译', '330'],
    ['合计', '420'],
  ])
  // A class with no calls in a fully read history is a measured zero, shown as
  // 调用 0 — never a token number.
  assert.match(rows[1].detail, /调用 0/)
  assert.match(rows[3].detail, /调用 2/)
  assert.match(rows[3].detail, /入 300/)
})

test('missing usage is named, never hidden', () => {
  const rows = jevUsageRows({
    judgment: { calls: 1, missing: 1 },
    parameters: { calls: 0 },
    claims: { calls: 0 },
    compile: { calls: 0 },
    total: { calls: 1, missing: 1 },
  })
  assert.equal(rows[0].total, '—')
  assert.match(rows[0].detail, /缺 1/)
})

test('library rows keep the engine state verbatim with identifiers', () => {
  assert.deepEqual(jevLibraryRows(report.library), [
    { key: '0', state: 'reflex_published', stateLabel: 'Reflex 已发布', reflexID: 'reflex-9', reason: '验证通过', at: '2026-11-30 10:00:00' },
    { key: '1', state: 'retired', stateLabel: '已退役', reflexID: 'reflex-8', reason: '程序失败', at: '' },
  ])
})

test('counts, truncation and dedupe notes are honest', () => {
  assert.equal(jevBackgroundCounts(report), '会话历史 120 条 · 后台事件 9 · 去重 1')
  assert.deepEqual(jevBackgroundNotes(report), [])
  const notes = jevBackgroundNotes({
    ...report,
    truncated: true,
    unplaced: 2,
    skipped: 1,
    dedupe_note: '无法核对前台已记用量',
  })
  assert.ok(notes.some((line) => line.includes('只读到上限') && line.includes('下界')), notes.join('|'))
  assert.ok(notes.some((line) => line.includes('2 条') && line.includes('未计入')), notes.join('|'))
  assert.ok(notes.some((line) => line.includes('1 条') && line.includes('无法解码')), notes.join('|'))
  assert.ok(notes.some((line) => line.includes('无法核对前台已记用量')), notes.join('|'))
})

test('a fully read empty session says so; a capped read does not claim empty', () => {
  assert.match(jevBackgroundEmptyText({ ...report, background_events: 0, events_scanned: 40 }), /没有回合结束后的后台学习事件.*没有到达 Hub/s)
  assert.match(jevBackgroundEmptyText({ ...report, background_events: 0, events_scanned: 10000, truncated: true }), /不能当作完整为空/)
})

// ---- render ----------------------------------------------------------------

let server: Awaited<ReturnType<typeof createTestServer>>
let ReportView: React.ComponentType<any>
let renderer: ReactTestRenderer | undefined

after(async () => {
  await act(async () => { renderer?.unmount() })
  await server?.close()
})

async function render(props: Record<string, unknown>) {
  if (!server) {
    server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
    ReportView = (await server.ssrLoadModule('/src/components/RunJevBackground.tsx')).JevBackgroundReport
  }
  await act(async () => {
    if (renderer) renderer.unmount()
    renderer = create(React.createElement(ReportView, props))
  })
  return JSON.stringify(renderer!.toJSON())
}

test('RenderReport: the account shows classes, library states and counts', async () => {
  const text = await render({ report })
  for (const label of ['后台学习', '判断', '参数提取', 'Claim 生成', '编译', '合计', 'Reflex 已发布', 'reflex-9', '验证通过', '已退役', 'reflex-8', '会话历史 120 条']) {
    assert.ok(text.includes(label), `missing ${label}: ${text}`)
  }
  for (const value of ['70', '20', '330', '420']) {
    assert.ok(text.includes(`"${value}"`), `missing figure ${value}: ${text}`)
  }
  // 回合内的 JEV 行不在这个面板里：一句出处说明，避免把它读成前台用量。
  assert.ok(text.includes('只计回合结束后'), text)
})

test('RenderReport: an empty account and an unreachable host both say why', async () => {
  let text = await render({ report: { ...report, background_events: 0, events_scanned: 40, library: [], usage: report.usage } })
  assert.ok(text.includes('没有回合结束后的后台学习事件'), text)
  text = await render({ error: '读取后台学习事件失败：host read failed' })
  assert.ok(text.includes('host read failed'), text)
  assert.ok(text.includes('重试'), text)
})
