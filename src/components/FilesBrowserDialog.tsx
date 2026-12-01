// Directory browser for one SSH ops connection. Read/list/mkdir/rename/delete
// use the 07 request/response executor; upload/download use the 09 WebSocket
// and show its progress. The node still owns path validation and consequences.

import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  Download,
  File as FileIcon,
  Folder,
  FolderPlus,
  Pencil,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  Button,
  Callout,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  Input,
  Meter,
  SkeletonList,
  useConfirm,
} from '@cyber/ui'
import { cn } from '@cyber/theme'
import { api } from '@/lib/api'
import { formatBytes } from '@/lib/remote-nodes'
import {
  OPS_FILE_MAX_BYTES,
  opsDeleteEntryConfirm,
  opsFilesChild,
  opsCaughtError,
  opsFilesNameProblem,
  opsFilesParent,
  opsOverwriteConfirm,
  opsReceiptError,
  opsSortEntries,
  opsTransferPercent,
  opsUploadConflict,
} from '@/lib/ops-files'
import { downloadOpsFile, uploadOpsFile } from '@/lib/ops-transfer'
import { opsTrustIssue } from '@/lib/ops-terminal'
import type { OpsConnectionView, OpsDirEntry, OpsDirListing } from '@/lib/types'

export interface FilesTransferView {
  kind: 'upload' | 'download'
  name: string
  sent: number
  total: number
}

export function FilesBrowserBody({
  listing,
  loading,
  error,
  transfer,
  busy,
  onOpenDir,
  onDownload,
  onRename,
  onDelete,
  onRetry,
}: {
  listing: OpsDirListing | null
  loading: boolean
  error: string
  transfer: FilesTransferView | null
  busy: string
  onOpenDir: (path: string) => void
  onDownload: (entry: OpsDirEntry) => void
  onRename: (entry: OpsDirEntry) => void
  onDelete: (entry: OpsDirEntry) => void
  onRetry: () => void
}) {
  if (loading) {
    return <div className="p-4" aria-busy="true"><SkeletonList count={6} /></div>
  }
  if (error) {
    return (
      <div className="p-4">
        <Callout tone="destructive">
          <span className="zrcin-break">{error}</span>
          <Button size="xs" variant="outline" className="ml-2" onClick={onRetry}>重试</Button>
        </Callout>
      </div>
    )
  }
  if (!listing) {
    return <div className="p-4"><EmptyState icon={Folder} title="没有目录内容" description="打开一个绝对路径。" /></div>
  }
  const entries = opsSortEntries(listing.entries ?? [])
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-4">
      {transfer && (
        <div className="space-y-1 zrcin-inset rounded-lg p-2">
          <div className="flex items-center gap-2 text-[11px] text-ink-2">
            <span>{transfer.kind === 'upload' ? '上传' : '下载'}</span>
            <span className="zrcin-break min-w-0 flex-1 truncate font-mono text-ink">{transfer.name}</span>
            <span className="zrcin-nums font-mono text-ink-3">
              {formatBytes(transfer.sent)}{transfer.total > 0 ? ` / ${formatBytes(transfer.total)}` : ''}
            </span>
          </div>
          <Meter value={opsTransferPercent(transfer.sent, transfer.total)} aria-label={`${transfer.kind === 'upload' ? '上传' : '下载'}进度`} />
        </div>
      )}
      {listing.truncated && (
        <Callout tone="warning">{listing.note || '目录达到读取上限，列表已截断。'}</Callout>
      )}
      {entries.length === 0 ? (
        <EmptyState icon={Folder} title="目录为空" description="可以在这里新建目录或上传文件。" />
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full text-left text-[12px]">
            <thead>
              <tr className="text-[11px] text-ink-3">
                <th scope="col" className="py-1.5 pr-2 font-medium">名称</th>
                <th scope="col" className="py-1.5 pr-2 text-right font-medium">大小</th>
                <th scope="col" className="hidden py-1.5 pr-2 font-medium @2xl:table-cell">权限</th>
                <th scope="col" className="hidden py-1.5 pr-2 font-medium @4xl:table-cell">修改时间</th>
                <th scope="col" className="py-1.5 font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {entries.map((entry) => {
                const path = opsFilesChild(listing.path, entry.name)
                const rowsBusy = busy === path || transfer !== null
                return (
                  <tr key={entry.name} className="hover:bg-surface-2">
                    <td className="min-w-0 py-1.5 pr-2">
                      <button
                        type="button"
                        disabled={!entry.is_dir}
                        onClick={() => { if (entry.is_dir) onOpenDir(path) }}
                        className={cn('zrcin-break inline-flex min-w-0 items-center gap-1.5 text-left font-mono text-ink', entry.is_dir && 'hover:underline')}
                      >
                        {entry.is_dir ? <Folder className="h-3.5 w-3.5 shrink-0 text-ink-3" /> : <FileIcon className="h-3.5 w-3.5 shrink-0 text-ink-3" />}
                        <span className="truncate">{entry.name}</span>
                      </button>
                    </td>
                    <td className="zrcin-nums py-1.5 pr-2 text-right font-mono text-ink-2">{entry.is_dir ? '—' : formatBytes(entry.size)}</td>
                    <td className="hidden py-1.5 pr-2 font-mono text-[11px] text-ink-3 @2xl:table-cell">{entry.mode}</td>
                    <td className="hidden py-1.5 pr-2 font-mono text-[11px] text-ink-3 @4xl:table-cell">{entry.mod_time}</td>
                    <td className="py-1.5">
                      <div className="flex items-center justify-end gap-0.5">
                        {!entry.is_dir && (
                          <Button size="icon-xs" variant="ghost" disabled={rowsBusy} onClick={() => onDownload(entry)} aria-label={`下载 ${entry.name}`} title="下载">
                            <Download className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button size="icon-xs" variant="ghost" disabled={rowsBusy} onClick={() => onRename(entry)} aria-label={`重命名 ${entry.name}`} title="重命名">
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="icon-xs" variant="ghost" disabled={rowsBusy} onClick={() => onDelete(entry)} aria-label={`删除 ${entry.name}`} title="删除">
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function FilesBrowserDialog({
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
  const [path, setPath] = useState('/')
  const [draft, setDraft] = useState('/')
  const [listing, setListing] = useState<OpsDirListing | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [transfer, setTransfer] = useState<FilesTransferView | null>(null)
  const [edit, setEdit] = useState<{ kind: 'mkdir' | 'rename'; entry?: OpsDirEntry; name: string; error: string } | null>(null)
  const [notice, setNotice] = useState('')
  const uploadInput = useRef<HTMLInputElement | null>(null)
  const transferAbort = useRef<AbortController | null>(null)
  const confirm = useConfirm()

  async function load(target: string) {
    setLoading(true)
    setError('')
    setNotice('')
    try {
      const out = await api.listOpsFiles(row.id, { path: target })
      const receipt = out.receipt
      if (!receipt.ok) {
        const message = opsReceiptError(receipt, '读取目录失败')
        setError(message)
        if (receipt.error?.code === 'trust_changed') onTrustIssue(message)
        return
      }
      const next = receipt.listing ?? { path: target, entries: [] }
      setPath(next.path || target)
      setDraft(next.path || target)
      setListing(next)
    } catch (err) {
      setError(opsCaughtError(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!open) return
    transferAbort.current?.abort()
    transferAbort.current = null
    setTransfer(null)
    setBusy('')
    setListing(null)
    setError('')
    setNotice('')
    setPath('/')
    setDraft('/')
    void load('/')
    // load is intentionally scoped to this dialog's row; re-running on every
    // render would restart the directory read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, row.id])

  useEffect(() => () => transferAbort.current?.abort(), [])

  async function mutate(kind: 'mkdir' | 'rename', entry: OpsDirEntry | undefined, name: string) {
    const problem = opsFilesNameProblem(name)
    if (problem) {
      setEdit((cur) => (cur ? { ...cur, error: problem } : cur))
      return
    }
    setBusy(entry ? opsFilesChild(path, entry.name) : path)
    try {
      const pathOfEntry = entry ? opsFilesChild(path, entry.name) : ''
      const target = opsFilesChild(path, name.trim())
      const out = kind === 'mkdir'
        ? await api.mkdirOpsFiles(row.id, { path: target })
        : await api.renameOpsFiles(row.id, { path: pathOfEntry, target })
      if (!out.receipt.ok) {
        const message = opsReceiptError(out.receipt, '操作失败')
        setEdit((cur) => (cur ? { ...cur, error: message } : cur))
        return
      }
      setEdit(null)
      setNotice(kind === 'mkdir' ? `已创建 ${target}` : `已重命名为 ${target}`)
      await load(path)
    } catch (err) {
      setEdit((cur) => (cur ? { ...cur, error: opsCaughtError(err) } : cur))
    } finally {
      setBusy('')
    }
  }

  async function remove(entry: OpsDirEntry) {
    const ok = await confirm(opsDeleteEntryConfirm(entry))
    if (!ok) return
    const target = opsFilesChild(path, entry.name)
    setBusy(target)
    setError('')
    try {
      const out = await api.deleteOpsFiles(row.id, { path: target })
      if (!out.receipt.ok) {
        const message = opsReceiptError(out.receipt, '删除失败')
        setError(message)
        if (out.receipt.error?.code === 'trust_changed') onTrustIssue(message)
        return
      }
      setNotice(`已删除 ${target}`)
      await load(path)
    } catch (err) {
      setError(opsCaughtError(err))
    } finally {
      setBusy('')
    }
  }

  async function upload(file: File) {
    const nameProblem = opsFilesNameProblem(file.name)
    if (nameProblem) {
      setError(nameProblem)
      return
    }
    if (file.size > OPS_FILE_MAX_BYTES) {
      setError(`文件大小必须在 0..${OPS_FILE_MAX_BYTES} 字节内`)
      return
    }
    const conflict = opsUploadConflict(listing?.entries ?? [], file.name)
    if (conflict === 'directory') {
      setError(`目标已有同名目录 ${file.name}，未上传`)
      return
    }
    if (conflict === 'file') {
      const ok = await confirm(opsOverwriteConfirm(file.name))
      if (!ok) return
    }
    transferAbort.current?.abort()
    const controller = new AbortController()
    transferAbort.current = controller
    setError('')
    setNotice('')
    setTransfer({ kind: 'upload', name: file.name, sent: 0, total: file.size })
    try {
      await uploadOpsFile({
        connectionID: row.id,
        path: opsFilesChild(path, file.name),
        file,
        signal: controller.signal,
        onProgress: (sent, total) => setTransfer({ kind: 'upload', name: file.name, sent, total }),
      })
      setTransfer(null)
      setNotice(`已上传 ${file.name}`)
      await load(path)
    } catch (err) {
      setTransfer(null)
      if (!controller.signal.aborted) {
        const message = opsCaughtError(err)
        setError(message)
        if (opsTrustIssue(message)) onTrustIssue(message)
      }
    }
  }

  async function download(entry: OpsDirEntry) {
    const target = opsFilesChild(path, entry.name)
    transferAbort.current?.abort()
    const controller = new AbortController()
    transferAbort.current = controller
    setError('')
    setNotice('')
    setTransfer({ kind: 'download', name: entry.name, sent: 0, total: entry.size })
    try {
      const saved = await downloadOpsFile({
        connectionID: row.id,
        path: target,
        signal: controller.signal,
        onProgress: (sent, total) => setTransfer({ kind: 'download', name: entry.name, sent, total: total || entry.size }),
      })
      setTransfer(null)
      setNotice(`已保存 ${saved || entry.name}`)
    } catch (err) {
      setTransfer(null)
      if (!controller.signal.aborted) {
        const message = opsCaughtError(err)
        setError(message)
        if (opsTrustIssue(message)) onTrustIssue(message)
      }
    }
  }

  function cancelTransfer() {
    transferAbort.current?.abort()
    transferAbort.current = null
    setTransfer(null)
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => { if (!next) { cancelTransfer(); onClose() } }}>
      <DialogContent closeLabel="关闭" className="flex h-[82dvh] max-h-[82dvh] max-w-6xl flex-col overflow-hidden @container">
        <DialogHeader>
          <DialogTitle className="zrcin-break font-mono text-sm">{path}</DialogTitle>
          <DialogDescription className="sr-only">远程文件</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="xs" variant="outline" disabled={path === '/' || loading} onClick={() => void load(opsFilesParent(path))} aria-label="上级目录">
            <ArrowUp className="h-3.5 w-3.5" />
          </Button>
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void load(draft.trim()) }}
            aria-label="目录路径"
            spellCheck={false}
            className="h-7 min-w-0 flex-1 font-mono text-[12px]"
          />
          <Button size="xs" variant="outline" disabled={loading} onClick={() => void load(draft.trim())}>打开</Button>
          <Button size="xs" variant="outline" disabled={loading} onClick={() => void load(path)} aria-label="刷新目录">
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'motion-safe:animate-spin')} />
          </Button>
          <Button size="xs" variant="outline" disabled={loading || transfer !== null} onClick={() => setEdit({ kind: 'mkdir', name: '', error: '' })}>
            <FolderPlus className="mr-1 h-3.5 w-3.5" /> 新建目录
          </Button>
          <Button size="xs" variant="outline" disabled={loading || transfer !== null} onClick={() => uploadInput.current?.click()}>
            <Upload className="mr-1 h-3.5 w-3.5" /> 上传
          </Button>
          <input
            ref={uploadInput}
            type="file"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void upload(file)
            }}
          />
          {transfer && (
            <Button size="xs" variant="ghost" onClick={cancelTransfer}>
              <X className="mr-1 h-3.5 w-3.5" /> 取消传输
            </Button>
          )}
        </div>
        {notice && <Callout tone="success">{notice}</Callout>}
        <FilesBrowserBody
          listing={listing}
          loading={loading}
          error={error}
          transfer={transfer}
          busy={busy}
          onOpenDir={(next) => { setDraft(next); void load(next) }}
          onDownload={(entry) => void download(entry)}
          onRename={(entry) => setEdit({ kind: 'rename', entry, name: entry.name, error: '' })}
          onDelete={(entry) => void remove(entry)}
          onRetry={() => void load(path)}
        />
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(edit)} onOpenChange={(next) => { if (!next) setEdit(null) }}>
      <DialogContent closeLabel="关闭" className="max-w-md">
        <DialogHeader>
          <DialogTitle>{edit?.kind === 'mkdir' ? '新建目录' : `重命名 ${edit?.entry?.name ?? ''}`}</DialogTitle>
          <DialogDescription className="sr-only">目录操作</DialogDescription>
        </DialogHeader>
        <Field label="名称">
          <Input
            value={edit?.name ?? ''}
            onChange={(e) => setEdit((cur) => (cur ? { ...cur, name: e.target.value, error: '' } : cur))}
            onKeyDown={(e) => { if (e.key === 'Enter' && edit) void mutate(edit.kind, edit.entry, edit.name) }}
            aria-label="名称"
            spellCheck={false}
            className="font-mono text-[12px]"
          />
        </Field>
        {edit?.error && <Callout tone="destructive">{edit.error}</Callout>}
        <DialogFooter>
          <Button size="sm" variant="outline" onClick={() => setEdit(null)}>取消</Button>
          <Button
            size="sm"
            disabled={!edit || busy !== ''}
            onClick={() => { if (edit) void mutate(edit.kind, edit.entry, edit.name) }}
          >
            {edit?.kind === 'mkdir' ? '创建' : '保存'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  )
}
