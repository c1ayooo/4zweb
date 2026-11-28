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

/** One row's identity. An instance fingerprint shares its file with the other
 *  fingerprints in it, so its name is what tells them apart. */
export function ruleKey(rule: Rule): string {
  if (rule.origin !== 'instance') return `${rule.kind}:${rule.name}`
  return rule.kind === 'finger' ? `${rule.path}#${rule.name}` : String(rule.path)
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
