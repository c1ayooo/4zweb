import { useState } from 'react'
import { BookOpen, RefreshCw } from 'lucide-react'
import { Badge, Button, Callout, Spinner } from '@cyber/ui'
import { api } from '@/lib/api'
import {
  jevBackgroundCounts,
  jevBackgroundEmptyText,
  jevBackgroundNotes,
  jevLibraryRows,
  jevUsageRows,
} from '@/lib/run-jev-background.ts'
import type { RunJevBackgroundResponse } from '@/lib/types.ts'

/**
 * The run session's post-turn JEV learning and compilation account.
 *
 * The executor stops reading at turn_ended, so these background rows never
 * reach the run journal; they come from the Hub's persisted session history,
 * paged once per read (no resident listener). Numbers are model-reported — an
 * absent one shows "—" with the notes saying what the read did not cover.
 */
export function JevBackgroundReport({
  report,
  error,
  loading,
  onLoad,
}: {
  report?: RunJevBackgroundResponse
  error?: string
  loading?: boolean
  onLoad?: () => void
}) {
  const rows = report ? jevUsageRows(report.usage) : []
  const library = report ? jevLibraryRows(report.library) : []
  const notes = report ? jevBackgroundNotes(report) : []
  return (
    <section aria-label="后台学习" data-testid="run-jev-background" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <BookOpen className="h-3.5 w-3.5 text-ink-3" aria-hidden="true" />
        <span className="text-[12px] font-medium text-ink">后台学习</span>
        <Badge size="sm" variant="outline">只读 · 宿主会话历史</Badge>
        {loading && <span className="text-[11px] text-ink-3">读取中…</span>}
        <Button
          size="xs"
          variant="outline"
          className="ml-auto"
          onClick={() => onLoad?.()}
          disabled={loading}
          aria-label={report ? '重新读取后台学习事件' : '读取后台学习事件'}
        >
          {loading ? <Spinner size="sm" className="h-3 w-3" /> : <RefreshCw className="h-3 w-3" />}
          {report ? '重新读取' : '读取'}
        </Button>
      </div>
      <p className="text-[11px] leading-relaxed text-ink-3">只计回合结束后到达的学习与编译；回合内的 JEV 行在事件流与分账里。</p>
      {error && (
        <Callout tone="destructive">
          <span className="zrcin-break">{error}</span>
          <Button size="xs" variant="outline" className="ml-2" onClick={() => onLoad?.()}>重试</Button>
        </Callout>
      )}
      {report && (
        <>
          <p className="zrcin-nums font-mono text-[11px] text-ink-3">{jevBackgroundCounts(report)}</p>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[12px] text-ink-2">
            {rows.map((row) => (
              <span key={row.key} className="inline-flex items-baseline gap-1" title={row.detail || undefined}>
                <span className="text-ink-3">{row.label}</span>
                <span className="zrcin-nums font-mono font-medium text-ink">{row.total}</span>
              </span>
            ))}
          </div>
          {library.length > 0 && (
            <ul role="list" aria-label="库变更" className="space-y-0.5 text-[12px] leading-relaxed text-ink-2">
              {library.map((row) => (
                <li key={row.key}>
                  库变更 <span className="font-mono text-[11px]">{row.state}</span>
                  {row.reflexID && <> · <span className="font-mono text-[11px]">{row.reflexID}</span></>}
                  {row.reason && <>：{row.reason}</>}
                  {row.at && <span className="zrcin-nums font-mono text-[11px] text-ink-3"> {row.at}</span>}
                </li>
              ))}
            </ul>
          )}
          {report.background_events === 0 && (
            <p className="text-[12px] leading-5 text-ink-3">{jevBackgroundEmptyText(report)}</p>
          )}
          {notes.map((note) => (
            <p key={note} className="zrcin-break text-[11px] leading-relaxed text-warning">{note}</p>
          ))}
        </>
      )}
    </section>
  )
}

/** The run-page panel: one explicit read per click, no polling. */
export function RunJevBackgroundPanel({ runID }: { runID: string }) {
  const [data, setData] = useState<RunJevBackgroundResponse>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function load() {
    if (loading) return
    setLoading(true)
    setError('')
    try {
      setData(await api.runJevBackground(runID))
    } catch (e) {
      setError(`读取后台学习事件失败：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setLoading(false)
    }
  }

  return <JevBackgroundReport report={data} error={error || undefined} loading={loading} onLoad={() => void load()} />
}
