import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runScanIntelSummary } from '../src/lib/run-scan-intel.ts'

// 工单 29-07: the run row's scan-intel facts, worded as 线索. The wording
// contract is the acceptance criterion: the line says 线索 and never 已复核.
// The workers' token usage is not on the run row (the judges' precedent) — the
// usage breakdown owns it, where unknown stays unknown instead of a printed 0.

test('a run without scan attempts gets no line at all, not a zero', () => {
  assert.equal(runScanIntelSummary({}).text, null)
  assert.equal(runScanIntelSummary({ scan_verify_attempts: 0 }).text, null)
})

test('attempts are counted and the line is worded as 线索', () => {
  const summary = runScanIntelSummary({ scan_verify_attempts: 2 })
  assert.equal(summary.attempts, 2)
  assert.match(summary.text!, /扫描复核（线索）/)
  assert.match(summary.text!, /内建复核 2 次/)
  assert.doesNotMatch(summary.text!, /已复核/)
})

test('the sniper count states its absence with the reason', () => {
  const summary = runScanIntelSummary({ scan_verify_attempts: 1 })
  assert.match(summary.text!, /指纹情报 无记录（scan 未上报查询标记）/)
  assert.doesNotMatch(summary.text!, /指纹情报 0/)
})
