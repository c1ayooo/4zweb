// One asset's labels: read-only badges for a node with no asset record, and
// the operator's add/remove editor when the row has one. Tags never change
// authorization — the component only calls the tag endpoint, never the fence
// one.
import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { Badge, Button, Callout, Input, Spinner } from '@cyber/ui'
import { api } from '@/lib/api'

export function AssetTags({
  tags,
  assetId,
  onChanged,
  className,
}: {
  tags?: string[]
  assetId?: string
  onChanged?: () => void
  className?: string
}) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const list = tags ?? []

  async function mutate(add: string[] = [], remove: string[] = []) {
    if (!assetId || busy) return
    setBusy(true)
    setError('')
    try {
      await api.updateAssetTags(assetId, add, remove)
      onChanged?.()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function addTag() {
    const tag = value.trim()
    if (!tag || busy) return
    await mutate([tag])
    setValue('')
  }

  if (!assetId && list.length === 0) return null
  return (
    <section aria-label="资产标签" className={className}>
      <div className="zrcin-eyebrow mb-1">标签</div>
      <div className="flex flex-wrap items-center gap-1.5">
        {list.map((tag) => (
          <span key={tag} className="inline-flex items-center">
            <Badge size="sm" variant="secondary" className="gap-1 pr-1">
              {tag}
              {assetId && (
                <button
                  type="button"
                  className="rounded p-0.5 text-ink-3 hover:bg-surface-2 hover:text-ink disabled:opacity-50"
                  aria-label={`移除标签 ${tag}`}
                  disabled={busy}
                  onClick={() => void mutate([], [tag])}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </Badge>
          </span>
        ))}
        {assetId && (
          <span className="inline-flex items-center gap-1">
            <Input
              value={value}
              disabled={busy}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void addTag()
                }
              }}
              placeholder="新标签"
              aria-label="新标签"
              className="h-7 w-28 text-[11.5px]"
              spellCheck={false}
            />
            <Button size="xs" variant="outline" disabled={busy || !value.trim()} onClick={() => void addTag()}>
              {busy ? <Spinner size="sm" /> : <Plus className="h-3.5 w-3.5" />}
              <span className="sr-only">添加标签</span>
            </Button>
          </span>
        )}
      </div>
      {error && <Callout tone="destructive" className="mt-1">{error}</Callout>}
    </section>
  )
}
