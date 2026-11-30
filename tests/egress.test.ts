import { test } from 'node:test'
import assert from 'node:assert/strict'
import { egressDisplay } from '../src/lib/egress.ts'

/**
 * The proxy tab's runtime egress read. The pins: the engine's output passes
 * through verbatim (the console does not rewrite it), and every failure keeps
 * its reason instead of reading as a direct connection.
 */
test('a connected read shows the engine line verbatim', () => {
  const d = egressDisplay({
    state: 'connected',
    output: '[proxy] using original proxy: socks5://***@10.0.0.9:1080',
    checked_at: '2026-11-30T00:00:00Z',
  })
  assert.deepEqual(d, { kind: 'live', text: '[proxy] using original proxy: socks5://***@10.0.0.9:1080' })
})

test('an explicit no-proxy answer stays verbatim, not an empty state', () => {
  const d = egressDisplay({ state: 'connected', output: '[proxy] no proxy configured', checked_at: '' })
  assert.deepEqual(d, { kind: 'live', text: '[proxy] no proxy configured' })
})

test('an unavailable read keeps its reason', () => {
  const d = egressDisplay({ state: 'unavailable', error: '本机宿主未配置', checked_at: '' })
  assert.deepEqual(d, { kind: 'unavailable', reason: '本机宿主未配置' })
})

test('a read without a reason does not invent one', () => {
  const d = egressDisplay({ state: 'unavailable', checked_at: '' })
  assert.deepEqual(d, { kind: 'unavailable', reason: '原因未记录' })
})

test('a transport failure is unavailable with the error text', () => {
  assert.deepEqual(egressDisplay(null, '连接被拒'), { kind: 'unavailable', reason: '读取失败：连接被拒' })
})

test('no data yet is loading, never a state word', () => {
  assert.deepEqual(egressDisplay(null), { kind: 'loading' })
})
