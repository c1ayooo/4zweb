import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button, Callout } from '@cyber/ui'
import { Panel } from '@/components/Page'
import { api } from '@/lib/api'
import { fmtTime } from '@/lib/format'
import { egressDisplay, type EgressDisplay } from '@/lib/egress'
import type { EgressCurrent } from '@/lib/types'

/**
 * The node's egress right now, in the engine's own words — the runtime fact
 * next to the saved default a model may have switched. One read on mount, an
 * explicit refresh after that; no polling loop.
 */
export function EgressCurrentCard() {
  const [view, setView] = useState<EgressCurrent | null>(null)
  const [readError, setReadError] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    setBusy(true)
    setReadError('')
    try {
      setView(await api.proxyCurrent())
    } catch (e) {
      setReadError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return (
    <EgressCurrentBody display={egressDisplay(view, readError)} busy={busy} onRefresh={() => void refresh()} />
  )
}

/** The presentational half: whatever the display says, verbatim or reasoned. */
export function EgressCurrentBody({
  display,
  busy,
  checkedAt,
  onRefresh,
}: {
  display: EgressDisplay
  busy: boolean
  checkedAt?: string
  onRefresh: () => void
}) {
  return (
    <Panel
      title="当前实际出口"
      extra={
        <div className="flex items-center gap-2">
          {checkedAt && <span className="zrcin-nums font-mono text-[11px] text-ink-3">{fmtTime(checkedAt)}</span>}
          <Button size="xs" variant="outline" disabled={busy} onClick={onRefresh}>
            <RefreshCw className="h-3 w-3" /> {busy ? '读取中…' : '刷新'}
          </Button>
        </div>
      }
    >
      {display.kind === 'loading' && (
        <p className="text-[12px] text-ink-3" role="status">正在读取…</p>
      )}
      {display.kind === 'live' && (
        <pre className="zrcin-break whitespace-pre-wrap font-mono text-[12px] leading-5 text-ink">{display.text}</pre>
      )}
      {display.kind === 'unavailable' && (
        <Callout tone="warning">
          <div className="font-medium">读不到当前出口</div>
          <p className="mt-1 text-[12px] leading-relaxed">{display.reason}</p>
        </Callout>
      )}
    </Panel>
  )
}
