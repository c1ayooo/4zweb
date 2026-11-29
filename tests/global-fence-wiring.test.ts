// The instance fence page's wiring (spec #1 工单3/#9): the nav entry exists,
// the four tabs route through ?tab=, the dangerous directions go through the
// confirmation (enable a custom list, disable the builtin group), the audit is
// read from the instance endpoint with its filters, and node coverage never
// renders as "covered" when the control plane cannot verify it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../src/${path}`, import.meta.url)), 'utf8')

test('the global rail has the fence as its own page, tabbed through the URL', () => {
  const shell = read('views/GlobalShell.tsx')
  assert.match(shell, /id: 'fence', label: '围栏'/)
  assert.match(shell, /fence: \(\) => import\('@\/views\/Fence'\)/)
  assert.match(shell, /<Fence tab=/)
})

// The builtin group grew too tall to live under the custom list (2026-11-29:
// 14 custom rows pushed it off-screen), so it is a tab of its own, between
// 域名 and 命中; the commands page keeps only the operator's own rows.
test('the fence page has four tabs: commands, domains, builtin, hits', () => {
  const page = read('views/Fence.tsx')
  assert.match(page, /type FenceTab = 'commands' \| 'domains' \| 'builtin' \| 'hits'/)
  assert.match(page, /\{ id: 'builtin', label: '内置禁令' \}/)
  // Deep link: ?tab=builtin opens the new tab; unknown values still land on 命令.
  assert.match(page, /tab === 'domains' \|\| tab === 'builtin' \|\| tab === 'hits'/)
  assert.match(page, /<Page title="内置禁令">/)
  // The panel renders exactly once, on its own tab — never back under 命令.
  assert.equal(page.match(/<FenceBuiltinPanel/g)?.length, 1)
  assert.match(page, /active === 'builtin'/)
})

test('enabling a list with rows asks first, disabling does not', () => {
  const page = read('views/Fence.tsx')
  assert.match(page, /needsEnableConfirm\(draft\.commands, next\)/)
  assert.match(page, /needsEnableConfirm\(draft\.domains, next\)/)
  assert.match(page, /useConfirm\(\)/)
  assert.match(page, /destructive: true/)
  // The switch itself calls the toggle which owns the confirmation; there is
  // no second write path that skips it.
  assert.equal(page.match(/api\.saveGlobalFence/g)?.length, 1)
})

test('switching the builtin group off asks first, on does not', () => {
  const page = read('views/Fence.tsx')
  assert.match(page, /needsBuiltinDisableConfirm\(next\)/)
  assert.match(page, /builtinSave\(/)
})

test('the audit reads the instance endpoint with source and action filters', () => {
  const page = read('views/Fence.tsx')
  assert.match(page, /api\.fenceHits\(\{ source: source \|\| undefined, action: action \|\| undefined/)
  assert.match(page, /aria-label={`按\$\{label\}筛选`}/)
  // 内置 is one of the source chips, same name as the audit's source badge.
  assert.match(page, /\{ id: 'builtin', label: '内置' \}/)
})

test('node coverage is stated honestly', () => {
  const page = read('views/Fence.tsx')
  assert.match(page, /无法确认/)
  assert.match(page, /可能未覆盖/)
})
