// WebSocket transport for one 09 file transfer. The dialog owns the UI; this
// file owns the frame sequence and turns node events into progress and a final
// result. Credentials never appear here: the server resolves the ledger row.

import { OPS_FILE_MAX_BYTES, opsFilesName, opsTransferURL, parseOpsTransferEvent } from './ops-files.ts'

export class OpsTransferError extends Error {
  code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'OpsTransferError'
    this.code = code
  }
}

const CHUNK = 256 << 10
const DRAIN = 1 << 20

interface UploadArgs {
  connectionID: string
  path: string
  file: File
  signal?: AbortSignal
  onProgress?: (sent: number, total: number) => void
}

interface DownloadArgs {
  connectionID: string
  path: string
  signal?: AbortSignal
  onProgress?: (sent: number, total: number) => void
}

/** Send file.size exactly: the server rejects a mismatch and leaves no target. */
export function uploadOpsFile({ connectionID, path, file, signal, onProgress }: UploadArgs): Promise<void> {
  if (file.size > OPS_FILE_MAX_BYTES) {
    return Promise.reject(new OpsTransferError('too_large', `文件大小必须在 0..${OPS_FILE_MAX_BYTES} 字节内`))
  }
  if (signal?.aborted) return Promise.reject(new OpsTransferError('aborted', '传输已取消'))
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(opsTransferURL(connectionID, 'upload', path, file.size))
    socket.binaryType = 'arraybuffer'
    let settled = false
    let started = false
    let sent = 0

    const finish = (err?: Error) => {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', abort)
      socket.close()
      if (err) reject(err)
      else resolve()
    }
    const abort = () => finish(new OpsTransferError('aborted', '传输已取消'))
    signal?.addEventListener('abort', abort, { once: true })

    const send = async () => {
      if (started) return
      started = true
      try {
        while (sent < file.size) {
          if (socket.readyState !== WebSocket.OPEN) throw new OpsTransferError('network', '连接已关闭，上传中断')
          while (socket.bufferedAmount > DRAIN && socket.readyState === WebSocket.OPEN) {
            await new Promise((next) => setTimeout(next, 10))
          }
          const end = Math.min(sent + CHUNK, file.size)
          const chunk = await file.slice(sent, end).arrayBuffer()
          if (socket.readyState !== WebSocket.OPEN) throw new OpsTransferError('network', '连接已关闭，上传中断')
          socket.send(chunk)
          sent = end
          onProgress?.(sent, file.size)
        }
        socket.send(JSON.stringify({ type: 'finish' }))
      } catch (err) {
        finish(err instanceof Error ? err : new Error(String(err)))
      }
    }

    socket.onmessage = (event) => {
      if (typeof event.data !== 'string') return
      const message = parseOpsTransferEvent(event.data)
      if (!message) return
      switch (message.type) {
        case 'ready':
          void send()
          break
        case 'progress':
          onProgress?.(message.sent ?? sent, message.total ?? file.size)
          break
        case 'done':
          finish()
          break
        case 'error':
          finish(new OpsTransferError(message.code || 'failed', message.message || '上传失败'))
          break
      }
    }
    socket.onerror = () => finish(new OpsTransferError('network', '传输连接失败'))
    socket.onclose = () => {
      if (!settled) finish(new OpsTransferError('network', '传输连接在完成前关闭'))
    }
  })
}

/** Collect the binary stream and save it only after the node's done frame. */
export function downloadOpsFile({ connectionID, path, signal, onProgress }: DownloadArgs): Promise<string> {
  if (signal?.aborted) return Promise.reject(new OpsTransferError('aborted', '下载已取消'))
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(opsTransferURL(connectionID, 'download', path))
    socket.binaryType = 'arraybuffer'
    const chunks: Uint8Array[] = []
    let received = 0
    let total = 0
    let settled = false

    const finish = (err?: Error, saved = '') => {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', abort)
      socket.close()
      if (err) reject(err)
      else resolve(saved)
    }
    const abort = () => finish(new OpsTransferError('aborted', '下载已取消'))
    signal?.addEventListener('abort', abort, { once: true })

    const save = () => {
      const name = opsFilesName(path)
      const blob = new Blob(chunks as BlobPart[], { type: 'application/octet-stream' })
      const href = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = href
      link.download = name
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(href), 0)
      finish(undefined, name)
    }

    socket.onmessage = (event) => {
      if (event.data instanceof ArrayBuffer) {
        const chunk = new Uint8Array(event.data)
        chunks.push(chunk)
        received += chunk.byteLength
        onProgress?.(received, total)
        return
      }
      if (typeof event.data !== 'string') return
      const message = parseOpsTransferEvent(event.data)
      if (!message) return
      switch (message.type) {
        case 'meta':
          total = message.size ?? 0
          onProgress?.(received, total)
          break
        case 'progress':
          onProgress?.(message.sent ?? received, message.total ?? total)
          break
        case 'done':
          total = message.bytes ?? received
          onProgress?.(received, total)
          save()
          break
        case 'error':
          finish(new OpsTransferError(message.code || 'failed', message.message || '下载失败'))
          break
      }
    }
    socket.onerror = () => finish(new OpsTransferError('network', '传输连接失败'))
    socket.onclose = () => {
      if (!settled) finish(new OpsTransferError('network', '传输连接在完成前关闭'))
    }
  })
}
