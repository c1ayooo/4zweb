// Host-key decisions for an SSH ops connection: first trust and a changed key.
// The ledger update is one field; the sealed credential is kept by the server.

import { Button, Callout, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@cyber/ui'
import { opsTrustDescription, opsTrustTitle, type OpsTrustPrompt } from '@/lib/ops-terminal'

export function TrustPromptBody({ prompt }: { prompt: OpsTrustPrompt }) {
  return (
    <div className="space-y-3">
      <p className="text-[12px] leading-5 text-ink-2">{opsTrustDescription(prompt)}</p>
      {prompt.kind === 'changed' && (
        <Callout tone="warning">若不是刚重装过目标，请先检查网络与主机；确认后会以新指纹替换台账记录。</Callout>
      )}
      <dl className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[12px]">
        <dt className="text-ink-3">台账记录</dt>
        <dd className="zrcin-break font-mono text-[11px] text-ink">{prompt.recorded || '—'}</dd>
        <dt className="text-ink-3">目标实际</dt>
        <dd className="zrcin-break font-mono text-[11px] text-ink">{prompt.actual}</dd>
      </dl>
    </div>
  )
}

export function TerminalFilesTrustDialog({
  prompt,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  prompt: OpsTrustPrompt | null
  busy: boolean
  error: string
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <Dialog open={Boolean(prompt)} onOpenChange={(next) => { if (!next && !busy) onCancel() }}>
      <DialogContent closeLabel="关闭" className="max-w-lg">
        {prompt && (
          <>
            <DialogHeader>
              <DialogTitle>{opsTrustTitle(prompt)}</DialogTitle>
              <DialogDescription className="sr-only">主机指纹确认</DialogDescription>
            </DialogHeader>
            <TrustPromptBody prompt={prompt} />
            {error && <Callout tone="destructive"><span className="zrcin-break">{error}</span></Callout>}
            <DialogFooter>
              <Button size="sm" variant="outline" disabled={busy} onClick={onCancel}>取消</Button>
              <Button size="sm" variant={prompt.kind === 'changed' ? 'destructive' : 'default'} disabled={busy} onClick={onConfirm}>
                {prompt.kind === 'changed' ? '更新指纹' : '信任并写入'}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
