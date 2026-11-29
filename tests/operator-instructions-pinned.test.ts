import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// Layout guard for the 通信 sidebar. The participant list can be 40+ rows long;
// it used to push the 操作员指令 card below the fold of the only scroll area, so
// the card was practically unreachable. The fix gives the participants panel the
// remaining height and its own scroll, and pins 待审资产入口 + backlog + instructions
// as a non-shrinking footer of the column. These assertions pin that split: if
// the cards ever move back into the scroll container, the fix is lost silently.
// 待审资产 renders as one link row (FencePendingLink) ahead of the backlog: the
// second actionable queue lives in Approvals, not here, and the narrow layout
// scrolls as one page instead of nesting overflow containers.
const source = await readFile(fileURLToPath(new URL('../src/views/Messages.tsx', import.meta.url)), 'utf8')

test('the participants panel owns the scroll instead of the whole column', () => {
  assert.match(source, /className="@3xl:flex @3xl:min-h-0 @3xl:flex-col"/)
  assert.match(source, /bodyClassName="p-1\.5 @3xl:min-h-0 @3xl:flex-1 @3xl:overflow-y-auto"/)
  assert.match(source, /@3xl:max-h-none @3xl:overflow-hidden/)
})

test('待审资产入口、积压与操作员指令 form one shrink-0 footer below the list', () => {
  assert.match(
    source,
    /<FencePendingLink \/>\s*\n\s*<CommunicationBacklog[^\n]*\n\s*<OperatorInstructionsCard \/>/,
  )
})

test('the footer stack only scrolls in the split layout, not nested under the page scroller', () => {
  assert.match(
    source,
    /className="flex min-h-0 shrink flex-col gap-3 @3xl:overflow-y-auto @3xl:overscroll-contain"/,
  )
  // The second actionable queue (FencePendingCard) must not render on this
  // page again: its rows and the page scroller used to stack three deep.
  assert.doesNotMatch(source, /<FencePendingCard/)
})
