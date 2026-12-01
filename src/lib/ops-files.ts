// File-browser path, sorting, confirmation and transfer-frame helpers for the
// remote-operations page. Runtime WebSocket transport lives in ops-transfer.ts;
// this file stays pure so the dialog and tests share one interpretation.

import { projectID } from './api.ts'
import type { OpsDirEntry, OpsFileReceipt } from './types.ts'

/** The 09 node/protocol cap. The server is authoritative; this lets the page
 *  reject an obviously oversized selection before opening a socket. */
export const OPS_FILE_MAX_BYTES = 64 << 20

export function opsReceiptError(receipt: OpsFileReceipt, fallback: string): string {
  return receipt.error?.message || receipt.error?.code || fallback
}

export function opsCaughtError(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export function opsFilesChild(dir: string, name: string): string {
  if (name === '') return dir
  return dir === '/' ? `/${name}` : `${dir}/${name}`
}

export function opsFilesParent(path: string): string {
  if (path === '/' || path === '') return '/'
  const trimmed = path.endsWith('/') ? path.slice(0, -1) : path
  const cut = trimmed.lastIndexOf('/')
  return cut <= 0 ? '/' : trimmed.slice(0, cut)
}

export function opsFilesName(path: string): string {
  if (path === '/' || path === '') return '/'
  const trimmed = path.endsWith('/') ? path.slice(0, -1) : path
  return trimmed.slice(trimmed.lastIndexOf('/') + 1)
}

/** The UI only stops an empty or slash-containing child name; the executor's
 *  one path validation still owns the absolute/target rules and the message. */
export function opsFilesNameProblem(name: string): string {
  const value = name.trim()
  if (value === '') return 'path 不能为空'
  if (value === '.' || value === '..') return '不能包含 .、..、重复斜杠或末尾斜杠'
  if (/[\u0000-\u001f\u007f]/.test(value)) return '不能包含控制字符'
  return ''
}

/** A same-named existing entry decides whether an upload needs an overwrite
 *  confirmation (file) or must stop because the name is a directory. */
export function opsUploadConflict(entries: OpsDirEntry[], name: string): 'file' | 'directory' | '' {
  const found = entries.find((entry) => entry.name === name)
  if (!found) return ''
  return found.is_dir ? 'directory' : 'file'
}

export function opsOverwriteConfirm(name: string): { title: string; description: string; confirmLabel: string; destructive: boolean } {
  return {
    title: `覆盖 ${name}？`,
    description: '目标上的同名文件会在上传完成后被替换；传输中断不会留下半截文件。',
    confirmLabel: '覆盖上传',
    destructive: true,
  }
}

export function opsSortEntries(entries: OpsDirEntry[]): OpsDirEntry[] {
  return [...entries].sort((a, b) => {
    if (a.is_dir !== b.is_dir) return a.is_dir ? -1 : 1
    return a.name.localeCompare(b.name)
  })
}

export function opsDeleteEntryConfirm(entry: OpsDirEntry): { title: string; description: string; confirmLabel: string; destructive: boolean } {
  if (entry.is_dir) {
    return {
      title: `删除目录 ${entry.name}？`,
      description: '只删除空目录；非空目录会被执行体拒绝并说明未做递归删除。目标上的其它内容不受影响。',
      confirmLabel: '删除目录',
      destructive: true,
    }
  }
  return {
    title: `删除文件 ${entry.name}？`,
    description: '删除后不能从平台恢复；目标主机上的这个文件会被移除。',
    confirmLabel: '删除文件',
    destructive: true,
  }
}

export function opsTransferPercent(sent: number, total: number): number {
  if (!Number.isFinite(sent) || sent <= 0) return 0
  if (!Number.isFinite(total) || total <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((sent / total) * 100)))
}

export function opsTransferURL(connectionID: string, direction: 'upload' | 'download', path: string, size?: number): string {
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
  const project = projectID()
  const prefix = project ? `/p/${encodeURIComponent(project)}` : ''
  const query = new URLSearchParams({ direction, path })
  if (direction === 'upload') query.set('size', String(size ?? 0))
  return `${proto}://${window.location.host}${prefix}/api/ops/connections/${encodeURIComponent(connectionID)}/files/transfer?${query.toString()}`
}

export interface OpsTransferEvent {
  type: 'ready' | 'meta' | 'progress' | 'done' | 'error'
  path?: string
  size?: number
  max?: number
  sent?: number
  total?: number
  bytes?: number
  code?: string
  message?: string
}

/** Parse one text event from the 09 transfer socket. Anything unknown or
 *  malformed is null, never a fabricated progress/done. */
export function parseOpsTransferEvent(raw: string): OpsTransferEvent | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (!value || typeof value !== 'object') return null
  const event = value as Record<string, unknown>
  const type = event.type
  if (type !== 'ready' && type !== 'meta' && type !== 'progress' && type !== 'done' && type !== 'error') return null
  const num = (key: string): number | undefined => (typeof event[key] === 'number' && Number.isFinite(event[key]) ? event[key] as number : undefined)
  return {
    type,
    path: typeof event.path === 'string' ? event.path : undefined,
    size: num('size'),
    max: num('max'),
    sent: num('sent'),
    total: num('total'),
    bytes: num('bytes'),
    code: typeof event.code === 'string' ? event.code : undefined,
    message: typeof event.message === 'string' ? event.message : undefined,
  }
}
