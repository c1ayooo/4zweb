import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button, Callout } from '@cyber/ui'
import { Panel } from '@/components/Page'
import { api } from '@/lib/api'
import { fmtTime } from '@/lib/format'
import { egressDisplay } from '@/lib/egress'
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

  const d = egressDisplay(view, readError)
  return (
    <Panel
      title="当前实际出口"
      extra={
        <div className="flex items-center gap-2">
          {view && <span className="zrcin-nums font-mono text-[11px] text-ink-3">{fmtTime(view.checked_at)}</span>}
          <Button size="xs" variant="outline" disabled={busy} onClick={() => void refresh()}>
            <RefreshCw className="h-3 w-3" /> {busy ? '读取中…' : '刷新'}
          </Button>
        </div>
      }
    >
      {d.kind === 'loading' && (
        <p className="text-[12px] text-ink-3" role="status">正在读取…</p>
      )}
      {d.kind === 'live' && (
        <pre className="zrcin-break whitespace-pre-wrap font-mono text-[12px] leading-5 text-ink">{d.text}</pre>
      )}
      {d.kind === 'unavailable' && (
        <Callout tone="warning">
          <div className="font-medium">读不到当前出口</div>
          <p className="mt-1 text-[12px] leading-relaxed">{d.reason}</p>
        </Callout>
      )}
    </Panel>
  )
}
