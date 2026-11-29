import type { Rule, RulesStatus } from './types'

/** A status kind the shared StatusIndicator and Badge both know. */
export type RuleStatus = 'success' | 'warning' | 'error' | 'idle'

/** The badge variant of each status kind. */
export const RULE_BADGE: Record<RuleStatus, 'success' | 'warning' | 'danger' | 'muted'> = {
  success: 'success',
  warning: 'warning',
  error: 'danger',
  idle: 'muted',
}

/** One row's identity. Built-in POC titles are not unique: several templates
 *  share an info.name, while the id is unique and is what the content endpoint
 *  addresses. Keying a row by its title gives React duplicate keys, whose
 *  surplus fibers survive a list change as detached, unclickable rows. An
 *  instance fingerprint shares its file with the other fingerprints in it, so
 *  its name is what tells them apart. */
export function ruleKey(rule: Rule): string {
  if (rule.origin !== 'instance') {
    return rule.kind === 'poc' ? `poc:${rule.id || rule.name}` : `finger:${rule.name}`
  }
  return rule.kind === 'finger' ? `${rule.path}#${rule.name}` : String(rule.path)
}

/** Rows the library can show, each with a key unique on this page.
 *
 *  A nameless row has no detail to open, so it is hidden. Two rows sharing an
 *  identity (two same-named fingers in one instance file, or a malformed list
 *  with the same POC twice) are disambiguated by their order: duplicate React
 *  keys lose fibers when the list changes, and the leftover DOM rows look
 *  blank and click nothing. Keys of ordinary rows stay stable across reloads. */
export function visibleRules(rules: Rule[]): { rule: Rule; key: string }[] {
  const seen = new Map<string, number>()
  const rows: { rule: Rule; key: string }[] = []
  for (const rule of rules) {
    if (!rule.name.trim()) continue
    const base = ruleKey(rule)
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    rows.push({ rule, key: n === 0 ? base : `${base}#${n}` })
  }
  return rows
}

/** What the node said about an instance rule. A built-in carries no report:
 *  the node started with it. */
export function nodeState(rule: Rule): { label: string; status: RuleStatus } | null {
  if (rule.origin !== 'instance') return null
  switch (rule.state) {
    case 'applied':
      return { label: '已生效', status: 'success' }
    case 'pending':
      return { label: '等节点空闲', status: 'warning' }
    case 'failed':
      return { label: '失败', status: 'error' }
    default:
      return { label: '节点未上报', status: 'idle' }
  }
}

/** The one line under the page name: whether the node reports, and whether
 *  anything is waiting for it. */
export function nodeStatus(
  status: RulesStatus | undefined,
): { label: string; status: RuleStatus } | null {
  if (!status) return null
  if (!status.reported) return { label: '节点未上报', status: 'idle' }
  const state = status.state
  if (!state?.available) return { label: '节点没有扫描引擎', status: 'error' }
  if (state.error) return { label: '规则目录不可读', status: 'error' }
  if (state.pending) return { label: '等节点空闲', status: 'warning' }
  return { label: '节点已上报', status: 'success' }
}
