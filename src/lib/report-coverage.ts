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

/**
 * One finding's verification method. Absent is 未记录 (an old report's row);
 * a present value outside the enum is hand-edited data and is shown as-is —
 * folding it into 未记录 would hide a bad value behind a benign word.
 */
export function verificationLabel(verification?: string): string {
  if (!verification) return '未记录'
  return VERIFICATION_LABELS[verification] ?? verification
}

/**
 * Parse one report's coverage.json text. `null` means the file parsed but is
 * not an object — damaged data, the same thing the server-side validator
 * refuses; a JSON syntax error throws, so the caller can offer a retry
 * instead of reading the failure as an absence.
 */
export function parseCoverageText(text: string): CoverageRecord | null {
  const parsed = JSON.parse(text) as unknown
  return parsed && typeof parsed === 'object' ? (parsed as CoverageRecord) : null
}

/** One tool's check row inside `coverage.json`. */
export interface CoverageCheck {
  tool: string
  status: string
  evidence?: string
}

/** The coverage record a ready report carries (`coverage.json`). An audit
 *  report's record additionally names the reviewed scope (`scope`) and the
 *  auditor's confirmation (`reviewed`); the plain record has neither. */
export interface CoverageRecord {
  reviewed?: boolean
  scope?: string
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
 * same. `damaged` marks a record that parses but carries none of the expected
 * arrays — the generation-time validator refuses that shape, so seeing one
 * means the file changed after the report finished; it is shown as
 * unrecognisable, never as "explicitly none".
 */
export interface CoverageView {
  present: boolean
  damaged: boolean
  /** The reviewed scope an audit record names; "" for a plain record. */
  scope: string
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
  if (!record) {
    return { present: false, damaged: false, scope: '', examined: [], excluded: [], unsupported: [], unresolved: [], checks: [] }
  }
  const strings = (rows?: string[]) => (Array.isArray(rows) ? rows.filter((r) => typeof r === 'string') : [])
  const checks = Array.isArray(record.checks)
    ? record.checks.filter((c) => c && typeof c === 'object' && typeof c.tool === 'string')
    : []
  const damaged =
    ![record.examined, record.excluded, record.unsupported, record.unresolved, record.checks].some(Array.isArray)
  return {
    present: true,
    damaged,
    scope: typeof record.scope === 'string' ? record.scope.trim() : '',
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
    // Only a truly absent value lands in the 未记录 bucket; an unknown value
    // keeps its own raw key, like verificationLabel renders it.
    const key = finding.verification || ''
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
  // shown as-is rather than dropped or folded into 未记录 — the same policy
  // verificationLabel applies to a single row.
  for (const [key, count] of counts) {
    if (!(VERIFICATION_ORDER as readonly string[]).includes(key)) {
      tally.push({ key, label: key, count })
    }
  }
  if (unrecorded > 0) tally.push({ key: '', label: '未记录', count: unrecorded })
  return tally
}
