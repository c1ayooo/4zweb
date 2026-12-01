// The manual single-row asset entry: one declared address — a bare domain,
// an IP literal or a CIDR block, optional ports. File import stays the bulk
// path; this form is for the one target the operator wants to register right
// now. The row lands target/in_fence with source manual; an identity that
// already exists answers 409 with the stored row, and the form shows it
// instead of guessing what "already there" means. Success closes the dialog:
// the row is on the table the refresh brings in.
import { useState } from 'react'
import { Plus } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  Spinner,
} from '@cyber/ui'
import { api } from '@/lib/api'

type ManualAssetKind = 'domain' | 'ip' | 'cidr'

const KINDS: { id: ManualAssetKind; label: string; placeholder: string; hint: string }[] = [
  { id: 'domain', label: '域名', placeholder: 'corp.example 或 *.corp.example', hint: '裸域与全部子域落在同一条资产。' },
  { id: 'ip', label: 'IP', placeholder: '10.0.0.5', hint: '单个 IP 地址字面量。' },
  { id: 'cidr', label: '网段 CIDR', placeholder: '10.0.0.0/8', hint: '整段网段落成一条 range 资产。' },
]

const PORT_RE = /^\d+$/

export function AddAssetDialog({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const [kind, setKind] = useState<ManualAssetKind>('domain')
  const [value, setValue] = useState('')
  const [ports, setPorts] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const shape = KINDS.find((k) => k.id === kind)!

  async function submit() {
    if (busy) return
    const address = value.trim()
    if (!address) {
      setError('填写资产地址。')
      return
    }
    const list: string[] = []
    for (const part of ports.split(/[,，\s]+/)) {
      if (!part) continue
      if (!PORT_RE.test(part) || Number(part) < 1 || Number(part) > 65535) {
        setError(`端口「${part}」不是 1-65535 的数字。`)
        return
      }
      list.push(part)
    }
    setBusy(true)
    setError('')
    try {
      await api.addAsset({ kind, value: address, ...(list.length > 0 ? { ports: list } : {}) })
      onClose()
      onAdded()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
      <DialogContent className="max-h-[90dvh] max-w-[calc(100%-2rem)] overflow-y-auto overscroll-contain sm:max-w-md" aria-busy={busy}>
        <DialogHeader>
          <DialogTitle>添加资产</DialogTitle>
          <DialogDescription>
            手工登记一条资产（目标、围栏内）。批量数据仍用「导入」从文件引入；已存在的身份不会重复添加。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Field label="形式">
            <Select value={kind} onValueChange={(next) => setKind(next as ManualAssetKind)}>
              <SelectTrigger className="h-8" aria-label="资产形式">
                <span>{shape.label}</span>
              </SelectTrigger>
              <SelectContent>
                {KINDS.map((k) => (
                  <SelectItem key={k.id} value={k.id}>{k.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="资产地址" hint={shape.hint}>
            <Input
              value={value}
              disabled={busy}
              onChange={(e) => setValue(e.target.value)}
              placeholder={shape.placeholder}
              aria-label="资产地址"
              className="h-8 font-mono text-[12px]"
              spellCheck={false}
              autoCapitalize="none"
              autoFocus
            />
          </Field>
          <Field label="端口（可选）" hint="逗号分隔，如 80,443；只作为资产的展示信息。">
            <Input
              value={ports}
              disabled={busy}
              onChange={(e) => setPorts(e.target.value)}
              placeholder="80,443"
              aria-label="资产端口（可选）"
              className="h-8 font-mono text-[12px]"
              spellCheck={false}
              inputMode="numeric"
            />
          </Field>
          {error && <p className="text-[11px] leading-4 text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter className="gap-2">
          <Button size="sm" variant="ghost" onClick={onClose} disabled={busy}>
            取消
          </Button>
          <Button size="sm" onClick={() => void submit()} disabled={busy} aria-busy={busy}>
            {busy ? <Spinner size="sm" className="mr-1 h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {busy ? '添加中…' : '添加'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
