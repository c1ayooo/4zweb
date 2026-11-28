import { useRef, useState } from 'react'
import { Check, LoaderCircle, Trash2 } from 'lucide-react'
import {
  Button, Callout, Checkbox, Dialog, DialogContent, DialogDescription,
  DialogFooter, DialogHeader, DialogTitle,
} from '@cyber/ui'
import { api } from '@/lib/api'
import { deleteReceipt } from '@/lib/deleteReceipt'
import type { ProjectDeleteReceipt, ProjectInfo } from '@/lib/types'

/**
 * Destructive confirmation with a visible lifecycle: confirm → pending (no way
 * to double-submit or close early) → success / error (retry keeps the dialog in
 * place). The focus starts on Cancel, so a stray Enter never deletes anything.
 * Retention is chosen here: unchecked, the library mirror goes with the
 * project and export bundles stay — the request always names both explicitly.
 */
export function DeleteProjectDialog({ project, onClose, onDeleted }: {
  project: ProjectInfo
  onClose: () => void
  onDeleted: (id: string) => void
}) {
  const [state, setState] = useState<'confirm' | 'pending' | 'success' | 'error'>('confirm')
  const [error, setError] = useState('')
  const [keepVulns, setKeepVulns] = useState(false)
  const [deleteExports, setDeleteExports] = useState(false)
  const [receipt, setReceipt] = useState<ProjectDeleteReceipt | null>(null)
  const inFlight = useRef(false)
  const pending = state === 'pending'
  const success = state === 'success'

  async function remove() {
    if (inFlight.current || success) return
    inFlight.current = true
    setState('pending')
    setError('')
    try {
      setReceipt(await api.deleteProject(project.id, { keepVulns, deleteExports }))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setState('error')
      inFlight.current = false
      return
    }
    setState('success')
    onDeleted(project.id)
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !pending) onClose() }}>
      <DialogContent
        className={`max-h-[90dvh] max-w-[calc(100%_-_2rem)] overflow-y-auto overscroll-contain rounded-xl sm:max-w-md ${pending ? '[&>button:last-child]:hidden' : ''}`}
        closeLabel="关闭"
        aria-busy={pending}
        onEscapeKeyDown={event => { if (pending) event.preventDefault() }}
        onPointerDownOutside={event => { if (pending) event.preventDefault() }}
        onOpenAutoFocus={event => {
          // Destructive confirmation starts on Cancel, including keyboard use.
          event.preventDefault()
          document.getElementById('cancel-project-deletion')?.focus()
        }}
      >
        <DialogHeader>
          <div
            className={`mb-2 flex h-11 w-11 items-center justify-center rounded-full ${
              success ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive'
            }`}
            aria-hidden="true"
          >
            {pending ? <LoaderCircle className="h-5 w-5 motion-safe:animate-spin" /> : success ? <Check className="h-5 w-5" /> : <Trash2 className="h-5 w-5" />}
          </div>
          <DialogTitle aria-live="polite">{pending ? '正在删除项目…' : success ? '项目已删除' : `删除项目「${project.name}」`}</DialogTitle>
          <DialogDescription className="break-words leading-relaxed">
            {pending ? `正在停止「${project.name}」的运行并清理项目数据，请稍候。`
              : success ? `「${project.name}」已删除，项目列表已自动更新。`
              : '将永久删除项目的项目图谱、工作区、报告与运行日志，无法撤销。'}
          </DialogDescription>
        </DialogHeader>
        {pending ? (
          <div className="space-y-3" role="status">
            <div role="progressbar" aria-label="项目删除进度" aria-valuetext="正在处理，等待服务器确认" className="h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div className="zrcin-progress-indeterminate h-full w-1/3 rounded-full bg-primary" />
            </div>
            <p className="text-[12px] leading-relaxed text-ink-3">运行收尾可能需要一些时间，完成后会自动更新。请保持此窗口打开。</p>
          </div>
        ) : success ? (
          <div className="space-y-2">
            {(() => {
              if (!receipt) return null
              const { lines, errors } = deleteReceipt(receipt)
              return (
                <>
                  {lines.map(line => (
                    <div key={line} role="status" className="text-[13px] text-ink-2">{line}</div>
                  ))}
                  {errors.length > 0 && (
                    <div role="alert">
                      <Callout tone="destructive">
                        部分清理失败，项目已删除但以下数据仍在：
                        <ul className="mt-1 list-disc pl-4">
                          {errors.map(e => <li key={e}>{e}</li>)}
                        </ul>
                      </Callout>
                    </div>
                  )}
                </>
              )
            })()}
          </div>
        ) : (
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-[13px]">
              <Checkbox checked={keepVulns} onCheckedChange={v => setKeepVulns(v === true)} aria-label="保留漏洞库条目" />
              保留漏洞库条目（默认随项目删除）
            </label>
            <label className="flex items-center gap-2 text-[13px]">
              <Checkbox checked={deleteExports} onCheckedChange={v => setDeleteExports(v === true)} aria-label="同时删除导出包" />
              同时删除导出包（默认保留）
            </label>
            <p className="text-[12px] leading-relaxed text-ink-3">全局安装的共享工具会保留；项目工作区内的工具随项目一起删除。</p>
          </div>
        )}
        {error && (
          <div role="alert">
            <Callout tone="destructive">删除失败：{error}</Callout>
          </div>
        )}
        <DialogFooter className="gap-2">
          {pending ? <Button disabled aria-busy="true" className="w-full">正在删除，请稍候…</Button>
            : success ? <Button onClick={onClose}>完成</Button>
            : <>
              <Button id="cancel-project-deletion" variant="outline" onClick={onClose}>取消</Button>
              <Button variant="destructive" onClick={() => void remove()}>{state === 'error' ? '重试删除' : '确认删除'}</Button>
            </>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
