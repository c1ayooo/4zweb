import { useState } from 'react'
import { RefreshCw, SquareTerminal } from 'lucide-react'
import { Badge, Button, Callout, Spinner, StatusIndicator, useConfirm } from '@cyber/ui'
import { api } from '@/lib/api'
import { backgroundExitText, backgroundKillable, backgroundStatusKind, backgroundUnresolvedText } from '@/lib/run-background.ts'
import type { RunBackgroundResponse, RunBackgroundSession } from '@/lib/types.ts'

function failureText(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  return `读取失败：${raw}`
}

function startedText(session: RunBackgroundSession): string {
  if (!session.started_at) return ''
  return session.started_at.replace('T', ' ').slice(0, 19)
}

/**
 * The run's node-side background sessions (bash wait elapsed, detached tmux):
 * the node's live registry joined with the references the run's journal
 * announced. Read-only here; 取输出与终止 ride on the same rows.
 */
export function RunBackgroundPanel({ runID }: { runID: string }) {
  const [data, setData] = useState<RunBackgroundResponse>()
  const [error, setError] = useState<unknown>()
  const [loading, setLoading] = useState(false)
  const [outputs, setOutputs] = useState<Record<string, { text?: string; error?: string; loading?: boolean }>>({})
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const confirm = useConfirm()

  async function load() {
    if (loading) return
    setLoading(true)
    setError(undefined)
    try {
      setData(await api.runBackground(runID))
    } catch (e) {
      setError(e)
    } finally {
      setLoading(false)
    }
  }

  async function toggleOutput(sid: string) {
    const current = outputs[sid]
    if (current && (current.text !== undefined || current.error)) {
      setOutputs((previous) => {
        const next = { ...previous }
        delete next[sid]
        return next
      })
      return
    }
    setActionError('')
    setOutputs((previous) => ({ ...previous, [sid]: { loading: true } }))
    try {
      const res = await api.runBackgroundOutput(runID, sid)
      setOutputs((previous) => ({ ...previous, [sid]: { text: res.output } }))
    } catch (e) {
      setOutputs((previous) => ({ ...previous, [sid]: { error: e instanceof Error ? e.message : String(e) } }))
    }
  }

  async function kill(sid: string) {
    const ok = await confirm({
      title: `终止 ${sid}？`,
      description: '终止是立即动作：会话进程被打断，输出停在已产生的部分，不重放也不恢复。',
      confirmLabel: '终止',
      destructive: true,
    })
    if (!ok) return
    setNotice('')
    setActionError('')
    setBusy(sid)
    try {
      const res = await api.runBackgroundKill(runID, sid)
      setNotice(res.recorded ? `已终止 ${sid}，处置已落账。` : `已终止 ${sid}；处置未能落账（run 日志已关闭），响应里如实标注。`)
      await load()
    } catch (e) {
      setActionError(`终止失败：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy('')
    }
  }

  const sessions = data?.sessions ?? []
  const unresolved = data?.unresolved ?? []
  const failure = error ? failureText(error) : null

  return (
    <section aria-label="后台会话" data-testid="run-background" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <SquareTerminal className="h-3.5 w-3.5 text-ink-3" aria-hidden="true" />
        <span className="text-[12px] font-medium text-ink">后台会话</span>
        {data && (
          <Badge size="sm" variant="muted">
            节点 {data.node.slice(0, 12)}…
          </Badge>
        )}
        <Button
          size="xs"
          variant="outline"
          className="ml-auto"
          onClick={() => void load()}
          disabled={loading}
          aria-label={data ? '重新读取节点后台会话' : '读取节点后台会话'}
        >
          {loading && !data ? <Spinner size="sm" className="h-3 w-3" /> : <RefreshCw className={`h-3 w-3 ${loading ? 'motion-safe:animate-spin' : ''}`} />}
          {data ? '重新读取' : '读取'}
        </Button>
      </div>
      {!data && !error && (
        <p className="text-[12px] leading-5 text-ink-3">后台会话在节点进程内，跨回合存活，宿主退出即清场。</p>
      )}
      {failure && (
        <Callout tone="destructive">
          <span className="zrcin-break">{failure}</span>
          <Button size="xs" variant="outline" className="ml-2" onClick={() => void load()}>
            重试
          </Button>
        </Callout>
      )}
      {notice && (
        <Callout tone="success" onDismiss={() => setNotice('')}>{notice}</Callout>
      )}
      {actionError && (
        <Callout tone="destructive" onDismiss={() => setActionError('')}>{actionError}</Callout>
      )}
      {data && sessions.length === 0 && unresolved.length === 0 && (
        <p className="text-[12px] leading-5 text-ink-3">这个 run 的日志没有登记过后台会话。</p>
      )}
      {sessions.length > 0 && (
        <ul role="list" aria-label="后台会话列表" className="space-y-1">
          {sessions.map((session) => {
            const exit = backgroundExitText(session)
            return (
              <li key={session.id} className="rounded border border-hairline bg-card/50 px-2.5 py-1.5">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <StatusIndicator status={backgroundStatusKind(session)} />
                  <span className="font-mono text-[11px] text-ink-2">{session.name || session.id}</span>
                  {session.command && (
                    <span className="zrcin-break min-w-0 flex-1 truncate font-mono text-[11px] text-ink-3" title={session.command}>
                      {session.command}
                    </span>
                  )}
                  {exit && <span className="font-mono text-[11px] text-ink-3">{exit}</span>}
                  {startedText(session) && <span className="zrcin-nums font-mono text-[11px] text-ink-3">{startedText(session)}</span>}
                  <span className="ml-auto flex items-center gap-1">
                    <Button size="xs" variant="ghost" onClick={() => void toggleOutput(session.id)} aria-label={`读取 ${session.id} 的近期输出`}>
                      输出
                    </Button>
                    {backgroundKillable(session) && (
                      <Button size="xs" variant="ghost" className="text-destructive" disabled={busy === session.id} onClick={() => void kill(session.id)} aria-label={`终止 ${session.id}`}>
                        {busy === session.id ? <Spinner size="sm" className="h-3 w-3" /> : null}
                        终止
                      </Button>
                    )}
                  </span>
                </div>
                {outputs[session.id]?.loading && (
                  <p className="mt-1 flex items-center gap-2 text-[11px] text-ink-3">
                    <Spinner size="sm" className="h-3 w-3" /> 读取中…
                  </p>
                )}
                {outputs[session.id]?.text !== undefined && (
                  <div className="mt-1">
                    <pre className="zrcin-inset max-h-48 overflow-auto whitespace-pre-wrap p-2 font-mono text-[11px] leading-relaxed text-ink-2">
                      {outputs[session.id]!.text || '（快照为空：这个会话的缓冲里没有近期输出）'}
                    </pre>
                    <p className="text-[12px] leading-5 text-ink-3">仅近段输出：这是引擎附着快照窗口内的内容，不是全量记录。</p>
                  </div>
                )}
                {outputs[session.id]?.error && (
                  <Callout tone="destructive">
                    <span className="zrcin-break">读取失败：{outputs[session.id]!.error}</span>
                  </Callout>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {unresolved.length > 0 && (
        <p className="text-[12px] leading-5 text-ink-3">{backgroundUnresolvedText(unresolved)}</p>
      )}
    </section>
  )
}
