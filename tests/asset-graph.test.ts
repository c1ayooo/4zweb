import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ASSET_FACT_KINDS,
  assetFenceOf,
  assetKindLabel,
  assetSubtreeIds,
  buildAssetGraphModel,
  buildAssetOverviewModel,
  clusterRadiusOf,
  filterAssetModel,
} from '../src/lib/asset-graph.ts'
import type { AssetGraph } from '../src/lib/types.ts'

function graph(over: Partial<AssetGraph>): AssetGraph {
  return { root: 'asset:project', nodes: [], edges: [], totals: {}, unlinked_vulns: 0, ...over }
}

// The tree is rooted at the project card: the one pill the layered layout
// anchors on, no fence of its own, and an empty fence reads 未登记 rather
// than "outside".
test('the root card and the fence normalization', () => {
  const model = buildAssetGraphModel(
    graph({
      nodes: [
        { id: 'asset:project', kind: 'project', label: '验收项目' },
        { id: 'asset:row:example.com', kind: 'domain', label: 'example.com', fence: 'in_fence' },
        { id: 'asset:row:10.0.0.0/8', kind: 'range', label: '10.0.0.0/8' },
        { id: 'asset:host:www.example.com', kind: 'host', label: 'www.example.com', fence: '' },
        { id: 'asset:service:www.example.com:443', kind: 'service', label: ':443 nginx', host: 'www.example.com' },
        { id: 'asset:url:https://www.example.com/a', kind: 'url', label: '/a', url: 'https://www.example.com/a' },
      ],
      edges: [
        { id: 'e1', source: 'asset:project', target: 'asset:row:example.com', kind: 'contains' },
        { id: 'e2', source: 'asset:project', target: 'asset:row:10.0.0.0/8', kind: 'contains' },
        { id: 'e3', source: 'asset:row:example.com', target: 'asset:host:www.example.com', kind: 'contains' },
        { id: 'e4', source: 'asset:host:www.example.com', target: 'asset:service:www.example.com:443', kind: 'contains' },
        { id: 'e5', source: 'asset:service:www.example.com:443', target: 'asset:url:https://www.example.com/a', kind: 'contains' },
      ],
    }),
  )
  const root = model.byId.get('asset:project')
  assert.equal(root?.type, 'project')
  assert.equal(root?.fence, undefined)
  assert.equal(model.byId.get('asset:row:example.com')?.fence, 'in_fence')
  assert.equal(model.byId.get('asset:row:10.0.0.0/8')?.fence, 'unregistered')
  assert.equal(model.byId.get('asset:host:www.example.com')?.fence, 'unregistered')
  // The layered columns: card 0 → row 1 → host 2 → interface 3 → URL 4.
  assert.equal(model.byId.get('asset:row:example.com')?.depth, 1)
  assert.equal(model.byId.get('asset:host:www.example.com')?.depth, 2)
  assert.equal(model.byId.get('asset:service:www.example.com:443')?.depth, 3)
  assert.equal(model.byId.get('asset:url:https://www.example.com/a')?.depth, 4)
  assert.equal(model.maxDepth, 4)
  assert.ok(model.edges.every((e) => e.kind === 'brief'))
  assert.equal(model.byId.get('asset:host:www.example.com')?.degree, 2)
})

// An edge naming a node the response did not carry is dropped: the canvas must
// not draw a line into nothing.
test('dangling edges are skipped', () => {
  const model = buildAssetGraphModel(
    graph({
      nodes: [{ id: 'asset:project', kind: 'project', label: '项目' }],
      edges: [{ id: 'e1', source: 'asset:project', target: 'asset:host:gone', kind: 'contains' }],
    }),
  )
  assert.equal(model.edges.length, 0)
  assert.equal(model.edgesById.size, 0)
})

// 只看这棵子树: focusing keeps exactly the node's subtree and rebuilds the
// indexes, so panels and list views read the focused tree.
test('subtree focus keeps the branch and drops the rest', () => {
  const full = buildAssetGraphModel(
    graph({
      nodes: [
        { id: 'asset:project', kind: 'project', label: '项目' },
        { id: 'asset:row:a.example', kind: 'domain', label: 'a.example' },
        { id: 'asset:row:b.example', kind: 'domain', label: 'b.example' },
        { id: 'asset:host:h1', kind: 'host', label: 'h1' },
        { id: 'asset:service:s1', kind: 'service', label: ':443' },
      ],
      edges: [
        { id: 'e1', source: 'asset:project', target: 'asset:row:a.example', kind: 'contains' },
        { id: 'e2', source: 'asset:project', target: 'asset:row:b.example', kind: 'contains' },
        { id: 'e3', source: 'asset:row:a.example', target: 'asset:host:h1', kind: 'contains' },
        { id: 'e4', source: 'asset:host:h1', target: 'asset:service:s1', kind: 'contains' },
      ],
    }),
  )
  const seed = 'asset:row:a.example'
  // The closure is self + descendants only: the project card stays out of a
  // focused view on purpose (the header already says 只看这棵子树).
  const focused = filterAssetModel(full, assetSubtreeIds(full, seed))
  assert.deepEqual(
    focused.nodes.map((n) => n.label).sort(),
    [':443', 'a.example', 'h1'],
  )
  assert.equal(focused.edges.length, 2)
  assert.equal(focused.byId.get('asset:row:b.example'), undefined)
  assert.deepEqual(focused.incoming.get('asset:host:h1'), ['asset:row:a.example'])
  assert.ok(focused.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y)))
})

// 星团的下游闭包：自己 + 全部后代；未知 id 得空集而不是抛错。这是点击放大
// 与「只看这棵子树」共用的集合——chain.ts 的 subtree() 只走 premise/intent
// 边，资产层级边是 brief，它从来不是这里的答案。
test('assetSubtreeIds collects the whole downstream and keeps the seed', () => {
  const full = buildAssetGraphModel(
    graph({
      nodes: [
        { id: 'asset:project', kind: 'project', label: '项目' },
        { id: 'asset:row:a.example', kind: 'domain', label: 'a.example' },
        { id: 'asset:row:b.example', kind: 'domain', label: 'b.example' },
        { id: 'asset:host:h1', kind: 'host', label: 'h1' },
        { id: 'asset:service:s1', kind: 'service', label: ':443' },
        { id: 'asset:url:u1', kind: 'url', label: '/a' },
      ],
      edges: [
        { id: 'e1', source: 'asset:project', target: 'asset:row:a.example', kind: 'contains' },
        { id: 'e2', source: 'asset:project', target: 'asset:row:b.example', kind: 'contains' },
        { id: 'e3', source: 'asset:row:a.example', target: 'asset:host:h1', kind: 'contains' },
        { id: 'e4', source: 'asset:host:h1', target: 'asset:service:s1', kind: 'contains' },
        { id: 'e5', source: 'asset:service:s1', target: 'asset:url:u1', kind: 'contains' },
      ],
    }),
  )
  const ids = assetSubtreeIds(full, 'asset:row:a.example')
  assert.equal(ids.size, 4)
  for (const id of ['asset:row:a.example', 'asset:host:h1', 'asset:service:s1', 'asset:url:u1']) {
    assert.ok(ids.has(id), id)
  }
  assert.equal(ids.has('asset:row:b.example'), false)
  assert.equal(ids.has('asset:project'), false)
  assert.equal(assetSubtreeIds(full, 'asset:nope').size, 0)
  assert.equal(assetSubtreeIds(full, '').size, 0)
})

// 星团总览：每个顶级资产折成一团星——kind/围栏原样保留（配色照读），规模
// 按下游资产数放大，边只剩 项目 → 星团；子树在聚焦之后才回到画布。
test('the overview folds the tree into one cluster per top-level asset', () => {
  const full = buildAssetGraphModel(
    graph({
      nodes: [
        { id: 'asset:project', kind: 'project', label: '项目' },
        { id: 'asset:row:a.example', kind: 'domain', label: 'a.example', fence: 'in_fence' },
        { id: 'asset:row:b.example', kind: 'range', label: '10.0.0.0/8' },
        { id: 'asset:host:h1', kind: 'host', label: 'h1' },
        { id: 'asset:service:s1', kind: 'service', label: ':443' },
      ],
      edges: [
        { id: 'e1', source: 'asset:project', target: 'asset:row:a.example', kind: 'contains' },
        { id: 'e2', source: 'asset:project', target: 'asset:row:b.example', kind: 'contains' },
        { id: 'e3', source: 'asset:row:a.example', target: 'asset:host:h1', kind: 'contains' },
        { id: 'e4', source: 'asset:host:h1', target: 'asset:service:s1', kind: 'contains' },
      ],
    }),
  )
  const overview = buildAssetOverviewModel(
    graph({
      nodes: [
        { id: 'asset:project', kind: 'project', label: '项目' },
        { id: 'asset:row:a.example', kind: 'domain', label: 'a.example', fence: 'in_fence' },
        { id: 'asset:row:b.example', kind: 'range', label: '10.0.0.0/8' },
        { id: 'asset:host:h1', kind: 'host', label: 'h1' },
        { id: 'asset:service:s1', kind: 'service', label: ':443' },
      ],
      edges: [
        { id: 'e1', source: 'asset:project', target: 'asset:row:a.example', kind: 'contains' },
        { id: 'e2', source: 'asset:project', target: 'asset:row:b.example', kind: 'contains' },
        { id: 'e3', source: 'asset:row:a.example', target: 'asset:host:h1', kind: 'contains' },
        { id: 'e4', source: 'asset:host:h1', target: 'asset:service:s1', kind: 'contains' },
      ],
    }),
  )
  assert.equal(overview.nodes.length, 3)
  const domain = overview.byId.get('asset:row:a.example')
  assert.equal(domain?.type, 'fact')
  assert.equal(domain?.kind, 'domain')
  assert.equal(domain?.fence, 'in_fence')
  // 星数 = 下游资产数（h1 + s1），规模半径同步放大且进命中测试（quadtree 的
  // radiusOf 对 w > 0 的域名/网段直接取 w）。
  assert.equal(domain?.degree, 2)
  assert.equal(domain?.w, clusterRadiusOf(2))
  assert.equal(domain?.h, 0)
  assert.equal(overview.byId.get('asset:row:b.example')?.degree, 0)
  assert.equal(overview.edges.length, 2)
  assert.ok(overview.edges.every((e) => e.source === 'asset:project'))
  // 聚焦仍然从整树取子树：overview 只负责总览层这一帧。
  const zoomed = filterAssetModel(full, assetSubtreeIds(full, 'asset:row:a.example'))
  assert.deepEqual(zoomed.nodes.map((n) => n.label).sort(), [':443', 'a.example', 'h1'])
})

test('clusterRadiusOf scales with children and stays bounded', () => {
  assert.equal(clusterRadiusOf(0), 16)
  assert.ok(clusterRadiusOf(5) > clusterRadiusOf(1))
  assert.equal(clusterRadiusOf(500), clusterRadiusOf(22))
  assert.equal(clusterRadiusOf(-3), 16)
})

test('asset kind vocabulary and missing-data fallback', () => {
  assert.ok(ASSET_FACT_KINDS.has('url'))
  assert.ok(ASSET_FACT_KINDS.has('domain'))
  assert.equal(assetKindLabel('project'), '项目')
  assert.equal(assetKindLabel('domain'), '域名')
  assert.equal(assetKindLabel('service'), '接口')
  assert.equal(assetKindLabel('url'), 'URL')
  assert.equal(assetKindLabel('mystery'), '资产')
  assert.equal(assetFenceOf({ kind: 'service' }), undefined)
  assert.equal(assetFenceOf({ kind: 'domain' }), 'unregistered')
  assert.equal(assetFenceOf({ kind: 'domain', fence: 'pending' }), 'pending')
  assert.equal(assetFenceOf({ kind: 'project' }), undefined)
  const empty = buildAssetGraphModel(undefined)
  assert.equal(empty.nodes.length, 0)
  assert.equal(empty.maxDepth, 0)
})

// A domain, a range and a host are named identities: their label belongs on
// the map at any zoom (the "信息量太少" reading). url/service stay behind
// hover — there can be many, and the hover card already names them.
test('named asset identities are labelled at every zoom; url and service are not', async () => {
  const { assetNamedKind } = await import('../src/graph/model.ts')
  assert.equal(assetNamedKind('domain'), true)
  assert.equal(assetNamedKind('range'), true)
  assert.equal(assetNamedKind('host'), true)
  assert.equal(assetNamedKind('url'), false)
  assert.equal(assetNamedKind('service'), false)
  assert.equal(assetNamedKind(undefined), false)
  // The project card and the fact kinds keep their own labelling rules.
  assert.equal(assetNamedKind('project'), false)
  assert.equal(assetNamedKind('vuln'), false)
})

// 点击即消失：决定落地后该行立刻从列表移除；"已被处理"不是错误——同样移除并
// 给一句说明，而不是把旧行留在列表里等轮询。组件在 vite 测试服务里加载（tsx）。

let server: Awaited<ReturnType<typeof createTestServer>>
let isAlreadyHandled: (error: string | undefined) => boolean
let removeRowById: (rows: { id: string }[], id: string) => { id: string }[]

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  const module = await server.ssrLoadModule('/src/components/FencePendingCard.tsx')
  isAlreadyHandled = module.isAlreadyHandled
  removeRowById = module.removeRowById
})

after(async () => {
  await server?.close()
})

test('decided rows leave the list immediately and already-handled is success', () => {
  const rows = [
    { id: 'as_a', key: 'a.example' },
    { id: 'as_b', key: 'b.example' },
  ]
  const after = removeRowById(rows as never, 'as_a')
  assert.equal(after.length, 1)
  assert.equal(after[0].id, 'as_b')
  assert.equal(removeRowById(rows as never, 'as_missing').length, 2, 'unknown id leaves the list alone')
  assert.equal(isAlreadyHandled('该资产不在待审状态（可能已被处理）'), true)
  assert.equal(isAlreadyHandled('资产不存在'), false)
  assert.equal(isAlreadyHandled(undefined), false)
})

import { after, before } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createTestServer } from './helpers/vite.ts'
