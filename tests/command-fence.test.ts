import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  COMMAND_FENCE_PRESETS,
  commandContentCompiles,
  commandPayload,
  commandProblems,
  emptyCommandSection,
  normalizeClientCommand,
  seedCommandRulesFromTraffic,
  type CommandSectionDraft,
} from '../src/lib/command-fence.ts'

// The command fence page's pure half (工单「命令目标围栏」): the shape the
// operator edits, the problems the editor flags before a 400 round trip, the
// presets that seed ordinary rows, and the one-time copy from the traffic
// table's host rows.

function validRow(overrides: Partial<CommandSectionDraft['rules'][number]> = {}) {
  return { id: 'cf-1', action: 'record' as const, target: '10.0.128.0/18', content: '*', desc: '', ...overrides }
}

test('an absent section normalizes to an empty draft', () => {
  assert.deepEqual(normalizeClientCommand(undefined), emptyCommandSection())
  const stored = normalizeClientCommand({
    enabled: true,
    default_action: 'review',
    rules: [{ id: 'cf-1', action: 'block', target: '*', content: '(?i)bash\\s+-i', desc: '反弹 shell' }],
  })
  assert.equal(stored.enabled, true)
  assert.equal(stored.rules[0].desc, '反弹 shell')
})

test('the editor flags obviously broken rows before the server does', () => {
  const ok = commandProblems({
    ...emptyCommandSection(),
    enabled: true,
    default_action: 'review',
    rules: [validRow()],
  })
  assert.equal(ok, null)

  const broken = commandProblems({
    ...emptyCommandSection(),
    enabled: true,
    default_action: 'review',
    rules: [
      validRow({ target: '' }),
      validRow({ id: 'cf-2', target: 'bad host', content: '' }),
      validRow({ id: 'cf-3', target: '*', content: '(unclosed' }),
    ],
  })
  assert.ok(broken)
  assert.match(broken.rows[0]!, /对象/)
  assert.match(broken.rows[1]!, /对象|内容/)
  assert.match(broken.rows[2]!, /内容/)
  // The fallback action must stay in the closed set too.
  const badDefault = commandProblems({ ...emptyCommandSection(), enabled: true, default_action: 'allow' as never, rules: [] })
  assert.ok(badDefault)
})

test('the wire payload keeps saved ids and sends new rows without one', () => {
  const draft: CommandSectionDraft = {
    enabled: true,
    default_action: 'review',
    rules: [validRow({ id: 'cf-keep' }), validRow({ id: '', target: '*', content: '\\bnc\\b.*\\s-e\\s', action: 'block' })],
  }
  const payload = commandPayload(draft)
  assert.deepEqual(payload.rules.map(r => r.id), ['cf-keep', ''])
  assert.equal(payload.enabled, true)
  assert.equal(payload.default_action, 'review')
})

test('the presets are ordinary rows: action in the closed set, compilable content', () => {
  assert.ok(COMMAND_FENCE_PRESETS.length > 0)
  for (const row of COMMAND_FENCE_PRESETS) {
    assert.ok(['record', 'review', 'block'].includes(row.action), row.id)
    assert.equal(commandContentCompiles(row.content), true, row.id)
    assert.ok(row.desc.length > 0, row.id)
    const problems = commandProblems({
      ...emptyCommandSection(),
      enabled: true,
      default_action: 'review',
      rules: [row],
    })
    assert.equal(problems, null, row.id)
  }
})

test('first enable copies the traffic table host rows once', () => {
  const seeded = seedCommandRulesFromTraffic({
    enabled: true,
    default_action: 'review',
    rules: [
      { id: 'sr-1', action: 'record', method: '*', host: '10.0.128.0/18', path_prefix: '/' },
      { id: 'sr-2', action: 'block', method: '*', host: 'gov.cn', path_prefix: '/' },
      { id: 'sr-3', action: 'record', method: 'GET', host: 'portal.example.com', path_prefix: '/api' },
    ],
  })
  // Record rows seed the object whitelist; a block row is a denial, not a
  // range statement. A path-scoped row admits only part of the host's
  // traffic — the command fence has no path axis, so it does not copy.
  assert.deepEqual(seeded, [
    { id: '', action: 'record', target: '10.0.128.0/18', content: '*', desc: '自流量围栏复制' },
  ])
  // A table with nothing copyable seeds nothing.
  assert.deepEqual(seedCommandRulesFromTraffic({ enabled: false, default_action: 'review', rules: [] }), [])
})
