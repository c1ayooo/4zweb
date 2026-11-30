import { useState } from 'react'
import { FileSearch, RefreshCw } from 'lucide-react'
import { Badge, Button, Callout, Spinner } from '@cyber/ui'
import { api } from '@/lib/api'
import type { RunFrameSummary } from '@/lib/types'
import { fmtBytes, fmtTime } from '@/lib/format'

/** The operator-facing direction label: the engine's enum, read as a word. */
export function frameDirectionLabel(direction: string): string {
  if (direction === 'request') return '请求'
  if (direction === 'response') return '回复'
  return direction || '未知'
}

/** One row of the frame index: identity and size, not the body. */
export function RunFrameRow({
  frame,
  onOpen,
  active,
}: {
  frame: RunFrameSummary
  onOpen: (index: number) => void
  active: boolean
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(frame.index)}
        aria-pressed={active}
        className="flex w-full items-baseline gap-2 rounded px-2 py-1 text-left hover:bg-surface-2/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <Badge size="sm" variant={frame.direction === 'request' ? 'secondary' : 'muted'}>
          {frameDirectionLabel(frame.direction)}
        </Badge>
        <span className="font-mono text-[11px] text-ink-2">{frame.provider || '未知来源'}</span>
        {frame.event_type && <span className="font-mono text-[11px] text-ink-3">{frame.event_type}</span>}
        <span className="zrcin-nums ml-auto font-mono text-[11px] text-ink-3">{fmtBytes(frame.bytes)}</span>
        {frame.at && <span className="zrcin-nums font-mono text-[11px] text-ink-3">{fmtTime(frame.at)}</span>}
      </button>
    </li>
  )
}

/** One opened frame: the masked body with its truncation state. */
export function RunFrameBodyView({
  body,
  truncated,
  reason,
  loading,
}: {
  body?: string
  truncated?: boolean
  reason?: string
  loading: boolean
}) {
  if (loading) {
    return <p className="flex items-center gap-2 py-1 text-[12px] text-ink-3"><Spinner size="sm" />读取原件…</p>
  }
  return (
    <div className="mt-1 rounded border border-hairline bg-card/50 px-2.5 py-1.5">
      {truncated && (
        <p className="mb-1 text-[11px] leading-4 text-warning">{reason || '已截断'}</p>
      )}
      <pre className="zrcin-break max-h-[28vh] overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-4 text-ink-2">{body}</pre>
    </div>
  )
}

/**
 * The run's model-request originals, loaded on demand like the native session
 * reads: the journal scan is the price of a click, not of opening the run.
 * Empty is a state — the frame switch is off and no frame ever flowed.
 */
export function RunFramesPanel({ runID }: { runID: string }) {
  const [frames, setFrames] = useState<RunFrameSummary[]>()
  const [total, setTotal] = useState(0)
  const [truncatedIndex, setTruncatedIndex] = useState(false)
  const [error, setError] = useState<unknown>()
  const [loading, setLoading] = useState(false)
  const [openIndex, setOpenIndex] = useState<number>()
  const [body, setBody] = useState<{ text?: string; truncated?: boolean; reason?: string }>()
  const [bodyLoading, setBodyLoading] = useState(false)

  async function load() {
    if (loading) return
    setLoading(true)
    setError(undefined)
    try {
      const res = await api.runFrames(runID)
      setFrames(res.frames)
      setTotal(res.total)
      setTruncatedIndex(res.index_truncated)
    } catch (e) {
      setError(e)
    } finally {
      setLoading(false)
    }
  }

  async function open(index: number) {
    if (openIndex === index && body !== undefined) {
      setOpenIndex(undefined)
      setBody(undefined)
      return
    }
    setOpenIndex(index)
    setBody(undefined)
    setBodyLoading(true)
    try {
      const res = await api.runFrame(runID, index)
      setBody({ text: res.body, truncated: res.truncated, reason: res.truncated_reason })
    } catch (e) {
      setBody({ text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBodyLoading(false)
    }
  }

  return (
    <div data-testid="run-frames-panel">
      <div className="flex items-center gap-2">
        <FileSearch className="h-3.5 w-3.5 text-ink-3" aria-hidden="true" />
        <span className="text-[12px] font-medium text-ink">模型请求原件</span>
        {frames && (
          <Badge size="sm" variant="muted">
            <span className="zrcin-nums font-mono">{frames.length}</span> 帧记录
          </Badge>
        )}
        <Button
          size="xs"
          variant="outline"
          className="ml-auto"
          onClick={() => void load()}
          disabled={loading}
        >
          {loading && !frames ? <Spinner size="sm" className="h-3 w-3" /> : <RefreshCw className={`h-3 w-3 ${loading ? 'motion-safe:animate-spin' : ''}`} />}
          {frames ? '重新读取' : '读取'}
        </Button>
      </div>
      {!frames && !error && (
        <p className="text-[12px] leading-5 text-ink-3">
          引擎的帧捕获开着才有：模型当轮实际收到的请求与原始回复，密钥已打码，只给操作员看。
        </p>
      )}
      {error instanceof Error && error.message && (
        <Callout tone="destructive">
          <span className="zrcin-break">{error.message}</span>
        </Callout>
      )}
      {frames && frames.length === 0 && (
        <p className="text-[12px] leading-5 text-ink-3">这个 run 没有帧记录（捕获没开，或它没有发过模型请求）。</p>
      )}
      {frames && frames.length > 0 && (
        <>
          {truncatedIndex && (
            <p className="mb-1 text-[11px] leading-4 text-warning">
              只列最早的 {frames.length} 帧（共 {total} 帧）；其余是更晚的帧，没有列出。
            </p>
          )}
          <ul role="list" aria-label="模型帧列表" className="space-y-0.5">
            {frames.map((frame) => (
              <li key={frame.index}>
                <RunFrameRow frame={frame} onOpen={(i) => void open(i)} active={openIndex === frame.index} />
                {openIndex === frame.index && (
                  <RunFrameBodyView
                    body={body?.text}
                    truncated={body?.truncated}
                    reason={body?.reason}
                    loading={bodyLoading}
                  />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
