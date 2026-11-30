import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arsenalSourceLabel, arsenalView, parseArsenalList } from '../src/lib/arsenal.ts'

// The engine's own `arsenal list` shape: status column (`#` embedded,
// `*` runtime-installed, blank not installed), then name, an org in brackets,
// a description — and a `n/m installed` footer.
const FIXTURE = `#  v16.0.0   rg                 [chainreactors      ] ripgrep, fast search
*  v0.3.2    proton             [chainreactors      ] 指纹与爆破
            nuclei             [projectdiscovery   ] template-based scanner

2/3 installed`

test('the catalogue parses into rows with install state, version and source', () => {
  const catalog = parseArsenalList(FIXTURE)
  assert.deepEqual(
    catalog.rows.map((r) => [r.name, r.installed, r.version, r.source]),
    [
      ['rg', true, '16.0.0', 'embedded'],
      ['proton', true, '0.3.2', 'runtime'],
      ['nuclei', false, undefined, undefined],
    ],
  )
  assert.equal(catalog.rows[0].description, 'ripgrep, fast search')
  assert.equal(catalog.installed, 2)
  assert.equal(catalog.total, 3)
  assert.deepEqual(catalog.unparsed, [])
})

test('an installed row without a version keeps its source', () => {
  const catalog = parseArsenalList('#           proton             [chainreactors      ] built in\n1/1 installed')
  assert.equal(catalog.rows[0].installed, true)
  assert.equal(catalog.rows[0].version, undefined)
  assert.equal(catalog.rows[0].source, 'embedded')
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

// The inventory (`/api/tools` arsenal rows) carries crtm's own source values:
// bundle for the embedded restore, github/manual for runtime installs.
test('the source label maps catalogue and inventory values', () => {
  assert.equal(arsenalSourceLabel('embedded'), '内嵌')
  assert.equal(arsenalSourceLabel('runtime'), '现装')
  assert.equal(arsenalSourceLabel('installed'), '现装')
  // crtm's managed_by is the authority: a runtime install that resolved from
  // the bundle records source=bundle without managed_by, and a user-edited
  // binary keeps source=bundle after managed_by is cleared.
  assert.equal(arsenalSourceLabel('bundle', 'cyber-scan'), '内嵌')
  assert.equal(arsenalSourceLabel('bundle'), '现装')
  assert.equal(arsenalSourceLabel('github'), '现装')
  assert.equal(arsenalSourceLabel('manual'), '现装')
  assert.equal(arsenalSourceLabel(undefined), undefined)
  assert.equal(arsenalSourceLabel(undefined, 'cyber-scan'), '内嵌')
  assert.equal(arsenalSourceLabel(undefined, ''), undefined)
})
