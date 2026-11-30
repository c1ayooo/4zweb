import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  builtinSave,
  COMMAND_ACTION_LABELS,
  commandProblem,
  domainProblem,
  emptyGlobalFence,
  forSave,
  groupBuiltinRows,
  HIT_ACTION_LABELS,
  hitActionLabel,
  hitKindLabel,
  hitRuleText,
  hitSourceLabel,
  needsBuiltinDisableConfirm,
  needsEnableConfirm,
  normalizeBuiltin,
  normalizeClientFence,
  withAllowDomainAdded,
  withBuiltinEnabled,
  withBuiltinRowDisabled,
  withCommandAdded,
  withCommandRemoved,
  withCommandUpdated,
  withDomainAdded,
  withDomainRemoved,
  withDomainUpdated,
} from '../src/lib/global-fence.ts'
import type { FenceBuiltinRow, FenceHit } from '../src/lib/types.ts'

const base = {
  ...emptyGlobalFence(),
  commands: [{ id: 'gf-1', pattern: 'curl *', desc: '禁止下载', action: 'deny' as const }],
  domains: [{ id: 'gf-2', host: 'evil.example' }],
}

// The list transformations keep identity stable: an edit never rebinds the
// row's id (the audit names rows by id alone).
test('list edits keep the row identity', () => {
  const added = withCommandAdded(base, { pattern: 'rm -rf', desc: '', action: 'review' })
  assert.equal(added.commands.length, 2)
  assert.ok(added.commands[1].id.startsWith('draft-'))
  const updated = withCommandUpdated(added, added.commands[1].id, { action: 'deny', desc: '危险' })
  assert.equal(updated.commands[1].id, added.commands[1].id)
  assert.equal(updated.commands[1].action, 'deny')
  const removed = withCommandRemoved(updated, added.commands[1].id)
  assert.deepEqual(removed.commands.map((r) => r.id), ['gf-1'])

  const domain = withDomainAdded(base, { id: '', host: 'gov.cn' })
  assert.equal(domain.domains.length, 2)
  const host = domain.domains[1].id
  assert.equal(withDomainUpdated(domain, host, { host: 'gov.cn ' }).domains[1].host, 'gov.cn ')
  assert.deepEqual(withDomainRemoved(domain, host).domains.map((r) => r.id), ['gf-2'])
})

// The wire omits empty arrays and false switches; the page always gets both.
test('an empty wire fence becomes a full client shape', () => {
  assert.deepEqual(normalizeClientFence({}), emptyGlobalFence())
  assert.deepEqual(normalizeClientFence(undefined), emptyGlobalFence())
  const partial = normalizeClientFence({ enabled_commands: true, commands: [{ id: 'gf-1', pattern: 'x', action: 'deny' }] })
  assert.deepEqual(partial.domains, [])
  assert.equal(partial.enabled_commands, true)
})

// Placeholder ids are a client detail; the server owns the stable id.
test('saving drops placeholder ids and keeps real ones', () => {
  const fence = withCommandAdded(withDomainAdded(base, { id: '', host: 'gov.cn' }), {
    pattern: 'rm -rf', desc: '', action: 'deny',
  })
  const wire = forSave(fence)
  assert.deepEqual(wire.commands.map((r) => r.id), ['gf-1', ''])
  assert.deepEqual(wire.domains.map((r) => r.id), ['gf-2', ''])
})

// The default-allow list rides the same wire object as the two deny lists
// (fork patch 37). A normalizer that rebuilds the object field by field and
// forgets it makes the page read every stored row as absent: the panel said
// 已停用 / 还没有放行域名 while the instance was forwarding those hosts
// (2026-11-29, 26 tool-source rows; settings.json and GET /api/fence agreed).
test('the default-allow list survives the client shape', () => {
  const rows = [{ id: 'allow-tool-pypi', host: 'pypi.org', desc: '工具源 · PyPI' }]
  const fence = normalizeClientFence({ enabled_allow_domains: true, allow_domains: rows })
  assert.equal(fence.enabled_allow_domains, true)
  assert.deepEqual(fence.allow_domains, rows)
  // A control plane without the list: off and empty, never undefined.
  assert.equal(normalizeClientFence({}).enabled_allow_domains, false)
  assert.deepEqual(normalizeClientFence({}).allow_domains, [])
})

// An allow row added in the page carries the same placeholder id as the deny
// rows; left in place it would become the row's permanent server id.
test('saving drops placeholder ids on allow rows too', () => {
  const stored = {
    ...emptyGlobalFence(),
    enabled_allow_domains: true,
    allow_domains: [{ id: 'allow-tool-pypi', host: 'pypi.org' }],
  }
  const wire = forSave(withAllowDomainAdded(stored, { id: '', host: 'goproxy.cn' }))
  assert.deepEqual(wire.allow_domains?.map((r) => r.id), ['allow-tool-pypi', ''])
  // A caller holding no list must not send an empty one: the server would
  // read it as "clear the stored rows".
  const legacy = { enabled_commands: false, commands: [], enabled_domains: false, domains: [] }
  assert.equal('allow_domains' in forSave(legacy), false)
})

// The rule action must not read as a to-do: 待审 named a pending task while
// the row is a standing rule. The page says 转人工 — what the action does —
// and keeps 待审 for hit states, where a review really is pending.
test('the rule action label says 转人工; hit states keep 待审', () => {
  assert.equal(COMMAND_ACTION_LABELS.review, '转人工')
  assert.equal(HIT_ACTION_LABELS.review, '待审')
  assert.equal(hitActionLabel({ action: 'review', state: 'pending' }), '待审')
})

// The builtin group is the factory red lines with client-side bookkeeping
// only. A control plane without the block reads as all-on with nothing
// disabled; rows ride a newer build and their absence renders the switch and
// the count alone.
test('normalizeBuiltin defaults a missing block to all-on with no rows', () => {
  const empty = normalizeBuiltin(undefined)
  assert.equal(empty.enabled, true)
  assert.equal(empty.disabled.size, 0)
  assert.deepEqual(empty.rows, [])
  const wire = normalizeBuiltin({
    enabled: false,
    disabled: ['disk-rm-rf'],
    rows: [{ id: 'disk-rm-rf', desc: '递归删除文件与目录', category: 'disk', action: 'deny' }],
  })
  assert.equal(wire.enabled, false)
  assert.deepEqual([...wire.disabled], ['disk-rm-rf'])
  assert.equal(wire.rows[0].desc, '递归删除文件与目录')
})

test('builtin switches rewrite the state without mutating it', () => {
  const start = normalizeBuiltin({ disabled: ['revshell-1'] })
  const stopped = withBuiltinEnabled(start, false)
  assert.equal(stopped.enabled, false)
  assert.deepEqual([...stopped.disabled], [...start.disabled])
  // The boolean is the row's post-toggle state: disabled=true files the id,
  // disabled=false re-arms it. The row switch itself reads !disabled.
  const off = withBuiltinRowDisabled(start, 'disk-rm-rf', true)
  assert.deepEqual([...off.disabled].sort(), ['disk-rm-rf', 'revshell-1'])
  const on = withBuiltinRowDisabled(off, 'disk-rm-rf', false)
  assert.deepEqual([...on.disabled], ['revshell-1'])
  // The previous state is untouched: the switch renders from it until commit.
  assert.deepEqual([...start.disabled], ['revshell-1'])
})

test('the builtin save block sends two top-level fields; without a block it sends none', () => {
  const block = builtinSave(normalizeBuiltin({ enabled: true, disabled: ['b', 'a'] }))
  assert.deepEqual(block, { builtin_enabled: true, builtin_disabled: ['a', 'b'] })
  // Mirror of the allow_domains legacy case: absent keys keep stored values.
  assert.deepEqual(builtinSave(undefined), {})
})

// Enabling rows is the dangerous direction for the custom lists; the builtin
// group inverts it — switching the factory red lines off is what asks first.
test('builtin confirmation follows the dangerous direction', () => {
  assert.equal(needsBuiltinDisableConfirm(false), true)
  assert.equal(needsBuiltinDisableConfirm(true), false)
  assert.equal(needsEnableConfirm(base.commands, true), true)
  assert.equal(needsEnableConfirm([], true), false)
  assert.equal(needsEnableConfirm(base.commands, false), false)
})

test('builtin rows group in the fixed category order, unknown last', () => {
  const rows: FenceBuiltinRow[] = [
    { id: 'r1', desc: '建立反向连接', category: 'revshell', action: 'deny' },
    { id: 'r2', desc: '递归删除', category: 'disk', action: 'deny' },
    { id: 'r3', desc: '以后新增的类别', category: 'future', action: 'review' },
    { id: 'r4', desc: '系统目录', category: 'sysdir', action: 'deny' },
  ]
  const groups = groupBuiltinRows(rows)
  assert.deepEqual(groups.map(([category]) => category), ['disk', 'sysdir', 'revshell', 'future'])
  assert.deepEqual(groups[0][1].map((row) => row.id), ['r2'])
  assert.deepEqual(groups[3][1].map((row) => row.id), ['r3'])
})

// Client pre-checks mirror the server's bounds, not its grammar (Go RE2 stays
// the authority).
test('client validation stops obviously broken rows', () => {
  assert.match(commandProblem('', '') ?? '', /匹配模式/)
  assert.match(commandProblem('x'.repeat(201), '') ?? '', /最多/)
  assert.match(commandProblem('curl *', 'y'.repeat(201)) ?? '', /说明/)
  assert.equal(commandProblem('curl *', ''), undefined)
  assert.match(domainProblem('') ?? '', /域名/)
  assert.match(domainProblem('https://evil.example') ?? '', /协议/)
  assert.match(domainProblem('evil.example:443') ?? '', /协议|端口|路径/)
  assert.equal(domainProblem('10.0.0.0/8'), undefined)
  assert.equal(domainProblem('gov.cn'), undefined)
})

function hit(over: Partial<FenceHit>): FenceHit {
  return {
    at: '2026-03-01T10:00:00Z',
    project_id: 'p1',
    project: '测试',
    source: 'global',
    kind: 'domain',
    rule_id: 'gf-1',
    content: 'https://evil.example/x',
    action: 'block',
    ...over,
  }
}

test('audit labels never invent a state', () => {
  assert.equal(hitSourceLabel('global'), '全局')
  assert.equal(hitSourceLabel('builtin'), '内置')
  assert.equal(hitSourceLabel('rule'), '项目规则')
  assert.equal(hitSourceLabel('other'), '未记录')
  assert.equal(hitKindLabel('command'), '命令')
  assert.equal(hitActionLabel({ action: 'block' }), '拒绝')
  assert.equal(hitActionLabel({ action: 'review', state: 'pending' }), '待审')
  assert.equal(hitActionLabel({ action: 'review', state: 'approved' }), '已批准')
  assert.equal(hitActionLabel({ action: 'review', state: 'rejected' }), '已拒绝')
  assert.equal(hitRuleText({ rule_text: 'review * out.example /', rule_id: 'sr-2' }), 'review * out.example /')
  assert.equal(hitRuleText({ rule_id: 'gf-9' }), 'gf-9')
})

