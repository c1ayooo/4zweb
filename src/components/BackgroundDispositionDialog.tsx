import { useState } from 'react'
import { Button, Callout, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Spinner, StatusIndicator, useConfirm } from '@cyber/ui'
import { api } from '@/lib/api'
import { backgroundExitText, backgroundKillable, backgroundStatusKind } from '@/lib/run-background.ts'
import type { ProjectBackgroundsResponse, ProjectBackgroundRow } from '@/lib/types.ts'

/**
 * Pause disposition: the operator paused the project, the turns are cancelled,
 * and this panel answers "what is still running on the target". Every row is
 * explicitly 终止 or 保留 — the shell never kills on its own; 保留剩余全部 is
 * the explicit bulk keep that closes the panel, so nothing is skipped
 * silently. A node that could not answer is named, not read as a clean bill.
 */
/** The rows and the honest failure list, without Radix: this is the part an
 * SSR smoke test can pin (Radix Dialog content does not render server-side). */
export function BackgroundRows({ rows, failures, busy, onDispose }: {
  rows: ProjectBackgroundRow[]
  failures: ProjectBackgroundsResponse['nodes_failed']
  busy: string
  onDispose: (row: ProjectBackgroundRow, action: 'kill' | 'keep') => void
}) {
  return (
    <div className="space-y-3">
      {failures.length > 0 && (
        <Callout tone="warning">
          <span className="zrcin-break">
            这些节点无法盘点，可能有未见的后台会话：
            {failures.map(f => ` ${f.node}（${f.reason}）`).join('；')}。
          </span>
        </Callout>
      )}
      {rows.length === 0 ? (
        <p className="text-[12px] leading-5 text-ink-3">
          没有仍在跑的后台会话{failures.length > 0 ? '（以能盘点的节点为准）' : ''}。
        </p>
      ) : (
        <ul role="list" aria-label="待处置后台会话" className="space-y-1">
          {rows.map(row => (
            <li key={`${row.run_id}:${row.session.id}`} className="rounded border border-hairline bg-card/50 px-2.5 py-1.5">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <StatusIndicator status={backgroundStatusKind(row.session)} />
                <span className="font-mono text-[11px] text-ink-2">{row.session.name || row.session.id}</span>
                {row.session.command && (
                  <span className="zrcin-break min-w-0 flex-1 truncate font-mono text-[11px] text-ink-3" title={row.session.command}>
                    {row.session.command}
                  </span>
                )}
                {backgroundExitText(row.session) && (
                  <span className="font-mono text-[11px] text-ink-3">{backgroundExitText(row.session)}</span>
                )}
                <span className="ml-auto flex items-center gap-1">
                  <Button size="xs" variant="ghost" disabled={busy !== ''} onClick={() => onDispose(row, 'kill')} aria-label={`终止 ${row.session.id}`}>
                    {busy === row.session.id ? <Spinner size="sm" className="h-3 w-3" /> : null}
                    终止
                  </Button>
                  <Button size="xs" variant="ghost" disabled={busy !== ''} onClick={() => onDispose(row, 'keep')} aria-label={`保留 ${row.session.id}`}>
                    保留
                  </Button>
                </span>
              </div>
              <p className="font-mono text-[11px] text-ink-3">run {row.run_id}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function BackgroundDispositionDialog({ open, initial, onClose, onChanged }: {
  open: boolean
  initial: ProjectBackgroundsResponse
  onClose: () => void
  onChanged?: () => void
}) {
  const [rows, setRows] = useState<ProjectBackgroundRow[]>(initial.sessions)
  const [failures, setFailures] = useState(initial.nodes_failed)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const confirm = useConfirm()

  async function reload() {
    const next = await api.projectBackgrounds()
    setRows(next.sessions)
    setFailures(next.nodes_failed)
    return next
  }

  async function dispose(row: ProjectBackgroundRow, action: 'kill' | 'keep') {
    setNotice('')
    setError('')
    setBusy(row.session.id)
    try {
      const res = action === 'kill'
        ? await api.runBackgroundKill(row.run_id, row.session.id)
        : await api.keepBackground(row.run_id, row.session.id)
      const label = action === 'kill' ? '已终止' : '已保留'
      setNotice(res.recorded ? `${label} ${row.session.id}，处置已落账。` : `${label} ${row.session.id}；处置未能落账（run 日志已关闭）。`)
      const next = await reload()
      if (next.sessions.length === 0) onChanged?.()
    } catch (e) {
      setError(`${action === 'kill' ? '终止' : '保留'}失败：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy('')
    }
  }

  async function closePanel() {
    // An explicit informed exit, never a silent skip: rows that stay are
    // named, they keep running, and the panel can be reopened from the run
    // page. A dead node must not turn this into a trap.
    if (rows.length > 0) {
      const ok = await confirm({
        title: '仍有未处置的后台会话',
        description: `${rows.length} 个会话继续在节点上运行，面板可稍后从运行页重新打开处置。现在关闭吗？`,
        confirmLabel: '关闭面板',
        destructive: true,
      })
      if (!ok) return
    }
    onClose()
  }

  async function keepAllRemaining() {
    setNotice('')
    setError('')
    setBusy('__all__')
    const failures: string[] = []
    for (const row of rows) {
      try {
        await api.keepBackground(row.run_id, row.session.id)
      } catch (e) {
        failures.push(`${row.session.id}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    setBusy('')
    if (failures.length > 0) {
      setError(`保留失败：${failures.join('；')}`)
      return
    }
    onChanged?.()
    onClose()
  }

  return (
    <Dialog open={open}>
      <DialogContent
        className="max-h-[90dvh] max-w-lg overflow-y-auto overscroll-contain"
        aria-busy={busy !== ''}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>后台会话处置</DialogTitle>
          <DialogDescription>
            项目已暂停，回合已取消；这些是节点上仍在跑的后台命令。逐个终止或保留，保留的继续在目标上运行并记入 run 日志。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {notice && <Callout tone="success">{notice}</Callout>}
          {error && <div role="alert"><Callout tone="destructive">{error}</Callout></div>}
          <BackgroundRows rows={rows} failures={failures} busy={busy} onDispose={(row, action) => void dispose(row, action)} />
        </div>
        <DialogFooter>
          {rows.length > 0 && (
            <Button variant="outline" disabled={busy !== ''} onClick={() => void keepAllRemaining()}>
              {busy === '__all__' ? <><Spinner size="sm" className="mr-1.5" />保留中…</> : `保留剩余全部（${rows.length}）`}
            </Button>
          )}
          <Button variant="outline" disabled={busy !== ''} onClick={() => void closePanel()}>
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
