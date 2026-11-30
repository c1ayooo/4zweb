import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  allAssetTags,
  fenceActionConfirm,
  fenceStateOf,
  fenceVariant,
  filterAssetRows,
  honeypotBadge,
  honeypotMatchLabel,
  kindLabel,
  statusSummary,
  testedOf,
} from '../src/lib/assets.ts'
import type { AssetHoneypot, AssetRow } from '../src/lib/types.ts'

function row(over: Partial<AssetRow>): AssetRow {
  return {
    key: 'example.com',
    kind: 'domain',
    hosts: ['www.example.com'],
    host_count: 1,
    urls: 2,
    requests: 3,
    vulns: 0,
    tested: 'reached',
    ...over,
  }
}

// The fence reading is the asset's standing or "未登记" — never "out of
// fence": a row with no asset record says exactly that.
test('fence state classifies stored standing and the unregistered case', () => {
  assert.equal(fenceStateOf({ fence: 'in_fence' }), 'in_fence')
  assert.equal(fenceStateOf({ fence: 'pending' }), 'pending')
  assert.equal(fenceStateOf({ fence: 'denied' }), 'denied')
  assert.equal(fenceStateOf({}), 'unregistered')
  assert.equal(fenceStateOf({ fence: 'something-new' }), 'unregistered')
  assert.equal(fenceVariant('pending'), 'warning')
  assert.equal(fenceVariant(undefined), 'muted')
})

// The three states are the server's derivation, not a client upgrade:
// untouched / reached / concluded, unknown falls back to untouched.
test('tested labels stay three-state', () => {
  assert.equal(testedOf({ tested: 'untouched' }).label, '未触达')
  assert.equal(testedOf({ tested: 'reached' }).label, '已触达')
  assert.equal(testedOf({ tested: 'concluded' }).label, '有结论')
  assert.equal(testedOf({ tested: 'weird' }).label, '未知')
})

test('status summary is bucketed and ordered', () => {
  assert.equal(statusSummary({ '4xx': 3, '2xx': 12, error: 1 }), '2xx 12 · 4xx 3 · error 1')
  assert.equal(statusSummary({}), '')
  assert.equal(statusSummary(undefined), '')
})

// Search covers the row key and its observed hosts; the fence chip narrows
// independently; both compose.
test('row filtering composes query and fence', () => {
  const rows = [
    row({ key: 'example.com', hosts: ['www.example.com', 'api.example.com'], fence: 'in_fence' }),
    row({ key: 'pending.example', hosts: ['pending.example'], fence: 'pending' }),
    row({ key: '10.0.0.5', kind: 'host', hosts: ['10.0.0.5'] }),
  ]
  assert.equal(filterAssetRows(rows, { query: '', fence: '' }).length, 3)
  assert.deepEqual(
    filterAssetRows(rows, { query: '', fence: 'pending' }).map((r) => r.key),
    ['pending.example'],
  )
  assert.deepEqual(
    filterAssetRows(rows, { query: 'API', fence: '' }).map((r) => r.key),
    ['example.com'],
  )
  assert.deepEqual(
    filterAssetRows(rows, { query: 'example', fence: 'in_fence' }).map((r) => r.key),
    ['example.com'],
  )
  assert.equal(filterAssetRows(rows, { query: 'nothing', fence: '' }).length, 0)
})

// Tags are an exact label filter composed with the query and fence chips;
// the filter options are the distinct labels in first-seen order.
test('row filtering narrows by an exact tag and lists every tag', () => {
  const rows = [
    row({ key: 'a.example', tags: ['被动测绘', '来源:shodan'] }),
    row({ key: 'b.example', tags: ['被动测绘', '来源:fofa'] }),
    row({ key: 'c.example' }),
  ]
  assert.deepEqual(allAssetTags(rows), ['被动测绘', '来源:shodan', '来源:fofa'])
  assert.deepEqual(
    filterAssetRows(rows, { query: '', fence: '', tag: '来源:fofa' }).map((r) => r.key),
    ['b.example'],
  )
  assert.deepEqual(
    filterAssetRows(rows, { query: 'a.', fence: '', tag: '被动测绘' }).map((r) => r.key),
    ['a.example'],
  )
  assert.equal(filterAssetRows(rows, { query: '', fence: '', tag: '不存在' }).length, 0)
  assert.equal(filterAssetRows(rows, { query: '', fence: '' }).length, 3)
})

// Both membership directions share one confirmation copy: join states the
// authorization expansion; leaving a pending row is a rejection, not a
// removal of something that was in the fence.
test('fence confirmations state the right consequence for each direction', () => {
  const join = fenceActionConfirm('join', 'a.example', 'denied')
  assert.match(join.title, /加入围栏/)
  assert.match(join.description, /放行规则/)
  assert.match(join.description, /继续测试/)
  assert.equal(join.destructive, undefined)

  const reject = fenceActionConfirm('leave', 'a.example', 'pending')
  assert.match(reject.title, /拒绝 a\.example/)
  assert.match(reject.description, /不在授权范围/)
  assert.equal(reject.destructive, true)

  const leave = fenceActionConfirm('leave', 'a.example', 'in_fence')
  assert.match(leave.title, /移出围栏/)
  assert.match(leave.description, /停测指令/)
  assert.match(leave.description, /停测后/)
  assert.equal(leave.destructive, true)
})

test('kind labels distinguish ranges and IPs from domains', () => {
  assert.equal(kindLabel('domain'), '域名')
  assert.equal(kindLabel('host'), 'IP')
  assert.equal(kindLabel('range'), '网段')
  assert.equal(kindLabel('service'), '端口')
})

// The honeypot hint is display-only: an absent hint renders no badge, the
// badge names the highest score and signature, and each evidence line says
// which observed field matched. No fact, verdict or authorization is derived.
test('honeypot badge is absent without a hint and names the evidence', () => {
  assert.equal(honeypotBadge(undefined), undefined)
  assert.equal(honeypotBadge({ score: 0.9, targets: [] }), undefined)
  const hint: AssetHoneypot = {
    score: 0.9,
    targets: [{
      target: '10.0.0.5:8080',
      score: 0.9,
      tool: 'gogo',
      run_id: 'r_1',
      at: '2026-12-01T10:00:00Z',
      hits: [{
        id: 'glastopf_default_page',
        name: 'Glastopf',
        confidence: 0.9,
        matches: [{ field: 'http_body', pattern: 'My Resource/', value: 'welcome My Resource/' }],
      }],
    }],
  }
  assert.deepEqual(honeypotBadge(hint), { label: '疑似蜜罐', title: '最高 0.90 · Glastopf' })
  assert.equal(honeypotMatchLabel(hint.targets[0].hits[0].matches[0]), 'HTTP 正文：welcome My Resource/')
})
