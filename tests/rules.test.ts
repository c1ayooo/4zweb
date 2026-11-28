import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nodeState, nodeStatus, ruleKey } from '../src/lib/rule-state.ts'
import type { Rule } from '../src/lib/types.ts'

const instance = (rule: Partial<Rule>): Rule =>
  ({ kind: 'poc', name: 'x', origin: 'instance', path: 'pocs/x.yaml', ...rule })

test('two fingerprints in one instance file are two rows', () => {
  const a = instance({ kind: 'finger', name: 'nginx', path: 'fingers/web/a.yaml' })
  const b = instance({ kind: 'finger', name: 'redis', path: 'fingers/web/a.yaml' })
  assert.notEqual(ruleKey(a), ruleKey(b))
  assert.equal(ruleKey({ kind: 'finger', name: 'nginx', origin: 'builtin' }), 'finger:nginx')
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
