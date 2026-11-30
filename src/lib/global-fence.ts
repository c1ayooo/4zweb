// The instance fence page's reading logic (spec #1 工单3/#9). Pure functions:
// the page renders, these decide list transformations, validation and the
// labels the audit table shows — so the rules have tests without a DOM.

import type { FenceBuiltinRow, FenceHit, GlobalFence, GlobalFenceCommand, GlobalFenceDomain } from './types.ts'

export const COMMAND_ACTION_LABELS: Record<string, string> = {
  deny: '拒绝',
  // 转人工 says what the action does: the row suspends a match for a human
  // call. 待审 stays with hit states, where a review really is pending.
  review: '转人工',
}

export const HIT_SOURCE_LABELS: Record<string, string> = {
  global: '全局',
  builtin: '内置',
  rule: '项目规则',
}

export const HIT_KIND_LABELS: Record<string, string> = {
  command: '命令',
  domain: '域名',
}

export const HIT_ACTION_LABELS: Record<string, string> = {
  block: '拒绝',
  review: '待审',
}

export function emptyGlobalFence(): GlobalFence {
  return {
    enabled_commands: false,
    commands: [],
    enabled_domains: false,
    domains: [],
    enabled_allow_domains: false,
    allow_domains: [],
  }
}

/** The wire omits empty arrays and false switches (Go's omitempty), so a stored
 *  empty fence arrives as `{}`. Fill the lists once at the edge; every
 *  component below can then read them without guards. The default-allow list
 *  is part of the same wire object: a shape rebuilt without it reads every
 *  stored allow row as absent, and the panel then says 已停用 while the
 *  instance is forwarding those hosts. */
export function normalizeClientFence(raw: Partial<GlobalFence> | undefined): GlobalFence {
  return {
    enabled_commands: raw?.enabled_commands ?? false,
    commands: raw?.commands ?? [],
    enabled_domains: raw?.enabled_domains ?? false,
    domains: raw?.domains ?? [],
    enabled_allow_domains: raw?.enabled_allow_domains ?? false,
    allow_domains: raw?.allow_domains ?? [],
  }
}

/** Enabling a list that already holds rows is the dangerous action: from the
 *  next turn every node refuses (or asks) on a match. Disabling never needs a
 *  confirmation — it is the safe direction and keeps the rows. */
export function needsEnableConfirm(rows: unknown[], enabledAfter: boolean): boolean {
  return enabledAfter && rows.length > 0
}

// ---- builtin group (fork patch 31): the factory command red lines ----

/** The page's reading of the builtin block: `enabled` is the group switch,
 *  `disabled` holds the ids whose row switch is off, `rows` is the factory
 *  list itself — read-only in the console, edited upstream. */
export interface FenceBuiltinState {
  enabled: boolean
  disabled: Set<string>
  rows: FenceBuiltinRow[]
}

/** The wire omits the block and its sub-fields freely (Go omitempty): a
 *  missing block reads as all-on with nothing disabled, missing rows as an
 *  empty list the panel renders as switch and count alone. */
export function normalizeBuiltin(raw: { enabled?: boolean; disabled?: string[]; rows?: FenceBuiltinRow[] } | undefined): FenceBuiltinState {
  return {
    enabled: raw?.enabled ?? true,
    disabled: new Set(raw?.disabled ?? []),
    rows: raw?.rows ?? [],
  }
}

export function withBuiltinEnabled(builtin: FenceBuiltinState, next: boolean): FenceBuiltinState {
  return { ...builtin, enabled: next }
}

/** Toggling one row rewrites the disabled set; the old state stays readable
 *  until the save commits. */
export function withBuiltinRowDisabled(builtin: FenceBuiltinState, id: string, disabled: boolean): FenceBuiltinState {
  const next = new Set(builtin.disabled)
  if (disabled) next.add(id)
  else next.delete(id)
  return { ...builtin, disabled: next }
}

/** The builtin block rides the same PUT as the fence lists, as two top-level
 *  fields (not a nested object). A client that never received the block sends
 *  nothing: absent keys keep the stored values, the same contract as
 *  allow_domains. */
export function builtinSave(builtin: FenceBuiltinState | undefined): { builtin_enabled?: boolean; builtin_disabled?: string[] } {
  if (!builtin) return {}
  return { builtin_enabled: builtin.enabled, builtin_disabled: [...builtin.disabled].sort() }
}

/** Disabling the whole builtin group is the dangerous direction — it waves the
 *  factory red lines through — so that direction alone asks first. Enabling
 *  never does, and per-row switches are granular enough to stay unconfirmed. */
export function needsBuiltinDisableConfirm(enabledAfter: boolean): boolean {
  return !enabledAfter
}

export const BUILTIN_CATEGORY_LABELS: Record<string, string> = {
  disk: '磁盘',
  sysdir: '系统目录',
  avail: '可用性',
  power: '关机重启',
  defense: '节点防护',
  win: 'Windows',
  revshell: '反弹 shell',
  exfil: '外泄',
  target: '目标数据',
}

/** The panel groups in this order; a category the factory list adds later
 *  still renders, appended after the known ones under its raw id. */
const BUILTIN_CATEGORY_ORDER: readonly string[] = ['disk', 'sysdir', 'avail', 'power', 'defense', 'win', 'revshell', 'exfil', 'target']

export function groupBuiltinRows(rows: FenceBuiltinRow[]): [string, FenceBuiltinRow[]][] {
  const buckets = new Map<string, FenceBuiltinRow[]>()
  for (const row of rows) {
    const bucket = buckets.get(row.category)
    if (bucket) bucket.push(row)
    else buckets.set(row.category, [row])
  }
  const known = BUILTIN_CATEGORY_ORDER.filter((c) => buckets.has(c)).map((c) => [c, buckets.get(c)!] as [string, FenceBuiltinRow[]])
  const extra = [...buckets.keys()].filter((c) => !BUILTIN_CATEGORY_ORDER.includes(c)).map((c) => [c, buckets.get(c)!] as [string, FenceBuiltinRow[]])
  return [...known, ...extra]
}

function newID(): string {
  // A client-side id is a placeholder; the server assigns the stable one. It
  // exists only so React keys and inline edits have an identity before save.
  return `draft-${Math.random().toString(36).slice(2, 10)}`
}

/** The wire shape: a client-side placeholder id is dropped so the server can
 *  assign the stable one. Saved rows keep their id verbatim. A fence that
 *  never carried the default-allow list sends no list at all: the server reads
 *  an absent key as "keep the stored rows" and an empty array as "clear them". */
export function forSave(fence: GlobalFence): GlobalFence {
  const clean = (id: string) => (id.startsWith('draft-') ? '' : id)
  return {
    ...fence,
    commands: fence.commands.map((row) => ({ ...row, id: clean(row.id) })),
    domains: fence.domains.map((row) => ({ ...row, id: clean(row.id) })),
    ...(fence.allow_domains
      ? { allow_domains: fence.allow_domains.map((row) => ({ ...row, id: clean(row.id) })) }
      : {}),
  }
}

export function withCommandAdded(fence: GlobalFence, row: Omit<GlobalFenceCommand, 'id'>): GlobalFence {
  return { ...fence, commands: [...fence.commands, { ...row, id: newID() }] }
}

export function withCommandUpdated(fence: GlobalFence, id: string, patch: Partial<GlobalFenceCommand>): GlobalFence {
  return {
    ...fence,
    commands: fence.commands.map((row) => (row.id === id ? { ...row, ...patch, id: row.id } : row)),
  }
}

export function withCommandRemoved(fence: GlobalFence, id: string): GlobalFence {
  return { ...fence, commands: fence.commands.filter((row) => row.id !== id) }
}

export function withDomainAdded(fence: GlobalFence, row: GlobalFenceDomain): GlobalFence {
  return { ...fence, domains: [...fence.domains, { host: row.host, id: newID() }] }
}

export function withAllowDomainAdded(fence: GlobalFence, row: GlobalFenceDomain): GlobalFence {
  const allow = fence.allow_domains ?? []
  return { ...fence, allow_domains: [...allow, { host: row.host, id: newID() }] }
}

export function withDomainUpdated(fence: GlobalFence, id: string, patch: Partial<GlobalFenceDomain>): GlobalFence {
  return {
    ...fence,
    domains: fence.domains.map((row) => (row.id === id ? { ...row, ...patch, id: row.id } : row)),
  }
}

export function withDomainRemoved(fence: GlobalFence, id: string): GlobalFence {
  return { ...fence, domains: fence.domains.filter((row) => row.id !== id) }
}

export function withAllowDomainRemoved(fence: GlobalFence, id: string): GlobalFence {
  return { ...fence, allow_domains: (fence.allow_domains ?? []).filter((row) => row.id !== id) }
}

/** Client-side pre-checks only. The server owns the real validation (Go's
 *  regexp is RE2, not this one) — these stop an obviously broken save early,
 *  and the server's refusal is what the page shows otherwise. */
export const MAX_COMMAND_PATTERN = 200
export const MAX_COMMAND_DESC = 200
export const MAX_DOMAIN_HOST = 253

export function commandProblem(pattern: string, desc: string): string | undefined {
  const body = pattern.trim()
  if (!body) return '写一个匹配模式再保存。'
  if (body.length > MAX_COMMAND_PATTERN) return `模式最多 ${MAX_COMMAND_PATTERN} 字节。`
  if (desc.trim().length > MAX_COMMAND_DESC) return `说明最多 ${MAX_COMMAND_DESC} 字节。`
  return undefined
}

export function domainProblem(host: string): string | undefined {
  const body = host.trim().toLowerCase()
  if (!body) return '写一个域名或网段再保存。'
  if (body.length > MAX_DOMAIN_HOST) return `域名最多 ${MAX_DOMAIN_HOST} 字节。`
  if (body.includes('://')) return '只写域名、IP 或 CIDR：不要带协议。'
  if (/[?#@\s]/.test(body)) return '只写域名、IP 或 CIDR：不要路径、参数或空白。'
  if (body.includes('/')) {
    // A CIDR row: the slash is the range separator, not a path. The server
    // parses it with net.ParseCIDR; this only stops an obvious typo.
    if (!/^[0-9a-f:.]+\/\d{1,3}$/i.test(body)) return 'CIDR 写法应为 10.0.0.0/8 或 fd00::/8。'
    return undefined
  }
  if (body.includes(':')) return '只写域名、IP 或 CIDR：端口不在规则里匹配。'
  return undefined
}

export function hitSourceLabel(source: string): string {
  return HIT_SOURCE_LABELS[source] ?? '未记录'
}

export function hitKindLabel(kind: string): string {
  return HIT_KIND_LABELS[kind] ?? kind
}

/** The action column: a review row says 待审 until its state settles. */
export function hitActionLabel(hit: Pick<FenceHit, 'action' | 'state'>): string {
  if (hit.action === 'review') {
    if (hit.state === 'approved') return '已批准'
    if (hit.state === 'rejected') return '已拒绝'
    if (hit.state === 'expired') return '已过期'
    return '待审'
  }
  return HIT_ACTION_LABELS[hit.action] ?? '拒绝'
}

/** What the rule column shows: the row's own text, else the id. */
export function hitRuleText(hit: Pick<FenceHit, 'rule_text' | 'rule_id'>): string {
  return hit.rule_text && hit.rule_text.trim() ? hit.rule_text : hit.rule_id
}
