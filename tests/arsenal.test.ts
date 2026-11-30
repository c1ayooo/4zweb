import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arsenalView, parseArsenalList } from '../src/lib/arsenal.ts'

// The engine's own `arsenal list` shape: status column (`* vX.Y.Z` installed
// with a known version, `*` installed unknown, blank not installed), then
// name, an org in brackets, a description — and a `n/m installed` footer.
const FIXTURE = `*  v16.0.0   rg                 [chainreactors      ] ripgrep, fast search
*           proton              [chainreactors      ] 指纹与爆破
            nuclei              [projectdiscovery   ] template-based scanner

1/3 installed`

test('the catalogue parses into rows with install state and version', () => {
  const catalog = parseArsenalList(FIXTURE)
  assert.deepEqual(
    catalog.rows.map((r) => [r.name, r.installed, r.version, r.org]),
    [
      ['rg', true, '16.0.0', 'chainreactors'],
      ['proton', true, undefined, 'chainreactors'],
      ['nuclei', false, undefined, 'projectdiscovery'],
    ],
  )
  assert.equal(catalog.rows[0].description, 'ripgrep, fast search')
  assert.equal(catalog.installed, 1)
  assert.equal(catalog.total, 3)
  assert.deepEqual(catalog.unparsed, [])
})

test('a line the parser cannot read is counted, not dropped', () => {
  const catalog = parseArsenalList(FIXTURE + '\n??? drifted format ???')
  assert.equal(catalog.unparsed.length, 1)
  assert.ok(catalog.unparsed[0].includes('drifted'))
  assert.equal(catalog.rows.length, 3)
})

test('an empty catalogue is explicit, not an error', () => {
  const catalog = parseArsenalList('No tools found.')
  assert.equal(catalog.rows.length, 0)
  assert.equal(catalog.unparsed.length, 1) // the engine's own sentence, unparsed
})

test('the view separates live, unavailable and loading', () => {
  assert.deepEqual(arsenalView(null), { kind: 'loading' })
  assert.deepEqual(arsenalView({ state: 'unavailable', error: '本机宿主未配置', checked_at: '' }), {
    kind: 'unavailable',
    reason: '本机宿主未配置',
  })
  const live = arsenalView({ state: 'connected', output: FIXTURE, checked_at: '' })
  assert.equal(live.kind, 'live')
  if (live.kind === 'live') assert.equal(live.catalog.rows.length, 3)
  assert.deepEqual(arsenalView(null, '连接被拒'), { kind: 'unavailable', reason: '读取失败：连接被拒' })
})
