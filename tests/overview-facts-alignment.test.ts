// 「最近结论」折叠栏的栏宽契约：它是右栏网格里的唯一 <details> 项，此前没有
// Panel 那条 min-w-0——grid item 默认 min-width:auto，宽度就不钉在栏容器上，
// 任何让它的 min-content 超过栏宽的引擎/数据组合（overflow-wrap:anywhere 对
// min-content 的压缩在不同引擎表现不同）都会把隐式 auto 轨道撑过栏宽，折叠栏
// 从右侧越界、越过同排卡片的内容边界。契约：它与同栏 Panel 同配方（min-w-0），
// 宽度只有一个来源——栏容器。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const src = readFileSync(fileURLToPath(new URL('../src/views/Overview.tsx', import.meta.url)), 'utf8')

test('the recent-conclusions disclosure shares the sibling panel recipe (min-w-0)', () => {
  const anchor = src.indexOf('data-testid="overview-facts"')
  assert.ok(anchor > 0, 'the facts disclosure testid must exist')
  const head = src.slice(Math.max(0, anchor - 220), anchor)
  assert.match(
    head,
    /className="zrcin-panel min-w-0 col-span-full shrink-0 rounded-xl/,
    'the details must carry min-w-0 like its sibling panels, so its width has one source: the column',
  )
})
