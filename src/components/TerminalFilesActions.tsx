// Entry actions for one SSH ledger row: the terminal and file browser, plus
// the host-key prompt both share. Mounted from ConnectionDetail so Ops.tsx does
// not grow another state machine.

import { useEffect, useState } from 'react'
import { FolderOpen, SquareTerminal } from 'lucide-react'
import { Button, Callout } from '@cyber/ui'
import { api } from '@/lib/api'
import {
  opsFingerprintFromMessage,
  opsTrustFromReceipt,
  opsTrustInput,
  type OpsTrustPrompt,
} from '@/lib/ops-terminal'
import { FilesBrowserDialog } from '@/components/FilesBrowserDialog'
import { TerminalFilesTrustDialog } from '@/components/TerminalFilesTrustDialog'
import { TerminalSshDialog } from '@/components/TerminalSshDialog'
import type { OpsConnectionView } from '@/lib/types'

type Surface = 'terminal' | 'files'

export function TerminalFilesActions({
  row,
  onChanged,
}: {
  row: OpsConnectionView
  onChanged?: () => void
}) {
  const [terminal, setTerminal] = useState(false)
  const [files, setFiles] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [prompt, setPrompt] = useState<OpsTrustPrompt | null>(null)
  const [promptError, setPromptError] = useState('')
  const [pending, setPending] = useState<Surface | ''>('')
  const [local, setLocal] = useState<OpsConnectionView | null>(null)

  useEffect(() => {
    setLocal(null)
  }, [row.id])

  if (row.kind !== 'ssh') return null
  const current: OpsConnectionView = local?.id === row.id ? local : row

  async function probeTrust(): Promise<{ prompt?: OpsTrustPrompt; trusted?: string }> {
    const out = await api.probeOpsConnection(row.id)
    const known = opsTrustFromReceipt(out.receipt, current.fingerprint ?? '')
    if (known) return { prompt: known }
    if (out.receipt.ok && out.receipt.fingerprint) {
      if (out.receipt.trust === 'first_trust') {
        return { prompt: { kind: 'first', recorded: current.fingerprint ?? '', actual: out.receipt.fingerprint, message: '' } }
      }
      // The ledger already trusts this key; the local row is just one poll
      // behind. Do not ask again or PUT a stale revision.
      return { trusted: out.receipt.fingerprint }
    }
    setError(out.receipt.error?.message || out.receipt.error?.code || '探测主机指纹失败')
    return {}
  }

  async function begin(surface: Surface) {
    setError('')
    if (current.fingerprint) {
      open(surface)
      return
    }
    setBusy(surface)
    try {
      const result = await probeTrust()
      if (result.prompt) {
        setPending(surface)
        setPrompt(result.prompt)
        setPromptError('')
      } else if (result.trusted) {
        setLocal({ ...row, fingerprint: result.trusted })
        open(surface)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy('')
    }
  }

  function open(surface: Surface) {
    if (surface === 'terminal') setTerminal(true)
    else setFiles(true)
  }

  async function trustIssue(message: string) {
    if (prompt) return
    setPromptError('')
    const actual = opsFingerprintFromMessage(message)
    if (actual) {
      setPrompt({ kind: 'changed', recorded: current.fingerprint ?? '', actual, message })
      return
    }
    setBusy('trust')
    try {
      const result = await probeTrust()
      if (result.prompt) setPrompt(result.prompt)
      else if (result.trusted) setLocal({ ...row, fingerprint: result.trusted })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy('')
    }
  }

  async function confirmTrust() {
    if (!prompt) return
    setBusy('trust')
    setPromptError('')
    try {
      const out = await api.updateOpsConnection(row.id, opsTrustInput(current, prompt.actual))
      setLocal(out.connection)
      const surface = pending
      setPrompt(null)
      setPending('')
      onChanged?.()
      if (surface) open(surface)
    } catch (err) {
      setPromptError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy('')
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={busy !== ''} onClick={() => void begin('terminal')}>
          <SquareTerminal className="mr-1 h-3.5 w-3.5" />
          终端
        </Button>
        <Button size="sm" variant="outline" disabled={busy !== ''} onClick={() => void begin('files')}>
          <FolderOpen className="mr-1 h-3.5 w-3.5" />
          文件
        </Button>
        {busy === 'trust' && <span className="text-[11px] text-ink-3">读取主机指纹…</span>}
      </div>
      {error && <Callout tone="destructive"><span className="zrcin-break">{error}</span></Callout>}
      <TerminalFilesTrustDialog
        prompt={prompt}
        busy={busy === 'trust'}
        error={promptError}
        onCancel={() => { setPrompt(null); setPending(''); setPromptError('') }}
        onConfirm={() => void confirmTrust()}
      />
      <TerminalSshDialog
        open={terminal}
        row={current}
        onClose={() => setTerminal(false)}
        onTrustIssue={(message) => void trustIssue(message)}
      />
      <FilesBrowserDialog
        open={files}
        row={current}
        onClose={() => setFiles(false)}
        onTrustIssue={(message) => void trustIssue(message)}
      />
    </>
  )
}
