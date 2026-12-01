// SSH terminal URL and host-trust helpers for the remote-operations page.
// The walking/rendering stays in the dialog; this file is the testable part.

import { projectID } from './api.ts'
import type { OpsConnectionInput, OpsConnectionView, OpsReceipt } from './types.ts'

/** The ops terminal is the same WebSocket shape as the node terminal: binary
 *  input/output plus text resize/exit frames. Reattach is the same URL. */
export function opsTerminalURL(connectionID: string, cols: number, rows: number): string {
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
  const project = projectID()
  const prefix = project ? `/p/${encodeURIComponent(project)}` : ''
  const query = new URLSearchParams({ cols: String(cols), rows: String(rows) })
  return `${proto}://${window.location.host}${prefix}/api/ops/connections/${encodeURIComponent(connectionID)}/terminal?${query.toString()}`
}

export type OpsTrustKind = 'first' | 'changed'

/** What the operator needs to decide about a host key. `actual` is only known
 *  when the probe/error text carried it; a terminal's changed-key error does
 *  not, so the caller probes once to obtain it. */
export interface OpsTrustPrompt {
  kind: OpsTrustKind
  recorded: string
  actual: string
  message: string
}

/** The SSH probe reports a mismatch as "记录 …, 实际 <fingerprint>". Reading
 *  the actual key out of that sentence is the only structured source the 05
 *  interface exposes without changing it. */
export function opsFingerprintFromMessage(message: string): string {
  const actual = /实际\s*(SHA256:[A-Za-z0-9+/=]+)/.exec(message)
  return actual ? actual[1] : ''
}

/** A terminal's exit text is the node error verbatim; classify only the two
 *  trust cases and leave every other failure to the generic error path. */
export function opsTrustIssue(message: string): OpsTrustKind | '' {
  if (!message) return ''
  if (message.includes('指纹变了') || message.includes('指纹与记录不一致')) return 'changed'
  if (message.includes('指纹未记录') || message.includes('请先探测并确认')) return 'first'
  return ''
}

/** The prompt for a first-trust receipt or a changed-key probe error. A
 *  first-trust receipt carries the fingerprint; a changed-key error carries
 *  the actual key in its message. */
export function opsTrustFromReceipt(receipt: OpsReceipt, recorded: string): OpsTrustPrompt | null {
  if (receipt.ok && receipt.trust === 'first_trust' && receipt.fingerprint) {
    return { kind: 'first', recorded, actual: receipt.fingerprint, message: '' }
  }
  if (!receipt.ok && receipt.error?.code === 'trust_changed') {
    const actual = opsFingerprintFromMessage(receipt.error.message)
    if (actual) return { kind: 'changed', recorded, actual, message: receipt.error.message }
  }
  return null
}

/** The one field update that records a confirmed key. The sealed credential is
 *  deliberately absent: the update path keeps the stored block. */
export function opsTrustInput(row: OpsConnectionView, fingerprint: string): OpsConnectionInput {
  return {
    kind: row.kind,
    host: row.host,
    port: row.port,
    username: row.username,
    auth: row.auth,
    database: row.database ?? '',
    fingerprint,
    allow_write: row.allow_write,
    tls: row.tls,
    revision: row.revision,
  }
}

export function opsTrustTitle(prompt: OpsTrustPrompt): string {
  return prompt.kind === 'first' ? '信任这台主机？' : '主机指纹变了'
}

export function opsTrustDescription(prompt: OpsTrustPrompt): string {
  if (prompt.kind === 'first') {
    return '这条连接还没有记录主机指纹。确认后指纹写入台账，之后只会对同一把主机密钥发送凭据。'
  }
  return '目标返回的主机密钥与台账记录不同。若不是主机重装，可能有人在中间；确认前不要发送凭据。'
}
