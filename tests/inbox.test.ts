import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  inboxHostLabel,
  inboxHostVariant,
  inboxMessageStateLabel,
  inboxMessageStateVariant,
} from '../src/lib/inbox.ts'

test('the router exposes exactly two receipt words, received and routed', () => {
  assert.equal(inboxMessageStateLabel('received'), '已收下')
  assert.equal(inboxMessageStateLabel('routed'), '已路由')
  assert.equal(inboxMessageStateVariant('received'), 'warning')
  assert.equal(inboxMessageStateVariant('routed'), 'info')
  // A state this UI does not know must never read as routed or completed.
  assert.equal(inboxMessageStateLabel('confirmed'), '已收下')
  assert.equal(inboxMessageStateLabel('done'), '已收下')
})

test('host lifecycle words are distinct and unknown states stay unknown', () => {
  assert.equal(inboxHostLabel('running'), '运行中')
  assert.equal(inboxHostLabel('degraded'), '降级')
  assert.equal(inboxHostLabel('unavailable'), '不可用')
  assert.equal(inboxHostLabel('stopped'), '已停止')
  assert.equal(inboxHostLabel('weird'), 'weird')
  assert.equal(inboxHostLabel(''), '未知')
  assert.equal(inboxHostVariant('running'), 'success')
  assert.equal(inboxHostVariant('degraded'), 'warning')
  assert.equal(inboxHostVariant('unavailable'), 'muted')
})
