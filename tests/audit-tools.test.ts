// Audit tool readiness (lib/audit-tools.ts): the requirement face paired with
// the console's display parse of the engine's catalogue.
//
// The rules pinned here: readiness is advisory — a dispatch is never refused,
// only confirmed once when tools look missing or cannot be checked (including
// a target on another node, which the local catalogue cannot answer for);
// plain intents dispatch untouched; and a project without audit intents
// yields no rows, so the toolbox renders no block.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseArsenalList } from '../src/lib/arsenal.ts'
import {
  auditDispatchDecision,
  auditKindReadiness,
  type AuditDispatchDecision,
  type AuditToolNeeds,
} from '../src/lib/audit-tools.ts'
import { allInstalled, auditNeeds, catalogText, RADARE2_NOTE, sourceToolsOnly } from './helpers/audit-fixtures.ts'

/** The confirm branch's detail, failing the test if the decision dispatched. */
function confirmDetail(decision: AuditDispatchDecision): string {
  if (decision.action !== 'confirm') {
    assert.fail('expected the decision to ask for a confirmation')
  }
  return decision.detail
}

test('rows exist only for the kinds the project uses, carrying their own notes', () => {
  const rows = auditKindReadiness(auditNeeds, { kind: 'live', catalog: parseArsenalList(allInstalled.output ?? '') })
  assert.deepEqual(rows.map(row => [row.kind, row.label]), [
    ['node_path', '节点上的路径'],
    ['binary_path', '二进制样本路径'],
  ])
  const binary = rows[1]
  assert.equal(binary.state, 'ready')
  assert.deepEqual(binary.notes, [RADARE2_NOTE])
  assert.equal(rows[0].notes.length, 0)
})

test('a tool the catalogue lacks is named missing, installed ones keep their version', () => {
  const rows = auditKindReadiness(auditNeeds, { kind: 'live', catalog: parseArsenalList(sourceToolsOnly.output ?? '') })
  const binary = rows.find(row => row.kind === 'binary_path')
  assert.equal(binary?.state, 'missing')
  assert.ok(binary?.state === 'missing')
  assert.deepEqual(binary.missing, ['capa', 'floss'])
  const rg = binary.tools.find(tool => tool.name === 'rg')
  assert.equal(rg?.version, '15.2.0')
})

test('an unreadable catalogue is unknown with its reason, never silently ready', () => {
  const unavailable = auditKindReadiness(auditNeeds, { kind: 'unavailable', reason: '本机宿主未配置' })
  assert.equal(unavailable.every(row => row.state === 'unknown'), true)
  assert.match(unavailable[0].state === 'unknown' ? unavailable[0].reason : '', /本机宿主未配置/)
  assert.equal(auditKindReadiness(auditNeeds, { kind: 'loading' })[0].state, 'unknown')
  assert.deepEqual(auditKindReadiness(null, { kind: 'loading' }), [])
})

test('a project without audit intents has no rows at all', () => {
  const empty: AuditToolNeeds = { kinds: [], requirements: auditNeeds.requirements }
  assert.deepEqual(auditKindReadiness(empty, { kind: 'live', catalog: parseArsenalList(allInstalled.output ?? '') }), [])
})

test('plain intents dispatch without a check', () => {
  const decision = auditDispatchDecision(auditNeeds, catalogText([{ name: 'rg', installed: true }]), { kind: 'plain' })
  assert.equal(decision.action, 'dispatch')
})

test('ready tools dispatch at once, exactly as before this feature', () => {
  const decision = auditDispatchDecision(auditNeeds, allInstalled, { kind: 'audit', audit_target: { kind: 'binary_path' } })
  assert.deepEqual(decision, { action: 'dispatch' })
})

test('missing tools confirm once, naming them; the second click is the operator saying go', () => {
  const detail = confirmDetail(auditDispatchDecision(auditNeeds, sourceToolsOnly, {
    kind: 'audit',
    audit_target: { kind: 'binary_path' },
  }))
  assert.match(detail, /缺少 capa、floss/)
  assert.match(detail, /仍要派发/)
})

test('an unreadable catalogue also confirms first, with the reason', () => {
  const detail = confirmDetail(auditDispatchDecision(
    auditNeeds,
    { state: 'unavailable', error: '本机宿主未配置', checked_at: '2026-11-30T00:00:00Z' },
    { kind: 'audit', audit_target: { kind: 'binary_path' } },
  ))
  assert.match(detail, /本机宿主未配置/)
})

test('a non-local target confirms once naming the limitation, not claiming readiness', () => {
  const detail = confirmDetail(auditDispatchDecision(auditNeeds, allInstalled, {
    kind: 'audit',
    audit_target: { kind: 'binary_path' },
    node: 'remote-1',
  }))
  assert.match(detail, /只读本机节点/)
  assert.match(detail, /仍要派发/)
})
