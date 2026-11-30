// Presentation rules for the run page's background-learning account.
//
// The numbers come from GET /api/runs/{id}/jev-background, the shell's cursor
// projection over the Hub's persisted session history. Everything here is
// model-reported: an absent number prints "—" (never a fabricated 0), and the
// notes say what the read did not cover (a capped history, undecodable rows,
// a journal that could not prove the foreground dedupe).

import { fmtInt } from './format.ts'
import { usageText } from './usage-breakdown.ts'
import type { JevBackgroundLibraryChange, JevBackgroundUsageClass, RunJevBackgroundResponse } from './types.ts'

export interface JevUsageRow {
  key: string
  label: string
  /** Reported total, or "—". */
  total: string
  /** `调用 2 · 入 300 · 出 30 · 缺 1` — only what was reported. */
  detail: string
}

const CLASS_LABELS: [keyof RunJevBackgroundResponse['usage'], string][] = [
  ['judgment', '判断'],
  ['parameters', '参数提取'],
  ['claims', 'Claim 生成'],
  ['compile', '编译'],
  ['total', '合计'],
]

function detailText(cls: JevBackgroundUsageClass | undefined): string {
  if (!cls) return ''
  const parts: string[] = [`调用 ${fmtInt(cls.calls ?? 0)}`]
  if (typeof cls.input === 'number' && Number.isFinite(cls.input)) parts.push(`入 ${fmtInt(cls.input)}`)
  if (typeof cls.output === 'number' && Number.isFinite(cls.output)) parts.push(`出 ${fmtInt(cls.output)}`)
  if (typeof cls.missing === 'number' && cls.missing > 0) parts.push(`缺 ${fmtInt(cls.missing)}`)
  if (typeof cls.missing_totals === 'number' && cls.missing_totals > 0) parts.push(`缺合计 ${fmtInt(cls.missing_totals)}`)
  return parts.join(' · ')
}

/** The four classes and their total, in the foreground breakdown's order. */
export function jevUsageRows(usage: RunJevBackgroundResponse['usage'] | undefined): JevUsageRow[] {
  return CLASS_LABELS.map(([key, label]) => {
    const cls = usage?.[key]
    return { key, label, total: usageText(cls?.total), detail: detailText(cls) }
  })
}

export interface JevLibraryRow {
  key: string
  state: string
  reflexID: string
  reason: string
  at: string
}

function timeText(at: string | undefined): string {
  if (!at) return ''
  return at.replace('T', ' ').replace(/Z$/, '').slice(0, 19)
}

/** Library transitions newest last, state verbatim (engine vocabulary). */
export function jevLibraryRows(library: JevBackgroundLibraryChange[] | undefined): JevLibraryRow[] {
  return (library ?? []).map((row, index) => ({
    key: String(index),
    state: (row.state ?? '').trim(),
    reflexID: (row.reflex_id ?? '').trim(),
    reason: (row.reason ?? '').trim(),
    at: timeText(row.at),
  }))
}

/** `会话历史 120 条 · 后台事件 9 · 去重 1`. */
export function jevBackgroundCounts(report: RunJevBackgroundResponse): string {
  const parts = [`会话历史 ${fmtInt(report.events_scanned ?? 0)} 条`, `后台事件 ${fmtInt(report.background_events ?? 0)}`]
  if ((report.deduped ?? 0) > 0) parts.push(`去重 ${fmtInt(report.deduped ?? 0)}`)
  if ((report.library_dropped ?? 0) > 0) parts.push(`库变更较早 ${fmtInt(report.library_dropped ?? 0)} 条未列`)
  return parts.join(' · ')
}

/** What the numbers do not cover; empty when the read was complete and clean. */
export function jevBackgroundNotes(report: RunJevBackgroundResponse): string[] {
  const notes: string[] = []
  if (report.truncated) {
    notes.push(`会话历史只读到上限（${fmtInt(report.events_scanned ?? 0)} 条），合计是下界。`)
  }
  if ((report.unplaced ?? 0) > 0) {
    notes.push(`${fmtInt(report.unplaced ?? 0)} 条后台生成行不在四类内（带用量），未计入合计。`)
  }
  if ((report.skipped ?? 0) > 0) {
    notes.push(`${fmtInt(report.skipped ?? 0)} 条 JEV 行无法解码，未计入。`)
  }
  if (report.dedupe_note) notes.push(report.dedupe_note)
  return notes
}

/** The empty account, honest about whether "empty" was actually measured. */
export function jevBackgroundEmptyText(report: RunJevBackgroundResponse): string {
  if (report.truncated) {
    return '读取上限内没有回合结束后的后台学习事件；更早的历史没有读到，不能当作完整为空。'
  }
  return '这个会话没有回合结束后的后台学习事件（会话历史已读完）。'
}
