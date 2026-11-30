// Run-scoped scanner built-in review summary (工单 29-07).
//
// A scan's loot markers arrive on the run's own stream, so the run row can say
// how many built-in verify attempts the scan made. It is a lead's research
// record, not the shell's own review: the line says 线索 and never 已复核. The
// workers' token usage is not on the run row (the judges' precedent): it lives
// in the journal and the usage breakdown, where unknown stays unknown instead
// of a fabricated 0.

import { fmtInt } from './format.ts'
import type { Run } from './types.ts'

export interface RunScanIntelSummary {
  /** 内建复核（verify）尝试的 loot 数；0 = 这一轮没有触发过内建复核。 */
  attempts: number
  /** The facts row's text, already worded as 线索; null when the run has no scan-intel facts at all. */
  text: string | null
}

/**
 * One line for the run facts row: how many built-in verify attempts the scan
 * made. Only rendered when a run actually attempted one — a run that never ran
 * a scan gets no line, not a zero.
 */
export function runScanIntelSummary(run: Pick<Run, 'scan_verify_attempts'>): RunScanIntelSummary {
  const attempts = run.scan_verify_attempts ?? 0
  if (attempts === 0) {
    return { attempts: 0, text: null }
  }
  return {
    attempts,
    text: `扫描复核（线索）· 内建复核 ${fmtInt(attempts)} 次 · 指纹情报 无记录（scan 未上报查询标记）`,
  }
}
