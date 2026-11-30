// Run-scoped scanner built-in review summary (工单 29-07).
//
// A scan's loot markers arrive on the run's own stream, so the run row can say
// how many built-in verify attempts the scan made, and — once the engine rides
// the sniper's ResearchStatus sidecar on the fingerprint loot's event — how
// many fingerprint-intel queries it made. It is a lead's research record, not
// the shell's own review: the line says 线索 and never 已复核. The workers'
// token usage is not on the run row (the judges' precedent): it lives in the
// journal and the usage breakdown, where unknown stays unknown instead of a
// fabricated 0.

import { fmtInt } from './format.ts'
import type { Run } from './types.ts'

/**
 * One line for the run facts row: how many built-in verify attempts the scan
 * made, and how many fingerprint-intel queries when the engine reported them.
 * Only rendered when at least one of the two counts is present — a run with
 * neither stays silent, no line, not a zero. A pure-sniper run (the verify
 * pass found nothing to verify) still shows its query count, and the
 * 内建复核 segment is left out rather than printed as 0. An engine that does
 * not report the sniper's sidecar leaves scan_research_attempts absent, and
 * the line says so instead of printing 0.
 */
export function runScanIntelSummary(
  run: Pick<Run, 'scan_verify_attempts' | 'scan_research_attempts'>,
): string | null {
  const attempts = run.scan_verify_attempts ?? 0
  const research = run.scan_research_attempts
  const hasVerify = attempts > 0
  const hasResearch = research != null && research > 0
  if (!hasVerify && !hasResearch) {
    return null
  }
  const intel =
    research == null
      ? '指纹情报 无记录（scan 未上报查询标记）'
      : `指纹情报 ${fmtInt(research)} 次`
  const verify = hasVerify ? `内建复核 ${fmtInt(attempts)} 次 · ` : ''
  return `扫描复核（线索）· ${verify}${intel}`
}
