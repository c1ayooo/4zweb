// The asset page's reading logic (spec #1 工单6/#7). Pure functions only: the
// table and the detail panel render, these decide — so the filters and the
// three-state reading have tests without a DOM.

import type { AssetHoneypot, AssetHoneypotMatch, AssetRow } from './types.ts'

/** The fence chips the page filters by. `unregistered` means the engagement
 *  has no asset record for the row (未登记) — never "out of fence". */
export type FenceFilter = '' | 'in_fence' | 'pending' | 'denied' | 'unregistered'

export function fenceStateOf(row: Pick<AssetRow, 'fence'>): Exclude<FenceFilter, ''> {
  switch (row.fence) {
    case 'in_fence':
    case 'pending':
    case 'denied':
      return row.fence
    default:
      return 'unregistered'
  }
}

export const FENCE_LABELS: Record<Exclude<FenceFilter, ''>, string> = {
  in_fence: '围栏内',
  pending: '待审',
  denied: '已拒',
  unregistered: '未登记',
}

/** Fence chip variant per state: pending is the one that needs the operator. */
export function fenceVariant(fence: string | undefined): 'success' | 'warning' | 'destructive' | 'muted' {
  switch (fence) {
    case 'in_fence':
      return 'success'
    case 'pending':
      return 'warning'
    case 'denied':
      return 'destructive'
    default:
      return 'muted'
  }
}

/** The honest three-state test reading (mirrors the server's derivation). */
export const TESTED_LABELS: Record<string, { label: string; variant: 'muted' | 'secondary' | 'success' }> = {
  untouched: { label: '未触达', variant: 'muted' },
  reached: { label: '已触达', variant: 'secondary' },
  concluded: { label: '有结论', variant: 'success' },
}

export function testedOf(row: Pick<AssetRow, 'tested'>): { label: string; variant: 'muted' | 'secondary' | 'success' } {
  // An unknown value is the server's, not ours: say 未知 instead of claiming
  // a state it never reported.
  return TESTED_LABELS[row.tested] ?? { label: '未知', variant: 'muted' }
}

/** "2xx 12 · 4xx 3 · error 1" — a compact shape, buckets only. */
export function statusSummary(statuses: Record<string, number> | undefined): string {
  if (!statuses) return ''
  const order = ['2xx', '3xx', '4xx', '5xx', 'error', 'none']
  const parts: string[] = []
  for (const bucket of order) {
    const n = statuses[bucket]
    if (n) parts.push(`${bucket} ${n}`)
  }
  return parts.join(' · ')
}

export interface AssetTableFilter {
  query: string
  fence: FenceFilter
  /** Exact tag match; empty means no tag filter. */
  tag?: string
}

/** Search matches the row key and any observed host; the fence chip narrows
 *  by the row's own standing; the tag filter is an exact label match. */
export function filterAssetRows(rows: AssetRow[], filter: AssetTableFilter): AssetRow[] {
  const needle = filter.query.trim().toLowerCase()
  return rows.filter((row) => {
    if (filter.fence && fenceStateOf(row) !== filter.fence) return false
    if (filter.tag && !(row.tags ?? []).includes(filter.tag)) return false
    if (!needle) return true
    if (row.key.toLowerCase().includes(needle)) return true
    return row.hosts.some((host) => host.toLowerCase().includes(needle))
  })
}

/** The one confirmation copy for both membership directions, shared by the
 *  asset sheet and the graph inspector. A pending row was never in the fence,
 *  so its leave action is a rejection, not a removal. */
export interface FenceConfirmCopy {
  title: string
  description: string
  confirmLabel: string
  destructive?: boolean
}

export function fenceActionConfirm(action: 'join' | 'leave', key: string, fence?: string): FenceConfirmCopy {
  if (action === 'join') {
    return {
      title: `将 ${key} 加入围栏？`,
      description: '加入后写入放行规则，并建立「继续测试」意图、通知指挥官；此后对该资产的请求按围栏内处理。',
      confirmLabel: '加入围栏',
    }
  }
  if (fence === 'pending') {
    return {
      title: `拒绝 ${key}？`,
      description: '拒绝后资产标记为不在授权范围，停测指令生效；之后对它的请求按围栏外处理，不再进入待审。',
      confirmLabel: '拒绝',
      destructive: true,
    }
  }
  return {
    title: `将 ${key} 移出围栏？`,
    description:
      '移出后系统会登记一条停测指令并停掉这个资产正在运行的意图；之后对它的请求按围栏外处理，停测之后才到达的事实会被标注为「停测后」，而不是当作已有结论。',
    confirmLabel: '移出围栏',
    destructive: true,
  }
}

/** Every tag the table can filter by, in first-seen order. */
export function allAssetTags(rows: AssetRow[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const row of rows) {
    for (const tag of row.tags ?? []) {
      if (seen.has(tag)) continue
      seen.add(tag)
      out.push(tag)
    }
  }
  return out
}

/** The kind label the table shows next to a key: a CIDR range is not a
 *  hostname row and must not read like one. */
export function kindLabel(kind: string): string {
  switch (kind) {
    case 'range':
      return '网段'
    case 'host':
      return 'IP'
    case 'service':
      return '端口'
    default:
      return '域名'
  }
}

/** The honeypot field vocabulary as the operator reads it: the engine's
 *  signature condition names, translated. `banner` stays technical. */
const HONEYPOT_FIELD_LABELS: Record<string, string> = {
  port: '端口',
  banner: 'banner',
  http_title: 'HTTP 标题',
  http_body: 'HTTP 正文',
  cert_subject: '证书主题',
  cert_issuer: '证书颁发者',
}

/** The one badge label; the block heading uses the same word. */
export const HONEYPOT_LABEL = '疑似蜜罐'

/** Two fixed decimals, the one score formatting every surface uses. */
export function honeypotScore(score: number): string {
  return score.toFixed(2)
}

/** The table row's badge; absent means no hint — never a zero-score badge. */
export function honeypotBadge(hint: AssetHoneypot | undefined): { label: string; title: string } | undefined {
  if (!hint || hint.targets.length === 0) return undefined
  const all = hint.targets.flatMap((target) => target.hits.map((hit) => hit.name || hit.id))
  const names = all.slice(0, 3)
  const suffix = all.length > names.length ? ` 等 ${all.length} 条` : ''
  const title = names.length > 0 ? `最高 ${honeypotScore(hint.score)} · ${names.join('、')}${suffix}` : `最高 ${honeypotScore(hint.score)}`
  return { label: HONEYPOT_LABEL, title }
}

/** One evidence line: which observed field matched, and what it matched. */
export function honeypotMatchLabel(match: AssetHoneypotMatch): string {
  const field = HONEYPOT_FIELD_LABELS[match.field] ?? match.field
  return `${field}：${match.value || match.pattern}`
}
