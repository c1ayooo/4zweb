// The asset tree's model builder (spec #1 工单7-9/#8, the operator's aligned
// revision). The server sends the project-rooted hierarchy; this module turns
// it into the GraphModel the existing canvas, toolbar, minimap and list view
// already draw — the layered tidy-tree layout makes it read left-to-right and
// symmetric, exactly like the engagement graph's 链路树.
//
// Node vocabulary: the asset kinds (domain / range / host / service / url)
// ride the fact node style; the root is the project card — the one pill the
// layered layout anchors on. Fence standing, when present, is the fill
// (nodeColor in graph/render.ts), so "inside / waiting / refused / no record"
// reads before the taxonomy.

import type { GraphEdge, GraphModel, GraphNode } from '@/graph/model'
import type { AssetGraph, AssetGraphNode } from './types.ts'

export const ASSET_FACT_KINDS: ReadonlySet<string> = new Set([
  'domain',
  'range',
  'host',
  'service',
  'url',
])

/** The label the list view and the node panel show for one asset kind. */
export function assetKindLabel(kind: string | undefined): string {
  switch (kind) {
    case 'project':
      return '项目'
    case 'domain':
      return '域名'
    case 'range':
      return '网段'
    case 'host':
      return '主机'
    case 'service':
      return '接口'
    case 'url':
      return 'URL'
    default:
      return '资产'
  }
}

export function assetRowNodeID(key: string): string {
  return `asset:row:${key}`
}

/** Normalize the fence standing for drawing: an asset row with no stored
 *  standing is 未登记, never "outside the fence" (the rule table is not here).
 *  The project card carries no fence. */
export function assetFenceOf(node: { fence?: string; kind?: string }): string | undefined {
  if (node.kind === 'project') return undefined
  if (node.fence) return node.fence
  if (node.kind === 'domain' || node.kind === 'range' || node.kind === 'host') return 'unregistered'
  return undefined
}

/** Deterministic opening positions, so a reload does not reshuffle the map.
 *  The layered layout owns the final picture; these only seed it. */
function ringPosition(id: string, index: number, total: number): { x: number; y: number } {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const angle = (index / Math.max(total, 1)) * Math.PI * 2
  const ring = 120 + Math.sqrt(index + 1) * 66
  return {
    x: Math.cos(angle) * ring + (((h >>> 0) / 4294967295) - 0.5) * 70,
    y: Math.sin(angle) * ring + ((((h >>> 8) >>> 0) / 4294967295) - 0.5) * 70,
  }
}

/** Build the canvas model. `data` may be absent while the first read is in
 *  flight; the empty model keeps the canvas mounted without inventing nodes. */
export function buildAssetGraphModel(data: AssetGraph | undefined): GraphModel {
  const incoming = new Map<string, string[]>()
  const outgoing = new Map<string, string[]>()
  const byId = new Map<string, GraphNode>()
  const edgesById = new Map<string, GraphEdge>()
  if (!data) {
    return emptyModel(byId, edgesById, incoming, outgoing)
  }
  const rootID = data.root || 'asset:project'
  const nodes: GraphNode[] = data.nodes.map((n, index) => {
    const type: GraphNode['type'] = n.id === rootID ? 'project' : 'fact'
    const position = ringPosition(n.id, index, data.nodes.length)
    return {
      id: n.id,
      type,
      label: n.label,
      sub: n.sub,
      kind: n.kind,
      fence: assetFenceOf(n),
      x: position.x,
      y: position.y,
      vx: 0,
      vy: 0,
      degree: 0,
      w: 0,
      h: 0,
      depth: 0,
      orderTime: `${String(index).padStart(6, '0')}`,
    }
  })
  for (const node of nodes) byId.set(node.id, node)

  const edges: GraphEdge[] = []
  for (const e of data.edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) continue
    // Both relations are structural, so both draw as the grey containment
    // line and the layered layout can place them as tree edges. The relation's
    // own name lives in the node panel, not on the canvas.
    const edge: GraphEdge = { id: e.id, source: e.source, target: e.target, kind: 'brief' }
    edges.push(edge)
    edgesById.set(edge.id, edge)
    const out = outgoing.get(e.source) ?? []
    out.push(e.target)
    outgoing.set(e.source, out)
    const inc = incoming.get(e.target) ?? []
    inc.push(e.source)
    incoming.set(e.target, inc)
  }
  for (const node of nodes) {
    node.degree = (incoming.get(node.id)?.length ?? 0) + (outgoing.get(node.id)?.length ?? 0)
  }
  // Depth: hops from the project card. The layered layout derives its own
  // columns, but the depth still orders the keyboard ring and the minimap.
  const roots = nodes.filter((n) => (incoming.get(n.id)?.length ?? 0) === 0)
  let maxDepth = 0
  const queue = roots.map((n) => n.id)
  const seen = new Set(queue)
  for (const node of roots) node.depth = 0
  while (queue.length > 0) {
    const id = queue.shift() as string
    const depth = byId.get(id)?.depth ?? 0
    if (depth > maxDepth) maxDepth = depth
    for (const next of outgoing.get(id) ?? []) {
      if (seen.has(next)) continue
      seen.add(next)
      const child = byId.get(next)
      if (child) child.depth = depth + 1
      queue.push(next)
    }
  }
  return { nodes, edges, byId, maxDepth, edgesById, stepByIntent: new Map(), factsById: new Map(), incoming, outgoing }
}

/** 只看这棵子树: keep one node's subtree (itself + everything downstream) and
 *  drop the rest, rebuilding the indexes so panels and list views read the
 *  focused tree, not the hidden one. */
export function filterAssetModel(model: GraphModel, ids: ReadonlySet<string>): GraphModel {
  const nodes = model.nodes.filter((n) => ids.has(n.id))
  const edges = model.edges.filter((e) => ids.has(e.source) && ids.has(e.target))
  const byId = new Map(nodes.map((n) => [n.id, n] as const))
  const edgesById = new Map(edges.map((e) => [e.id, e] as const))
  const incoming = new Map<string, string[]>()
  const outgoing = new Map<string, string[]>()
  for (const e of edges) {
    const out = outgoing.get(e.source) ?? []
    out.push(e.target)
    outgoing.set(e.source, out)
    const inc = incoming.get(e.target) ?? []
    inc.push(e.source)
    incoming.set(e.target, inc)
  }
  let maxDepth = 0
  for (const node of nodes) {
    if (node.depth > maxDepth) maxDepth = node.depth
  }
  return { nodes, edges, byId, maxDepth, edgesById, stepByIntent: new Map(), factsById: new Map(), incoming, outgoing }
}

/**
 * 一个资产的完整下游：自己 + 全部后代（域名 → 主机 → 接口 → URL）。
 *
 * graph/chain.ts 的 `subtree()` 只沿 premise/intent 边走，而资产层级边是
 * brief——对资产树调用它只会留下种子节点，「只看这棵子树」一直是坏的。这里
 * 沿模型自己的 outgoing 走，星团的点击放大与面板的聚焦共用同一个集合。
 */
export function assetSubtreeIds(model: GraphModel, id: string): ReadonlySet<string> {
  const ids = new Set<string>()
  if (!id || !model.byId.has(id)) return ids
  ids.add(id)
  const queue = [id]
  while (queue.length > 0) {
    const current = queue.shift() as string
    for (const next of model.outgoing.get(current) ?? []) {
      if (ids.has(next)) continue
      ids.add(next)
      queue.push(next)
    }
  }
  return ids
}

/** 星团星图的绘制半径：随下挂资产数放大，封顶让一张总览放得下所有域名。 */
export function clusterRadiusOf(stars: number): number {
  return 16 + Math.min(Math.max(stars, 0), 22) * 1.15
}

/**
 * 星团总览模型：项目卡片 + 每个顶级资产（域名/网段/独立主机）一个星团。
 *
 * 星团仍是 fact 节点（kind 保留，围栏色照读），只有两处不同：
 *  - `degree` 写成下游资产数——既是星点数，也让 radiusOf 经 clusterRadiusOf
 *    拿到按规模放大的命中/绘制半径（w 同时写入，见 graph/quadtree.ts）；
 *  - 边只有 项目 → 星团，子树在点击放大（assetSubtreeIds + filterAssetModel）
 *    之后才进入画布。
 */
export function buildAssetOverviewModel(data: AssetGraph | undefined): GraphModel {
  const full = buildAssetGraphModel(data)
  const rootID = data?.root || 'asset:project'
  const root = full.byId.get(rootID)
  if (!root) return full
  const clusters: GraphNode[] = []
  const edges: GraphEdge[] = []
  const byId = new Map<string, GraphNode>([[root.id, root]])
  const edgesById = new Map<string, GraphEdge>()
  const incoming = new Map<string, string[]>()
  const outgoing = new Map<string, string[]>([[root.id, []]])
  for (const childID of full.outgoing.get(rootID) ?? []) {
    const child = full.byId.get(childID)
    if (!child) continue
    const descendants = assetSubtreeIds(full, childID)
    const cluster: GraphNode = {
      ...child,
      degree: Math.max(descendants.size - 1, 0),
      w: clusterRadiusOf(Math.max(descendants.size - 1, 0)),
      h: 0,
    }
    clusters.push(cluster)
    byId.set(cluster.id, cluster)
    outgoing.get(root.id)!.push(cluster.id)
    const inc = incoming.get(cluster.id) ?? []
    inc.push(root.id)
    incoming.set(cluster.id, inc)
    const edge: GraphEdge = { id: `overview:${root.id}:${cluster.id}`, source: root.id, target: cluster.id, kind: 'brief' }
    edges.push(edge)
    edgesById.set(edge.id, edge)
  }
  const nodes = [root, ...clusters]
  return {
    nodes,
    edges,
    byId,
    maxDepth: clusters.length > 0 ? 1 : 0,
    edgesById,
    stepByIntent: new Map(),
    factsById: new Map(),
    incoming,
    outgoing,
  }
}

function emptyModel(
  byId: Map<string, GraphNode>,
  edgesById: Map<string, GraphEdge>,
  incoming: Map<string, string[]>,
  outgoing: Map<string, string[]>,
): GraphModel {
  return {
    nodes: [],
    edges: [],
    byId,
    maxDepth: 0,
    edgesById,
    stepByIntent: new Map(),
    factsById: new Map(),
    incoming,
    outgoing,
  }
}
