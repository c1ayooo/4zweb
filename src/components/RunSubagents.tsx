import { useState } from 'react'
import { Bot, RefreshCw } from 'lucide-react'
import { Badge, Button, Callout, Spinner, StatusIndicator, useConfirm } from '@cyber/ui'
import { api } from '@/lib/api'
import type { RunSubagentInstance, RunSubagentsResponse } from '@/lib/types.ts'

function failureText(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  return `读取失败：${raw}`
}

function startedText(instance: RunSubagentInstance): string {
  if (!instance.started_at) return ''
  return instance.started_at.replace('T', ' ').slice(0, 19)
}

/** All live work runs; an unknown status stays info instead of a verdict. */
function subagentStatusKind(status: string): 'running' | 'info' {
  return status.toLowerCase() === 'running' ? 'running' : 'info'
}

export function subagentTypeText(instance: RunSubagentInstance): string {
  return instance.type || '匿名'
}

/**
 * The run session's live native subagents (29 号 10): what the parent turn
 * spawned on the node right now, read from the engine's own registry. The
 * engine owns the state; this panel is read-only plus the one operator action,
 * 终止.
 */
export function SubagentRows({
  rows,
  busy,
  onKill,
}: {
  rows: RunSubagentsResponse['instances']
  busy: string
  onKill: (instance: RunSubagentInstance) => void
}) {
  if (rows.length === 0) {
    return <p className="text-[12px] leading-5 text-ink-3">这个会话当前没有活着的子代理。</p>
  }
  return (
    <ul role="list" aria-label="子代理列表" className="space-y-1">
      {rows.map((instance) => (
        <li key={instance.session_id} className="rounded border border-hairline bg-card/50 px-2.5 py-1.5">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <StatusIndicator status={subagentStatusKind(instance.status)} />
            <span className="font-mono text-[11px] text-ink-2">{instance.label || instance.session_id}</span>
            <Badge size="sm" variant="muted">
              {subagentTypeText(instance)}
            </Badge>
            {instance.mode && <span className="font-mono text-[11px] text-ink-3">{instance.mode}</span>}
            {startedText(instance) && <span className="zrcin-nums font-mono text-[11px] text-ink-3">{startedText(instance)}</span>}
            <span className="ml-auto flex items-center gap-1">
              <Button
                size="xs"
                variant="ghost"
                className="text-destructive"
                disabled={busy === instance.session_id}
                onClick={() => onKill(instance)}
                aria-label={`终止 ${instance.session_id}`}
              >
                {busy === instance.session_id ? <Spinner size="sm" className="h-3 w-3" /> : null}
                终止
              </Button>
            </span>
          </div>
        </li>
      ))}
    </ul>
  )
}

export function RunSubagentsPanel({ runID }: { runID: string }) {
  const [data, setData] = useState<RunSubagentsResponse>()
  const [error, setError] = useState<unknown>()
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const confirm = useConfirm()

  async function load() {
    if (loading) return
    setLoading(true)
    setError(undefined)
    try {
      setData(await api.runSubagents(runID))
    } catch (e) {
      setError(e)
    } finally {
      setLoading(false)
    }
  }

  async function kill(instance: RunSubagentInstance) {
    const ok = await confirm({
      title: `终止 ${instance.label || instance.session_id}？`,
      description: '终止是立即动作：子代理被打断退场，父回合继续；结果由父执行者声明，不重放也不恢复。',
      confirmLabel: '终止',
      destructive: true,
    })
    if (!ok) return
    setNotice('')
    setActionError('')
    setBusy(instance.session_id)
    try {
      const res = await api.runSubagentKill(runID, instance.session_id)
      setNotice(res.recorded ? `已终止 ${instance.session_id}，终止已落账。` : `已终止 ${instance.session_id}；但终止未能写进 run 日志，响应里如实标注。`)
      await load()
    } catch (e) {
      setActionError(`终止失败：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy('')
    }
  }

  const rows = data?.instances ?? []
  const failure = error ? failureText(error) : null

  return (
    <section aria-label="子代理" data-testid="run-subagents" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Bot className="h-3.5 w-3.5 text-ink-3" aria-hidden="true" />
        <span className="text-[12px] font-medium text-ink">子代理</span>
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
          aria-label={data ? '重新读取节点子代理' : '读取节点子代理'}
        >
          {loading && !data ? <Spinner size="sm" className="h-3 w-3" /> : <RefreshCw className={`h-3 w-3 ${loading ? 'motion-safe:animate-spin' : ''}`} />}
          {data ? '重新读取' : '读取'}
        </Button>
      </div>
      {!data && !error && (
        <p className="text-[12px] leading-5 text-ink-3">子代理是父回合内派生的原生助手，清单读自节点上的活注册表。</p>
      )}
      {failure && (
        <Callout tone="destructive">
          <span className="zrcin-break">{failure}</span>
          <Button size="xs" variant="outline" className="ml-2" onClick={() => void load()}>
            重试
          </Button>
        </Callout>
      )}
      {notice && <Callout tone="success" onDismiss={() => setNotice('')}>{notice}</Callout>}
      {actionError && <Callout tone="destructive" onDismiss={() => setActionError('')}>{actionError}</Callout>}
      {data && <SubagentRows rows={rows} busy={busy} onKill={(instance) => void kill(instance)} />}
    </section>
  )
}
