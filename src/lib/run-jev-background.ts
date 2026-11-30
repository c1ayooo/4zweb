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
  /** The engine state verbatim (kept in the title for unknown values). */
  state: string
  /** zh-CN label for the known lifecycle states; the raw value otherwise. */
  stateLabel: string
  reflexID: string
  reason: string
  at: string
}

// The engine's LibraryChange lifecycle vocabulary. An unknown state keeps its
// raw value: a state this console does not know is still shown, never mapped
// to a guessed label.
const LIBRARY_STATE_LABELS: Record<string, string> = {
  compiling: '编译中',
  deferred: '已推迟',
  draft_rejected: '草稿被拒',
  failed: '失败',
  settled: '已结算',
  claim_published: 'Claim 已发布',
  reflex_published: 'Reflex 已发布',
  retired: '已退役',
}

/** zh-CN label for a known library state, the raw value otherwise. The one
 *  vocabulary for LibraryChange states: the background panel and the run's
 *  takeover section must not name the same state differently. */
export function libraryStateLabel(state: string): string {
  return LIBRARY_STATE_LABELS[state] ?? state
}

function timeText(at: string | undefined): string {
  if (!at) return ''
  return at.replace('T', ' ').replace(/Z$/, '').slice(0, 19)
}

/** Library transitions newest last, with the engine state kept verbatim. */
export function jevLibraryRows(library: JevBackgroundLibraryChange[] | undefined): JevLibraryRow[] {
  return (library ?? []).map((row, index) => {
    const state = (row.state ?? '').trim()
    return {
      key: String(index),
      state,
      stateLabel: libraryStateLabel(state),
      reflexID: (row.reflex_id ?? '').trim(),
      reason: (row.reason ?? '').trim(),
      at: timeText(row.at),
    }
  })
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
    notes.push(`会话历史只读到上限（${fmtInt(report.events_scanned ?? 0)} 条），合计与调用计数都是下界。`)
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
  // A fully read history is not proof that no learning happened: the engine
  // only forwards post-turn rows while the session is still open, and the
  // learning itself may simply not have run yet.
  return '会话历史里没有回合结束后的后台学习事件：可能是没有触发学习，也可能是事件在会话关闭后才产生、没有到达 Hub（会话历史已读完）。'
}
