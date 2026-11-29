import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nodeState, nodeStatus, ruleKey, visibleRules } from '../src/lib/rule-state.ts'
import type { Rule } from '../src/lib/types.ts'

const instance = (rule: Partial<Rule>): Rule =>
  ({ kind: 'poc', name: 'x', origin: 'instance', path: 'pocs/x.yaml', ...rule })

test('two fingerprints in one instance file are two rows', () => {
  const a = instance({ kind: 'finger', name: 'nginx', path: 'fingers/web/a.yaml' })
  const b = instance({ kind: 'finger', name: 'redis', path: 'fingers/web/a.yaml' })
  assert.notEqual(ruleKey(a), ruleKey(b))
  assert.equal(ruleKey({ kind: 'finger', name: 'nginx', origin: 'builtin' }), 'finger:nginx')
})

// Regression (2026-11-29): the built-in POC list holds several templates with
// the same info.name but distinct ids (e.g. two "Adobe ColdFusion - Access
// Control Bypass"). Keying each row by name gave React duplicate keys; on a
// kind/source/page switch the surplus fibers were never deleted, leaving
// detached <li> rows at the top of the 指纹 tab. They show no content for the
// current list and their stale click handler selects nothing. The content
// endpoint already addresses a built-in POC by id, so the row key must too.
test('built-in POCs with the same title have distinct row keys', () => {
  const shared = 'Adobe ColdFusion - Access Control Bypass'
  const a: Rule = { kind: 'poc', origin: 'builtin', name: shared, id: 'CVE-2023-29298' }
  const b: Rule = { kind: 'poc', origin: 'builtin', name: shared, id: 'CVE-2023-38205' }
  assert.notEqual(ruleKey(a), ruleKey(b))
  assert.equal(ruleKey(a), 'poc:CVE-2023-29298')
})

test('the library shows only named rows, each with a key unique on the page', () => {
  // An operator can paste two fingers with the same name into one file; a
  // nameless row has neither a detail to open nor a stable selection target.
  const rows = visibleRules([
    { kind: 'poc', origin: 'builtin', name: 'x', id: 'x' },
    { kind: 'poc', origin: 'builtin', name: 'x', id: 'x' },
    { kind: 'finger', origin: 'instance', name: 'nginx', path: 'fingers/web/a.yaml' },
    { kind: 'finger', origin: 'instance', name: 'nginx', path: 'fingers/web/a.yaml' },
    { kind: 'finger', origin: 'builtin', name: '   ' },
  ])
  assert.equal(rows.length, 4, 'a nameless row is hidden, duplicates are kept')
  assert.equal(new Set(rows.map(row => row.key)).size, rows.length, 'every rendered row needs its own React key')
})

test('the node word for an instance rule is shown as it is, never assumed', () => {
  assert.equal(nodeState({ kind: 'poc', name: 'x', origin: 'builtin' }), null)
  assert.deepEqual(nodeState(instance({ state: 'applied' })), { label: '已生效', status: 'success' })
  assert.deepEqual(nodeState(instance({ state: 'pending' })), { label: '等节点空闲', status: 'warning' })
  assert.deepEqual(nodeState(instance({ state: 'failed' })), { label: '失败', status: 'error' })
  assert.deepEqual(nodeState(instance({})), { label: '节点未上报', status: 'idle' })
})

test('the page status says whether the node reports', () => {
  assert.equal(nodeStatus(undefined), null)
  assert.deepEqual(nodeStatus({ reported: false }), { label: '节点未上报', status: 'idle' })
  assert.deepEqual(
    nodeStatus({ reported: true, state: { available: true, pending: true } }),
    { label: '等节点空闲', status: 'warning' },
  )
  assert.deepEqual(
    nodeStatus({ reported: true, state: { available: false } }),
    { label: '节点没有扫描引擎', status: 'error' },
  )
  assert.deepEqual(
    nodeStatus({ reported: true, state: { available: true } }),
    { label: '节点已上报', status: 'success' },
  )
})
