import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { hostPresentation } from '../src/lib/nodes.ts'

const host = { endpoint:'http://127.0.0.1:18766', pid:100, online:true, ready:true, restarts:0, failed_ready:0, unhealthy:false }

test('execution status separates model readiness from terminal availability', () => {
  assert.equal(hostPresentation(host).status, 'online')
  const failed = hostPresentation({...host, ready:false, last_error:'Insufficient Balance'})
  assert.equal(failed.status, 'warning')
  assert.equal(failed.terminal, true)
  assert.equal(hostPresentation({...host, online:false, ready:false}).terminal, false)
  assert.equal(hostPresentation().label, '状态未知')
})

test('opening a terminal no longer unmounts the deploy rail', () => {
  // The right rail used to be a ternary: terminal XOR deploy. An SSH deploy is
  // a long-running job — opening any node terminal wiped its step list, log and
  // failure reason mid-deploy (2026-11-29 review). Both now stack.
  const view = readFileSync(fileURLToPath(new URL('../src/views/Nodes.tsx', import.meta.url)), 'utf8')
  assert.match(view, /\{terminal && \(/)
  assert.match(view, /<Panel title="部署" bodyClassName="p-3">/)
  // No ternary arm left: the deploy Panel must render unconditionally.
  assert.doesNotMatch(view, /\) : \(\s*<Panel title="部署"/)
})
