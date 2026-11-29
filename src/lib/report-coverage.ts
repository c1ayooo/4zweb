import type { ReportFinding } from './types.ts'

/**
 * The report contract's two increments, read straight from the deliverable
 * files (`findings.json` rows, `coverage.json`). Nothing here invents a value:
 * a row without a verification method and a report without a coverage record
 * are 未记录 — reports written before these fields existed — and that absence
 * stays visible instead of collapsing into one of the real values.
 */

export const VERIFICATION_LABELS: Record<string, string> = {
  static: '静态确认',
  reproduced: '实际复现',
  not_attempted: '没尝试',
}

/** One finding's verification method, or 未记录 when the row does not carry one. */
export function verificationLabel(verification?: string): string {
  const label = verification ? VERIFICATION_LABELS[verification] : undefined
  return label ?? '未记录'
}

/** One tool's check row inside `coverage.json`. */
export interface CoverageCheck {
  tool: string
  status: string
  evidence?: string
}

/** The coverage record a ready report carries (`coverage.json`). */
export interface CoverageRecord {
  examined?: string[]
  excluded?: string[]
  unsupported?: string[]
  unresolved?: string[]
  checks?: CoverageCheck[]
}

/**
 * How the report page renders coverage. `present=false` is 未记录 (the file is
 * gone — an old report, or an unreadable one); present with all four lists
 * empty is the record saying "explicitly none", and the two must not look the
 * same. A record that parses but has none of the expected arrays is damaged
 * data: kept as present with whatever lists it does carry, not silently
 * converted to 未记录.
 */
export interface CoverageView {
  present: boolean
  examined: string[]
  excluded: string[]
  unsupported: string[]
  unresolved: string[]
  checks: CoverageCheck[]
}

const CHECK_STATUS_LABELS: Record<string, string> = {
  completed: '完成',
  incomplete: '未完成',
  not_applicable: '不适用',
}

export function coverageStatusLabel(status: string): string {
  return CHECK_STATUS_LABELS[status] ?? status
}

export function coverageView(record: CoverageRecord | null): CoverageView {
  if (!record) return { present: false, examined: [], excluded: [], unsupported: [], unresolved: [], checks: [] }
  const strings = (rows?: string[]) => (Array.isArray(rows) ? rows.filter((r) => typeof r === 'string') : [])
  const checks = Array.isArray(record.checks)
    ? record.checks.filter((c) => c && typeof c === 'object' && typeof c.tool === 'string')
    : []
  return {
    present: true,
    examined: strings(record.examined),
    excluded: strings(record.excluded),
    unsupported: strings(record.unsupported),
    unresolved: strings(record.unresolved),
    checks,
  }
}

/** Verification tallies for the report sheet, ordered and never folded away. */
export interface VerificationTally {
  key: string
  label: string
  count: number
}

const VERIFICATION_ORDER = ['reproduced', 'static', 'not_attempted'] as const

export function tallyFindingVerifications(findings: ReportFinding[]): VerificationTally[] {
  const counts = new Map<string, number>()
  let unrecorded = 0
  for (const finding of findings) {
    const key = finding.verification && VERIFICATION_LABELS[finding.verification] ? finding.verification : ''
    if (!key) {
      unrecorded++
      continue
    }
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const tally: VerificationTally[] = VERIFICATION_ORDER.map((key) => ({
    key,
    label: VERIFICATION_LABELS[key],
    count: counts.get(key) ?? 0,
  }))
  // A value outside the known enum (only possible from hand-edited data) is
  // shown as-is rather than dropped or folded into 未记录.
  for (const [key, count] of counts) {
    if (!(VERIFICATION_ORDER as readonly string[]).includes(key)) {
      tally.push({ key, label: VERIFICATION_LABELS[key] ?? key, count })
    }
  }
  if (unrecorded > 0) tally.push({ key: '', label: '未记录', count: unrecorded })
  return tally
}
