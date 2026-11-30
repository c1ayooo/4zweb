import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  coverageStatusLabel,
  coverageView,
  parseCoverageText,
  tallyFindingVerifications,
  verificationLabel,
} from '../src/lib/report-coverage.ts'

/**
 * The report sheet shows each finding's verification method and the coverage
 * record, read from the deliverable files themselves. The pins here are the
 * honesty rules: a missing field renders 未记录 and never collapses into a
 * real value; an explicitly-empty coverage record stays distinct from a
 * missing one.
 */
test('verification labels follow the contract enum', () => {
  assert.equal(verificationLabel('static'), '静态确认')
  assert.equal(verificationLabel('reproduced'), '实际复现')
  assert.equal(verificationLabel('not_attempted'), '没尝试')
})

test('a row without verification is 未记录, not a guessed method', () => {
  assert.equal(verificationLabel(undefined), '未记录')
  assert.equal(verificationLabel(''), '未记录')
  // A hand-edited value outside the enum is shown as-is: folding it into
  // 未记录 would hide a bad value behind a benign word.
  assert.equal(verificationLabel('observed'), 'observed')
})

test('coverage view keeps 未记录 and explicitly-empty apart', () => {
  const missing = coverageView(null)
  assert.equal(missing.present, false)

  const empty = coverageView({ examined: [], excluded: [], unsupported: [], unresolved: [], checks: [] })
  assert.equal(empty.present, true)
  assert.equal(empty.examined.length, 0)
  assert.equal(empty.checks.length, 0)
})

test('coverage view passes through the four lists and tool checks', () => {
  const view = coverageView({
    examined: ['10.0.0.8 /admin'],
    excluded: ['真实账号口令尝试'],
    unsupported: ['mssql 模块'],
    unresolved: ['子域爆破停在前 200 条'],
    checks: [{ tool: 'curl', status: 'completed', evidence: 'evidence/e_1-a.html' }],
  })
  assert.deepEqual(view.examined, ['10.0.0.8 /admin'])
  assert.deepEqual(view.excluded, ['真实账号口令尝试'])
  assert.deepEqual(view.unsupported, ['mssql 模块'])
  assert.deepEqual(view.unresolved, ['子域爆破停在前 200 条'])
  assert.deepEqual(view.checks, [{ tool: 'curl', status: 'completed', evidence: 'evidence/e_1-a.html' }])
})

test('a damaged coverage record stays present with what it carries', () => {
  const view = coverageView({ examined: ['只有这一条'] } as never)
  assert.equal(view.present, true)
  assert.equal(view.damaged, false)
  assert.deepEqual(view.examined, ['只有这一条'])
  assert.deepEqual(view.checks, [])
})

test('a record with none of the expected arrays is damaged, never explicitly none', () => {
  const view = coverageView({ note: '手改过的文件' } as never)
  assert.equal(view.present, true)
  assert.equal(view.damaged, true)
})

test('check statuses get their display word, unknown ones stay raw', () => {
  assert.equal(coverageStatusLabel('completed'), '完成')
  assert.equal(coverageStatusLabel('incomplete'), '未完成')
  assert.equal(coverageStatusLabel('not_applicable'), '不适用')
  assert.equal(coverageStatusLabel('reused'), 'reused')
})

test('verification tally counts only legal values and keeps 未记录 separate', () => {
  const tally = tallyFindingVerifications([
    { fact: 'f1', verdict: 'confirmed', title: 'a', verification: 'reproduced' },
    { fact: 'f2', verdict: 'confirmed', title: 'b', verification: 'reproduced' },
    { fact: 'f3', verdict: 'candidate', title: 'c', verification: 'static' },
    { fact: 'f4', verdict: 'candidate', title: 'd' },
    { fact: 'f5', verdict: 'candidate', title: 'e', verification: 'observed' },
  ])
  assert.deepEqual(
    tally.map((t) => [t.key, t.label, t.count]),
    [
      ['reproduced', '实际复现', 2],
      ['static', '静态确认', 1],
      ['not_attempted', '没尝试', 0],
      // The hand-edited value shows up under its own raw key; 未记录 counts
      // only the truly absent row and is always the last bucket.
      ['observed', 'observed', 1],
      ['', '未记录', 1],
    ],
  )
})

test('parseCoverageText separates a JSON object from damaged bytes', () => {
  assert.deepEqual(parseCoverageText('{"examined":[]}'), { examined: [] })
  assert.equal(parseCoverageText('"a string"'), null)
  assert.equal(parseCoverageText('42'), null)
  assert.throws(() => parseCoverageText('{not json'), SyntaxError)
})

test('an audit record carries its reviewed scope; a plain one has none', () => {
  const audit = coverageView({
    reviewed: true,
    scope: 'examples/demo 的认证与订单模块',
    examined: ['internal/auth/login.go'],
    excluded: [],
    unsupported: [],
    unresolved: [],
    checks: [{ tool: 'rg', status: 'completed', evidence: 'rg.txt' }],
  })
  assert.equal(audit.present, true)
  assert.equal(audit.scope, 'examples/demo 的认证与订单模块')

  // The plain contract has no scope field; absence renders as empty, never as
  // a guessed label.
  const plain = coverageView({ examined: [], excluded: [], unsupported: [], unresolved: [], checks: [] })
  assert.equal(plain.scope, '')

  // A non-string scope (hand-edited file) is treated as absent, not rendered.
  const damaged = coverageView({ scope: 42 } as never)
  assert.equal(damaged.scope, '')
})
