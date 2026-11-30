// 审批统一入口的诚实计数（态势页徽标与审批页「待审资产」格共用）。
//
// 三个不能违背的事实口径：
//   - 守门未启用（pending 读回 unavailable）是一个配置状态，不是「0 条待批」：
//     徽标只算待审资产那一项，且面板里要如实说出 unavailable，不能当空队列；
//   - 任一队列读取失败时总数不可信，徽标退到「!」，悬浮说明是读取失败；
//   - 两个队列都没有待批时不显示数字——空态是一个安静的按钮，不是 0。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { approvalsBadge, queueSlice } from '../src/lib/approvals-hub.ts'
import type { FencePendingAsset, GuardrailPending } from '../src/lib/types.ts'

function fenceRows(n: number): FencePendingAsset[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `row-${i}`, kind: 'domain', key: `host-${i}.example.com`, fence: 'pending',
  }))
}

function guardrailPending(over: Partial<GuardrailPending> = {}): GuardrailPending {
  return {
    state: 'available', checked_at: '2026-11-30T00:00:00Z', attempts: 1, count: 0, pending: [],
    ...over,
  }
}

test('badge counts both queues when the guardrail read is available', () => {
  const badge = approvalsBadge({
    guardrail: guardrailPending({ count: 2, pending: [{}, {}] as GuardrailPending['pending'] }),
    fenceRows: fenceRows(3),
  })
  assert.deepEqual(badge, { kind: 'count', total: 5, guardrailUnavailable: false })
})

test('a guardrail that is unavailable contributes nothing and is reported, never a fake zero', () => {
  const badge = approvalsBadge({
    // unavailable 带着原因与 0：既不能算进总数，也不能把 unavailable 当成 0。
    guardrail: guardrailPending({ state: 'unavailable', reason: '未启用 guardrail/JEV', count: 0 }),
    fenceRows: fenceRows(2),
  })
  assert.deepEqual(badge, { kind: 'count', total: 2, guardrailUnavailable: true })
})

test('any failed read makes the total untrustworthy: the badge falls back to !', () => {
  const failedGuardrail = approvalsBadge({ guardrailError: '宿主不可达', fenceRows: fenceRows(1) })
  assert.equal(failedGuardrail.kind, 'failed')

  const failedFence = approvalsBadge({ guardrail: guardrailPending({ count: 1 }), fenceError: '读取失败' })
  assert.equal(failedFence.kind, 'failed')
})

test('a queue that has not answered yet is loading, not failed and not empty', () => {
  // 首次读取完成前徽标必须安静：装作失败（「!」）或装作没有待批都是假话。
  const unread = approvalsBadge({})
  assert.equal(unread.kind, 'loading')

  // 一路读到、另一路还没回：同样保持安静。
  const halfRead = approvalsBadge({ guardrail: guardrailPending({ count: 2 }), fenceRows: undefined })
  assert.equal(halfRead.kind, 'loading')

  // 真实错误压过 loading：有失败就是失败。
  const halfFailed = approvalsBadge({ guardrail: guardrailPending({ count: 2 }), fenceRows: undefined, fenceError: '超时' })
  assert.equal(halfFailed.kind, 'failed')
})

test('nothing waiting anywhere renders no number at all', () => {
  const badge = approvalsBadge({ guardrail: guardrailPending(), fenceRows: [] })
  assert.deepEqual(badge, { kind: 'none', total: 0, guardrailUnavailable: false })
})

test('queueSlice keeps at most max rows and reports the honest remainder', () => {
  const sliced = queueSlice(fenceRows(5), 3)
  assert.equal(sliced.shown.length, 3)
  assert.equal(sliced.remaining, 2)

  const exact = queueSlice(fenceRows(3), 3)
  assert.equal(exact.shown.length, 3)
  assert.equal(exact.remaining, 0)

  const short = queueSlice(fenceRows(2), 3)
  assert.equal(short.shown.length, 2)
  assert.equal(short.remaining, 0)
})
