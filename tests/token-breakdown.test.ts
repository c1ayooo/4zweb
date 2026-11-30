import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { createTestServer } from './helpers/vite.ts'
import {
  usageBreakdownView,
  usageDetailText,
  usageNumber,
  usageSourcesText,
  usageText,
} from '../src/lib/usage-breakdown.ts'
import type { UsageBreakdown } from '../src/lib/types.ts'

// ---- pure rules: unknown is "—", a reported zero is "0" ----------------------

test('a missing number renders as — and a reported zero stays 0', () => {
  assert.equal(usageText(undefined), '—')
  assert.equal(usageText(0), '0')
  assert.equal(usageText(1234), '1,234')
  assert.equal(usageNumber(undefined, 'total'), undefined)
  // fmtInt(undefined) would print "0", so presence must be checked first.
  assert.equal(usageNumber({ total: undefined }, 'total'), undefined)
  assert.equal(usageNumber({ total: 0 }, 'total'), 0)
  assert.equal(usageDetailText(undefined), '')
  assert.equal(usageDetailText({ runs: 2, input: 1000, output: 200 }), 'runs 2 · 入 1,000 · 出 200')
  assert.equal(usageDetailText({ calls: 3, input: 10, output: 5 }), '调用 3 · 入 10 · 出 5')
})

test('the full breakdown maps commander / executor_total / combined / judge / all', () => {
  const breakdown: UsageBreakdown = {
    commander: { runs: 2, input: 1000, output: 200, total: 1200 },
    executor: { runs: 3, total: 2500 },
    support: { runs: 2, total: 900 },
    executor_total: { runs: 5, input: 3000, output: 400, total: 3400 },
    judge: {
      jev: { calls: 1, input: 100, output: 20, total: 120 },
      llm: { calls: 2, input: 60, output: 20, total: 80 },
      total: { calls: 3, input: 160, output: 40, total: 200 },
    },
    scan_intel: {
      verify: { calls: 2, input: 28, output: 14, total: 42 },
      sniper: { calls: 1, input: 4, output: 2, total: 6 },
      total: { calls: 3, input: 32, output: 16, total: 48 },
    },
    reflex: {
      judgment: { calls: 1, input: 10, output: 5, total: 15 },
      parameters: { calls: 1, input: 7, output: 3, total: 10 },
      claims: { calls: 1, input: 14, output: 6, total: 20 },
      compile: { calls: 2, input: 300, output: 30, total: 330 },
      total: { calls: 5, input: 331, output: 44, total: 375 },
    },
    combined: { runs: 7, input: 4000, output: 600, total: 4600 },
    all: { runs: 10, input: 4160, output: 640, total: 4800 },
  }
  const view = usageBreakdownView(breakdown)
  assert.deepEqual(view.main.map((entry) => [entry.label, entry.text]), [
    ['指挥官', '1,200'],
    // executor_total wins over executor: review/report runs are part of it.
    ['执行者（含复核·报告）', '3,400'],
    ['合计（指挥官+执行者）', '4,600'],
  ])
  assert.deepEqual(view.judge.map((entry) => [entry.label, entry.text]), [['JEV', '120'], ['LLM', '80']])
  assert.equal(view.judgeTotal.text, '200')
  // The scanner built-in workers are their own category, kept apart like the judges.
  assert.deepEqual(view.scanIntel.map((entry) => [entry.label, entry.text]), [['内建复核', '42'], ['指纹情报', '6']])
  assert.equal(view.scanIntelTotal.text, '48')
  // The Reflex classes are their own group: judgment / parameters / claims /
  // compile, summed into their own total, outside all (whose fixture value
  // 4,800 does not include the 375).
  assert.deepEqual(view.reflex.map((entry) => [entry.label, entry.text]), [['判断', '15'], ['参数提取', '10'], ['Claim 生成', '20'], ['编译', '330']])
  assert.equal(view.reflexTotal.text, '375')
  assert.equal(view.all.text, '4,800')
  assert.equal(view.anyData, true)
  assert.equal(view.note, '')
})

test('missing judge fields degrade to — and stay silent, and executor falls back', () => {
  const view = usageBreakdownView({ commander: { total: 1200 }, executor: { total: 800 }, combined: { total: 2000 } })
  assert.equal(view.judge[0].text, '—')
  assert.equal(view.judge[1].text, '—')
  assert.equal(view.judgeTotal.text, '—')
  // 没有 JEV 行的项目：Reflex 四类同样缺席，写 —，不显示 0。
  assert.deepEqual(view.reflex.map((entry) => entry.text), ['—', '—', '—', '—'])
  assert.equal(view.reflexTotal.text, '—')
  assert.equal(view.all.text, '—')
  assert.equal(view.main[1].text, '800')
  // 每个「—」已经在原位，散文不再把缺席名单枚举一遍；
  // 卡头常驻「不估算、不补零；未上报显示 —」，注脚不复读。
  assert.equal(view.note, '')
})

test('only-commander, all-zero and empty responses are all honest', () => {
  const onlyCommander = usageBreakdownView({ commander: { total: 42 } })
  assert.equal(onlyCommander.main[0].text, '42')
  assert.equal(onlyCommander.main[1].text, '—')
  assert.equal(onlyCommander.main[2].text, '—')
  assert.equal(onlyCommander.anyData, true)

  const zeroed: UsageBreakdown = {
    commander: { total: 0 },
    executor_total: { total: 0 },
    combined: { total: 0 },
    judge: { jev: { total: 0 }, llm: { total: 0 }, total: { total: 0 } },
    scan_intel: { verify: { total: 0 }, sniper: { total: 0 }, total: { total: 0 } },
    reflex: { judgment: { total: 0 }, parameters: { total: 0 }, claims: { total: 0 }, compile: { total: 0 }, total: { total: 0 } },
    all: { total: 0 },
  }
  const zero = usageBreakdownView(zeroed)
  assert.equal(zero.anyData, true, 'a reported zero is data, not absence')
  assert.ok([...zero.main, ...zero.judge, zero.judgeTotal, ...zero.scanIntel, zero.scanIntelTotal, ...zero.reflex, zero.reflexTotal, zero.all].every((entry) => entry.text === '0'))
  assert.equal(zero.note, '')

  const empty = usageBreakdownView(undefined)
  assert.equal(empty.anyData, false)
  assert.ok([...empty.main, ...empty.judge, empty.judgeTotal, ...empty.scanIntel, empty.scanIntelTotal, ...empty.reflex, empty.reflexTotal, empty.all].every((entry) => entry.text === '—'))
  assert.match(empty.note, /不估算、不补零/)

  const emptyObject = usageBreakdownView({})
  assert.equal(emptyObject.anyData, false)
  assert.match(emptyObject.note, /空分账/)
})

test('optional source availability notes render as a quiet line', () => {
  assert.equal(usageSourcesText(undefined), '')
  assert.equal(usageSourcesText({ journal: 'available', ledger: 'unavailable', nested: { x: 1 } }), 'journal=available · ledger=unavailable')
  assert.match(usageBreakdownView({ sources: { journal: 'available' } }).sources, /journal=available/)
})

// ---- api wire contract -------------------------------------------------------

test('the breakdown read stays in the project namespace', async () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const originalFetch = globalThis.fetch
  const calls: string[] = []
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { pathname: '/p/alpha/' } } })
  globalThis.fetch = async (url) => {
    calls.push(String(url))
    return new Response(JSON.stringify({ commander: { total: 0 } }))
  }
  const { api } = await import('../src/lib/api.ts')
  try {
    await api.usageBreakdown()
    assert.deepEqual(calls, ['/p/alpha/api/usage/breakdown'])
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

// ---- render ----------------------------------------------------------------

let server: Awaited<ReturnType<typeof createTestServer>>
let TokenBreakdownCard: React.ComponentType<any>
let renderer: ReactTestRenderer | undefined

after(async () => {
  await act(async () => { renderer?.unmount() })
  await server?.close()
})

async function render(props: Record<string, unknown>) {
  if (!server) {
    server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
    TokenBreakdownCard = (await server.ssrLoadModule('/src/components/TokenBreakdownCard.tsx')).TokenBreakdownCard
  }
  await act(async () => {
    if (renderer) renderer.unmount()
    renderer = create(React.createElement(TokenBreakdownCard, props))
  })
  return JSON.stringify(renderer!.toJSON())
}

const full = (): UsageBreakdown => ({
  commander: { runs: 2, input: 1000, output: 200, total: 1200 },
  executor: { runs: 3, total: 1500 },
  support: { runs: 2, total: 900 },
  executor_total: { runs: 5, input: 3000, output: 400, total: 3400 },
  judge: {
    jev: { calls: 1, input: 100, output: 20, total: 120 },
    llm: { calls: 2, input: 60, output: 20, total: 80 },
    total: { calls: 3, input: 160, output: 40, total: 200 },
  },
  scan_intel: { verify: { total: 42 }, sniper: { total: 6 }, total: { total: 48 } },
  reflex: {
    judgment: { calls: 1, total: 15 },
    parameters: { calls: 1, total: 10 },
    claims: { calls: 1, total: 20 },
    compile: { calls: 2, total: 330 },
    total: { calls: 5, total: 375 },
  },
  combined: { runs: 7, input: 4000, output: 600, total: 4600 },
  all: { runs: 10, input: 4160, output: 640, total: 4800 },
})

test('the card shows the labelled figures from the mock payload', async () => {
  const text = await render({ breakdown: full() })
  for (const label of ['Token 记账', '指挥官', '执行者（含复核·报告）', '合计（指挥官+执行者）', '裁判', 'JEV', 'LLM', '扫描复核（线索）', '内建复核', '指纹情报', '扫描复核合计', 'Reflex 接管', '判断', '参数提取', 'Claim 生成', '编译', 'Reflex 合计', '全部（含裁判·扫描复核）']) {
    assert.ok(text.includes(label), `missing label ${label}: ${text}`)
  }
  for (const value of ['1,200', '3,400', '4,600', '120', '80', '200', '375', '4,800']) {
    assert.ok(text.includes(value), `missing figure ${value}: ${text}`)
  }
  assert.ok(!text.includes('Token 分账暂不可用'), text)
})

test('a not-ready API renders — with an explanatory note, not a fake zero', async () => {
  const text = await render({ error: 'HTTP 404' })
  assert.ok(text.includes('—'), text)
  assert.ok(text.includes('Token 分账暂不可用'), text)
  assert.ok(text.includes('不显示估算值'), text)
  assert.ok(!text.includes('"0"'), `no fabricated zero expected: ${text}`)
})

test('an all-zero but present payload renders real zeros', async () => {
  const text = await render({
    breakdown: {
      commander: { total: 0 }, executor_total: { total: 0 }, combined: { total: 0 },
      judge: { jev: { total: 0 }, llm: { total: 0 }, total: { total: 0 } },
      scan_intel: { verify: { total: 0 }, sniper: { total: 0 }, total: { total: 0 } },
      reflex: { judgment: { total: 0 }, parameters: { total: 0 }, claims: { total: 0 }, compile: { total: 0 }, total: { total: 0 } },
      all: { total: 0 },
    },
  })
  assert.ok(text.includes('"0"'), text)
  assert.ok(!text.includes('"—"'), text)
})

test('absent scan-intel buckets render — next to the 线索 label, never 0', async () => {
  const text = await render({ breakdown: { commander: { total: 5 }, combined: { total: 5 } } })
  assert.ok(text.includes('扫描复核（线索）'), text)
  assert.ok(text.includes('"—"'), text)
  assert.ok(!text.includes('已复核'), `the clue wording must never read as the shell's review: ${text}`)
  // 缺席类别不再在注脚里枚举一遍。
  assert.ok(!text.includes('部分分账未上报'), text)
})

test('the sources line survives the note removal', async () => {
  const text = await render({ breakdown: { commander: { total: 5 }, combined: { total: 5 }, sources: { journal: 'available' } } as UsageBreakdown })
  assert.ok(text.includes('来源：'), text)
  assert.ok(text.includes('journal=available'), text)
  assert.ok(!text.includes('不补零）。'), 'no enumeration note next to the sources line')
})

test('the all-in total owns a fixed row of its own, apart from the Reflex group', async () => {
  // 结构钉子：合计不再是同一条 flex-wrap 行里 ml-auto 推不动的行尾项——
  // 换行断位即窄宽下的成立方式，容器自身固定成行，无需视口。
  await render({ breakdown: full() })
  const totalRows = renderer!.root.findAll((node) => (
    typeof node.props.className === 'string' && node.props.className.includes('justify-end')
  ))
  assert.equal(totalRows.length, 1, 'exactly one total row')
  const rowTexts = totalRows[0].children.map((child: any) => child.props.children)
  assert.deepEqual(rowTexts, ['全部（含裁判·扫描复核）', '4,800'])
  // 分组行（裁判/扫描复核/Reflex 同一条 flex-wrap）里不再有合计标签。
  const groupRows = renderer!.root.findAll((node) => (
    typeof node.props.className === 'string'
    && node.props.className.includes('flex-wrap') && node.props.className.includes('border-t')
  ))
  assert.equal(groupRows.length, 1)
  const totalLabelInGroupRow = groupRows[0].findAll((node) => node.props.children === '全部（含裁判·扫描复核）')
  assert.equal(totalLabelInGroupRow.length, 0, 'the groups row must not carry the total')
})
