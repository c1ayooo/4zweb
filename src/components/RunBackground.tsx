import { useState } from 'react'
import { RefreshCw, SquareTerminal } from 'lucide-react'
import { Badge, Button, Callout, Spinner, StatusIndicator } from '@cyber/ui'
import { api } from '@/lib/api'
import { backgroundExitText, backgroundStatusKind, backgroundUnresolvedText } from '@/lib/run-background.ts'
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
        <p className="text-[11px] leading-relaxed text-ink-3">
          后台会话在节点进程内（bash 转后台或 tmux 新会话），跨回合存活，宿主退出即清场。这里列出本 run 留下的、节点上还在（或刚结束）的会话。
        </p>
      )}
      {failure && (
        <Callout tone="destructive">
          <span className="zrcin-break">{failure}</span>
          <Button size="xs" variant="outline" className="ml-2" onClick={() => void load()}>
            重试
          </Button>
        </Callout>
      )}
      {data && sessions.length === 0 && unresolved.length === 0 && (
        <p className="text-[11px] leading-relaxed text-ink-3">这个 run 的日志没有登记过后台会话，节点注册表里也没有它的会话。</p>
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
                  {startedText(session) && <span className="zrcin-nums ml-auto font-mono text-[11px] text-ink-3">{startedText(session)}</span>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {unresolved.length > 0 && (
        <p className="text-[11px] leading-relaxed text-ink-3">{backgroundUnresolvedText(unresolved)}</p>
      )}
    </section>
  )
}
