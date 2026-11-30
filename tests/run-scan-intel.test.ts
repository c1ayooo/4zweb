import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runScanIntelSummary } from '../src/lib/run-scan-intel.ts'

// 工单 29-07: the run row's scan-intel facts, worded as 线索. The wording
// contract is the acceptance criterion: the line says 线索 and never 已复核,
// and an unknown spend says so instead of printing 0.

test('a run without scan facts gets no line at all', () => {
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

test('absent worker usage reads as unknown with the reason, never 0', () => {
  const summary = runScanIntelSummary({ scan_verify_attempts: 1 })
  assert.match(summary.text!, /用量未知（引擎未上报这类调用的 usage）/)
  assert.doesNotMatch(summary.text!, /用量 入 0/)
  assert.match(summary.text!, /指纹情报 无记录/)
})

test('reported worker usage prints the measured numbers with call counts', () => {
  const summary = runScanIntelSummary({
    scan_verify_attempts: 3,
    scan_verify_usage: { input_tokens: 28, output_tokens: 14, total_tokens: 42, calls: 2 },
    scan_sniper_usage: { total_tokens: 6, calls: 1 },
  })
  assert.match(summary.text!, /内建复核 3 次/)
  assert.match(summary.text!, /用量 入 28 \/ 出 14 \/ 2 次调用/)
  assert.match(summary.text!, /指纹情报 用量 入 0 \/ 出 0 \/ 1 次调用/)
})

test('usage events without token numbers keep the calls but stay unknown on spend', () => {
  const summary = runScanIntelSummary({
    scan_verify_attempts: 1,
    scan_verify_usage: { calls: 2 },
  })
  assert.match(summary.text!, /用量未知（2 次调用，token 未上报）/)
  assert.doesNotMatch(summary.text!, /用量 入 0/)
})
