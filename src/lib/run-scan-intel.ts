// Run-scoped scanner built-in review summary (工单 29-07).
//
// A scan's loot markers and the built-in verify/sniper workers' usage arrive on
// the run's own stream, so the run row can say what the scan's built-in review
// did. It is a lead's research record, not the shell's own review: every string
// this module produces says 线索, and none says 已复核. Absent usage is unknown,
// never a fabricated 0.

import { fmtInt } from './format.ts'
import type { Run, ScanUsage } from './types.ts'

function workerUsageText(usage: ScanUsage | undefined): string {
  if (!usage) return '用量未知（引擎未上报这类调用的 usage）'
  const calls = `${fmtInt(usage.calls)} 次调用`
  if (usage.total_tokens === undefined && usage.input_tokens === undefined && usage.output_tokens === undefined) {
    // The usage events arrived but carried no token numbers: the calls are
    // measured, the spend is not.
    return `用量未知（${calls}，token 未上报）`
  }
  return `用量 入 ${fmtInt(usage.input_tokens ?? 0)} / 出 ${fmtInt(usage.output_tokens ?? 0)} / ${calls}`
}

export interface RunScanIntelSummary {
  /** 内建复核（verify）尝试的 loot 数；0 = 这一轮没有触发过内建复核。 */
  attempts: number
  /** The facts row's text, already worded as 线索; null when the run has no scan-intel facts at all. */
  text: string | null
}

/**
 * One line for the run facts row: how many built-in verify attempts the scan
 * made and what its workers' model calls cost. Only rendered when a run has
 * scan-intel facts — a run that never ran a scan gets no line, and a scan whose
 * workers' usage never arrived reads as unknown with the reason, not 0.
 */
export function runScanIntelSummary(run: Pick<Run, 'scan_verify_attempts' | 'scan_verify_usage' | 'scan_sniper_usage'>): RunScanIntelSummary {
  const attempts = run.scan_verify_attempts ?? 0
  const hasUsage = run.scan_verify_usage !== undefined || run.scan_sniper_usage !== undefined
  if (attempts === 0 && !hasUsage) {
    return { attempts: 0, text: null }
  }
  const parts: string[] = [`内建复核 ${fmtInt(attempts)} 次`]
  parts.push(workerUsageText(run.scan_verify_usage))
  if (run.scan_sniper_usage) {
    parts.push(`指纹情报 ${workerUsageText(run.scan_sniper_usage)}`)
  } else {
    parts.push('指纹情报 无记录（scan 未上报查询标记）')
  }
  return { attempts, text: `扫描复核（线索）· ${parts.join(' · ')}` }
}
