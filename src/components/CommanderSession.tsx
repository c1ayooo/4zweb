import { useId, useState } from 'react'
import { Activity, Scissors } from 'lucide-react'
import { Badge, Button, Callout, Input, Spinner } from '@cyber/ui'
import type { CommanderCompactView, CommanderSessionView } from '@/lib/types'

/** The one line a finished compaction reads as: tokens, kept messages, and the honest unknown. */
export function compactResultLine(view: CommanderCompactView): string {
  if (view.tokens_before || view.tokens_after) {
    return `上下文 ~${view.tokens_before} → ~${view.tokens_after} tokens${view.kept_messages ? `（保留 ${view.kept_messages} 条消息）` : ''}；${view.usage_reason}`
  }
  return view.text
}

/** What the compact button says while a request is in flight. */
export function compactBusyLabel(phase: 'idle' | 'compacting' | 'unlocking'): string {
  if (phase === 'compacting') return '压缩中…'
  if (phase === 'unlocking') return '取消卡住回合…'
  return '压缩会话'
}

/**
 * The commander session card, presentational: health on the left, the
 * operator's compaction on the right. The parent owns the fetches — this
 * component renders states and calls back.
 */
export function CommanderSessionCard({
  view,
  phase,
  result,
  onCompact,
  onReload,
}: {
  view?: CommanderSessionView
  phase: 'idle' | 'compacting' | 'unlocking'
  result?: { view?: CommanderCompactView; error?: string }
  onCompact: (instructions: string, unlock: boolean) => void
  onReload: () => void
}) {
  const inputId = useId()
  const [instructions, setInstructions] = useState('')
  return (
    <div className="space-y-2 px-4 py-3" data-testid="commander-session-card">
      <div className="flex flex-wrap items-center gap-2">
        <Activity className="h-3.5 w-3.5 text-ink-3" aria-hidden="true" />
        <span className="text-[12px] font-medium text-ink">指挥官会话</span>
        {view?.busy && <Badge size="sm" variant="warning">有轮次在跑</Badge>}
        {view?.session_id && <span className="font-mono text-[11px] text-ink-3">{view.session_id}</span>}
        <Button size="xs" variant="ghost" className="ml-auto" onClick={onReload} aria-label="重新读取会话健康">
          刷新
        </Button>
      </div>

      {!view && <p className="text-[12px] leading-5 text-ink-3">读取中…</p>}
      {view?.state === 'unavailable' && (
        <p className="text-[12px] leading-5 text-ink-3">{view.error || '原因未记录'}</p>
      )}
      {view?.state === 'connected' && (
        <pre className="zrcin-break max-h-[24vh] overflow-auto whitespace-pre-wrap rounded border border-hairline bg-card/50 px-2.5 py-1.5 font-mono text-[11px] leading-4 text-ink-2">
          {view.output}
        </pre>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-2">
        <label htmlFor={inputId} className="text-[11px] text-ink-3">
          重点（可选）
        </label>
        <Input
          id={inputId}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          placeholder="告诉压缩保留什么"
          className="h-7 max-w-[18rem] text-[12px]"
          disabled={phase !== 'idle' || view?.busy}
        />
        <Button
          size="xs"
          variant="outline"
          disabled={phase !== 'idle' || !view || view.state !== 'connected' || view.busy}
          title={view?.busy ? '有指挥官轮次在跑，等它收口再压缩' : undefined}
          onClick={() => onCompact(instructions, false)}
        >
          {phase !== 'idle' && <Spinner size="sm" className="h-3 w-3" />}
          <Scissors className="h-3 w-3" aria-hidden="true" />
          {compactBusyLabel(phase)}
        </Button>
      </div>

      {result?.error && (
        <Callout tone="warning">
          <span className="zrcin-break">{result.error}</span>
          {result.error.includes('task is running') && (
            <Button
              size="xs"
              variant="outline"
              className="ml-2"
              disabled={phase !== 'idle'}
              onClick={() => onCompact(instructions, true)}
            >
              取消卡住的回合并压缩
            </Button>
          )}
        </Callout>
      )}
      {result?.view && (
        <Callout tone="info" onDismiss={() => onReload()}>
          <span className="zrcin-break">{compactResultLine(result.view)}</span>
        </Callout>
      )}
    </div>
  )
}
