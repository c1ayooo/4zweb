// 审批统一入口（审批页三格 + 态势页快捷面板）共用的纯逻辑：徽标的诚实计数
// 与队列的前三条裁剪。只做算术与状态分档，不发请求、不持有轮询。
import type { FencePendingAsset, GuardrailPending } from './types.ts'

/**
 * The header badge's answer, honest in all directions:
 *  - a guardrail read that came back `unavailable` (守门未启用) is a
 *    configuration state: it contributes nothing to the total and is flagged so
 *    the panel can say so — it is never counted as a silent zero;
 *  - a failed read makes any total a guess, so the badge falls back to 「!」;
 *  - a queue that has not answered yet (no data, no error) is a loading state,
 *    not a failure and not an empty queue: the badge stays quiet until both
 *    queues have actually answered;
 *  - zero everywhere means no number at all.
 */
export function approvalsBadge({
  guardrail,
  guardrailError,
  fenceRows,
  fenceError,
}: {
  guardrail?: GuardrailPending | null
  guardrailError?: string
  fenceRows?: FencePendingAsset[]
  fenceError?: string
}): { kind: 'none' | 'count' | 'failed' | 'loading'; total: number; guardrailUnavailable: boolean } {
  const guardrailUnavailable = guardrail?.state === 'unavailable'
  const failed = Boolean(guardrailError || fenceError)
  if (failed) return { kind: 'failed', total: 0, guardrailUnavailable }
  // 没读到（undefined）且没有报错 = 还在读：不装作失败，也不装作空。
  const loading = !guardrail || !fenceRows
  if (loading) return { kind: 'loading', total: 0, guardrailUnavailable }
  const total = (guardrailUnavailable ? 0 : (guardrail.count ?? 0)) + fenceRows.length
  return { kind: total > 0 ? 'count' : 'none', total, guardrailUnavailable }
}

/** The narrow panel shows the first `max` rows and one 「还有 N 条」 jump. */
export function queueSlice<T>(rows: T[], max: number): { shown: T[]; remaining: number } {
  return { shown: rows.slice(0, Math.max(0, max)), remaining: Math.max(0, rows.length - max) }
}

/**
 * The restart-class confirmation the approvals hub asks before it saves the
 * judge's provider, as one constant so tests pin the exact wording: the
 * consequence (local host restarts, running runs are interrupted) is the thing
 * the operator must see before clicking through, not a footnote after it.
 */
export const guardrailRestartConfirm = {
  title: '保存裁判决策并重启宿主？',
  description: '裁判决策是重启类配置：保存后本机宿主会立即按新配置重启，在跑的 run 会中断。',
  confirmLabel: '保存并重启',
} as const

/**
 * Can the operator pick the jev/hybrid judge? Radix 的收起态下拉在渲染测试里
 * 不渲染条目，置灰与否就下沉成这个纯判定：显式 false（无凭据）才锁，
 * true 与字段缺席（旧宿主没有投影）都放行——未知不等于缺失。
 */
export function guardrailJudgeJevReady(jevConfigured?: boolean): boolean {
  return jevConfigured !== false
}
