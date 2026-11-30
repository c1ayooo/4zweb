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
 * Only rendered when a run actually attempted one — a run that never ran a
 * scan gets no line, not a zero. An engine that does not report the sniper's
 * sidecar leaves scan_research_attempts absent, and the line says so instead
 * of printing 0.
 */
export function runScanIntelSummary(
  run: Pick<Run, 'scan_verify_attempts' | 'scan_research_attempts'>,
): string | null {
  const attempts = run.scan_verify_attempts ?? 0
  if (attempts === 0) {
    return null
  }
  const intel =
    run.scan_research_attempts == null
      ? '指纹情报 无记录（scan 未上报查询标记）'
      : `指纹情报 ${fmtInt(run.scan_research_attempts)} 次`
  return `扫描复核（线索）· 内建复核 ${fmtInt(attempts)} 次 · ${intel}`
}
