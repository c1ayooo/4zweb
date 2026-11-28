import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, ShieldOff, Trash2 } from 'lucide-react'
import { Badge, Button, Callout, Input, Select, SelectContent, SelectItem, SelectTrigger } from '@cyber/ui'
import { Panel } from '@/components/Page'
import { api } from '@/lib/api'
import { usePoll } from '@/lib/hooks'
import { useConfirm } from '@cyber/ui'
import { moveKey, removeKey, toggleKey, appendConnection, appendKey, triggerLabel, routeGroups, usableCount } from '@/lib/llm-route'
import type { AsyncState } from '@/lib/hooks'
import type { LlmRouteView } from '@/lib/types.ts'

/**
 * 设置页的账号链管理卡：路由托管（可用号 ≥2）时替换模型网关表单——模型字段
 * 的保存由路由 API 接管，这里的「保存」走 PUT /api/llm-route。改的是操作员
 * 数据（地址、模型、号、顺序、停用）；当前用哪个号、冷却到几点，是运行态，
 * 在项目页头的切换面板里看与改。
 */
export function RouteChainCard({ settings }: { settings: AsyncState<import('@/lib/types.ts').SettingsView> }) {
  const route = usePoll(api.llmRoute, 15000)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  if (route.error) {
    return (
      <Panel title="账号链">
        <Callout tone="destructive">读取失败：{route.error}</Callout>
      </Panel>
    )
  }
  if (!route.data) {
    return (
      <Panel title="账号链">
        <p className="text-body text-ink-3" aria-busy="true">
          读取中…
        </p>
      </Panel>
    )
  }
  const view = route.data

  async function run(body: Parameters<typeof api.saveLlmRoute>[0], what: string) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api.saveLlmRoute(body)
      await route.reload()
      setNotice(`${what}已保存。`)
    } catch (e) {
      setError(`${what}失败：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const groups = routeGroups(view)
  const current = view.current.label || view.current.key_id || '未接管'
  return (
    <Panel
      title="账号链"
      extra={
        <div className="flex items-center gap-2">
          {view.run.dormant && <Badge size="sm" variant="warning">路由休眠</Badge>}
          {view.run.precondition && <Badge size="sm" variant="muted">仅记录</Badge>}
          <Badge size="sm" variant={view.current.configured ? 'success' : 'muted'}>
            {view.current.configured ? '已配置' : '未配置'}
          </Badge>
        </div>
      }
      bodyClassName="space-y-4"
    >
      <div aria-live="polite" className="space-y-2">
        {error && <Callout tone="destructive">{error}</Callout>}
        {notice && <Callout tone="success">{notice}</Callout>}
        {view.run.dormant && <Callout tone="warning">{view.run.dormant}</Callout>}
        {view.run.precondition && <Callout tone="info">在线切换不可用：{view.run.precondition}。改动仍会保存，下次满足条件时生效。</Callout>}
        {view.run.pending_key && <Callout tone="warning">有一个切换待应用，巡检会自动重试。</Callout>}
      </div>
      <p className="text-body text-ink-2">
        多家供应商的账号排成一条链：当前的号被拒、欠费或限流时自动换下一个，恢复后切回排头。
        当前生效：<strong className="zrcin-mono text-ink">{current}</strong>
        {view.run.last_switch && <span className="text-caption text-ink-3"> · 上次切换 {view.run.last_switch}</span>}
      </p>

      <ConnectionList
        view={view}
        groups={groups}
        busy={busy}
        onMove={(id, dir) => void run(moveKey(view, id, dir), '调序')}
        onToggle={(id, disabled) => void run(toggleKey(view, id, disabled), disabled ? '停用' : '恢复')}
        onDelete={(id) => void run(removeKey(view, id), '删除')}
        onAddKey={(entry) => void run(appendKey(view, entry), '添加号')}
        onAddConnection={(entry) => void run(appendConnection(view, entry), '添加家')}
      />

      <p className="text-caption text-ink-3">
        共 {view.keys.length} 个号、{usableCount(view)} 个可用。项目页头的「{triggerLabel(view)}」随时可手动切换当前号。
      </p>
    </Panel>
  )
}

function ConnectionList(props: {
  view: LlmRouteView
  groups: ReturnType<typeof routeGroups>
  busy: boolean
  onMove: (id: string, dir: -1 | 1) => void
  onToggle: (id: string, disabled: boolean) => void
  onDelete: (id: string, label: string) => void
  onAddKey: (entry: { connectionId: string; label: string; apiKey: string }) => void
  onAddConnection: (entry: { label: string; baseURL: string; provider: string; model: string; keyLabel: string; apiKey: string }) => void
}) {
  const { view, groups, busy, onMove, onToggle, onDelete, onAddKey, onAddConnection } = props
  const confirm = useConfirm()
  const [adding, setAdding] = useState<'key' | 'connection' | null>(null)

  return (
    <div className="space-y-3">
      {groups.map((group) => (
        <section key={group.connection.id} aria-label={group.connection.label} className="space-y-1.5">
          <div className="flex items-baseline gap-2">
            <h4 className="text-h4 text-ink">{group.connection.label}</h4>
            <span className="zrcin-mono text-[11px] text-ink-3">{group.connection.model}</span>
            {group.connection.disabled && <Badge size="sm" variant="muted">已停用</Badge>}
          </div>
          <ul role="list" className="space-y-1">
            {group.rows.map((row, index) => (
              <li
                key={row.key.id}
                className="flex items-center gap-1.5 rounded-lg border border-hairline px-2 py-1.5"
              >
                <span className="zrcin-mono w-4 text-center text-[11px] text-ink-3">{index + 1}</span>
                <span className="min-w-0 flex-1 truncate text-ui text-ink">
                  {row.key.label} <span className="zrcin-mono text-[11px] text-ink-3">{row.key.hint}</span>
                </span>
                {view.current.key_id === row.key.id && <Badge size="sm">当前</Badge>}
                {row.state === 'cooldown' && (
                  <Badge size="sm" variant="warning" title={row.lastError}>
                    冷却 {row.cooldownLabel}
                  </Badge>
                )}
                {row.state === 'disabled' && <Badge size="sm" variant="muted">已停用</Badge>}
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={`上移 ${row.key.label}`}
                  disabled={busy || index === 0}
                  onClick={() => onMove(row.key.id, -1)}
                >
                  <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={`下移 ${row.key.label}`}
                  disabled={busy || index === group.rows.length - 1}
                  onClick={() => onMove(row.key.id, 1)}
                >
                  <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={row.state === 'disabled' ? `恢复 ${row.key.label}` : `停用 ${row.key.label}`}
                  disabled={busy}
                  onClick={() => onToggle(row.key.id, row.state !== 'disabled')}
                >
                  <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={`删除 ${row.key.label}`}
                  className="text-destructive"
                  disabled={busy}
                  onClick={() => {
                    void confirm({
                      title: `删除账号 ${row.key.label}？`,
                      description: '该号离开链，其余账号按当前顺序继续。',
                      destructive: true,
                    }).then((ok) => {
                      if (ok) onDelete(row.key.id, row.key.label)
                    })
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
          <Button
            size="xs"
            variant="ghost"
            className="text-ink-2"
            disabled={busy || adding !== null || group.connection.disabled}
            onClick={() => setAdding('key')}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> 在 {group.connection.label} 添加号
          </Button>
          {adding === 'key' && (
            <AddKeyRow
              busy={busy}
              onCancel={() => setAdding(null)}
              onSave={(entry) => {
                setAdding(null)
                onAddKey({ ...entry, connectionId: group.connection.id })
              }}
            />
          )}
        </section>
      ))}

      <div className="border-t border-hairline pt-3">
        {adding === 'connection' ? (
          <AddConnectionRow
            busy={busy}
            onCancel={() => setAdding(null)}
            onSave={(entry) => {
              setAdding(null)
              onAddConnection(entry)
            }}
          />
        ) : (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setAdding('connection')}>
            <Plus className="h-4 w-4" aria-hidden="true" /> 添加家（连接 + 第一个号）
          </Button>
        )}
      </div>
    </div>
  )
}

function AddKeyRow(props: {
  busy: boolean
  onCancel: () => void
  onSave: (entry: { label: string; apiKey: string }) => void
}) {
  const { busy, onCancel, onSave } = props
  const [label, setLabel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const can = Boolean(label.trim() && apiKey.trim())
  return (
    <div className="space-y-1.5 rounded-lg border border-hairline p-2">
      <Input className="h-8" aria-label="号名称" placeholder="号名称" value={label} onChange={(e) => setLabel(e.target.value)} />
      <Input
        className="h-8"
        type="password"
        aria-label="API Key"
        placeholder="API Key（必填）"
        autoComplete="off"
        value={apiKey}
        onChange={(e) => setApiKey(e.target.value)}
      />
      <div className="flex gap-1.5">
        <Button size="sm" variant="outline" className="flex-1" onClick={onCancel} disabled={busy}>
          取消
        </Button>
        <Button
          size="sm"
          className="flex-1"
          disabled={busy || !can}
          onClick={() => onSave({ label: label.trim(), apiKey: apiKey.trim() })}
        >
          添加
        </Button>
      </div>
    </div>
  )
}

function AddConnectionRow(props: {
  busy: boolean
  onCancel: () => void
  onSave: (entry: { label: string; baseURL: string; provider: string; model: string; keyLabel: string; apiKey: string }) => void
}) {
  const { busy, onCancel, onSave } = props
  const [label, setLabel] = useState('')
  const [baseURL, setBaseURL] = useState('')
  const [provider, setProvider] = useState('')
  const [model, setModel] = useState('')
  const [keyLabel, setKeyLabel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const can = Boolean(label.trim() && baseURL.trim() && model.trim() && keyLabel.trim() && apiKey.trim())
  const field = 'space-y-1'
  const fieldLabel = 'block text-ui font-medium text-ink-2'
  return (
    <div className="space-y-2 rounded-lg border border-hairline p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={field}>
          <span className={fieldLabel}>家名称</span>
          <Input className="h-8" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="如 A 家" />
        </label>
        <label className={field}>
          <span className={fieldLabel}>模型名称</span>
          <Input className="h-8" value={model} onChange={(e) => setModel(e.target.value)} placeholder="网关暴露的模型" />
        </label>
        <label className={field}>
          <span className={fieldLabel}>接口地址</span>
          <Input className="h-8" value={baseURL} onChange={(e) => setBaseURL(e.target.value)} placeholder="http://127.0.0.1:4000/v1" />
        </label>
        <label className={field}>
          <span className={fieldLabel}>协议（可空）</span>
          <Select value={provider || '__none__'} onValueChange={(v) => setProvider(v === '__none__' ? '' : v)}>
            <SelectTrigger className="h-8">
              <span>{provider || '由引擎推断'}</span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">由引擎推断</SelectItem>
              <SelectItem value="openai">openai</SelectItem>
              <SelectItem value="anthropic">anthropic</SelectItem>
            </SelectContent>
          </Select>
        </label>
        <label className={field}>
          <span className={fieldLabel}>第一个号的名称</span>
          <Input className="h-8" value={keyLabel} onChange={(e) => setKeyLabel(e.target.value)} placeholder="如 A1 主号" />
        </label>
        <label className={field}>
          <span className={fieldLabel}>API Key（必填）</span>
          <Input className="h-8" type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
        </label>
      </div>
      <div className="flex gap-1.5">
        <Button size="sm" variant="outline" onClick={onCancel} disabled={busy}>
          取消
        </Button>
        <Button
          size="sm"
          disabled={busy || !can}
          onClick={() =>
            onSave({
              label: label.trim(), baseURL: baseURL.trim(), provider: provider.trim(),
              model: model.trim(), keyLabel: keyLabel.trim(), apiKey: apiKey.trim(),
            })
          }
        >
          添加
        </Button>
      </div>
    </div>
  )
}
