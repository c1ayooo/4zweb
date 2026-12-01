// One SSH terminal on an ops connection. The WebSocket shape is 08's node
// terminal contract (binary input/output, text resize/exit); the shell keeps
// the session across a browser detach, so reattaching is the same URL. xterm is
// lazy so the remote-operations page never downloads it.

import { Suspense, lazy, useEffect, useState } from 'react'
import {
  Button,
  Callout,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  SkeletonList,
} from '@cyber/ui'
import { opsAddress } from '@/lib/ops'
import { opsTerminalURL, opsTrustIssue } from '@/lib/ops-terminal'
import type { OpsConnectionView } from '@/lib/types'

const NodeTerminal = lazy(() =>
  import('@/components/NodeTerminal').then((m) => ({ default: m.NodeTerminal })),
)

function TerminalFallback() {
  return (
    <div className="flex h-full flex-col gap-3 p-4" aria-busy="true">
      <span className="text-[12px] text-ink-2">终端内核加载中…</span>
      <SkeletonList count={4} />
    </div>
  )
}

export function TerminalSshDialog({
  open,
  row,
  onClose,
  onTrustIssue,
}: {
  open: boolean
  row: OpsConnectionView
  onClose: () => void
  onTrustIssue: (message: string) => void
}) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<'connecting' | 'open' | 'closed'>('connecting')
  const [exit, setExit] = useState('')
  const [fatal, setFatal] = useState(false)

  useEffect(() => {
    if (!open) return
    setAttempt((n) => n + 1)
    setState('connecting')
    setExit('')
    setFatal(false)
  }, [open, row.id])

  function reattach() {
    setState('connecting')
    setExit('')
    setFatal(false)
    setAttempt((n) => n + 1)
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
      <DialogContent closeLabel="关闭" className="flex h-[78dvh] max-h-[78dvh] max-w-5xl flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-mono text-sm">
            <span className="truncate">{opsAddress(row)}</span>
            <span className="text-[11px] font-normal text-ink-3">
              {state === 'open' ? '已连接' : state === 'closed' ? '已断开' : '连接中…'}
            </span>
          </DialogTitle>
          <DialogDescription className="sr-only">SSH 终端</DialogDescription>
        </DialogHeader>
        {(exit || state === 'closed') && (
          <Callout tone={fatal ? 'destructive' : 'warning'}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="zrcin-break min-w-0 flex-1">{exit || '连接已关闭'}</span>
              {opsTrustIssue(exit) && (
                <Button size="xs" variant="outline" onClick={() => onTrustIssue(exit)}>处理主机指纹</Button>
              )}
              <Button size="xs" variant="outline" onClick={reattach}>重新附着</Button>
            </div>
          </Callout>
        )}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg bg-background">
          {open && (
            <Suspense fallback={<TerminalFallback />}>
              <NodeTerminal
                key={`${row.id}:${attempt}`}
                node={opsAddress(row)}
                subtitle="SSH 目标"
                chrome={false}
                resolveURL={(cols, rows) => opsTerminalURL(row.id, cols, rows)}
                onConnect={() => { setState('open'); setExit(''); setFatal(false) }}
                onExit={(message, isFatal) => {
                  setState('closed')
                  setExit(message || '会话已结束')
                  setFatal(isFatal)
                  if (opsTrustIssue(message)) onTrustIssue(message)
                }}
                onDisconnect={() => setState((cur) => (cur === 'closed' ? cur : 'closed'))}
              />
            </Suspense>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
