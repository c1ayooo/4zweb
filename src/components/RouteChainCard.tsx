import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Pencil, Plus, ShieldOff, Trash2 } from 'lucide-react'
import {
  Badge, Button, Callout, Input, Select, SelectContent, SelectItem, SelectTrigger, useConfirm,
} from '@cyber/ui'
import { cn } from '@cyber/theme'
import { Panel } from '@/components/Page'
import { api } from '@/lib/api'
import type { AsyncState } from '@/lib/hooks'
import {
  appendConnection, appendKey, currentLine, moveKey, removeKey, routeGroups, startView,
  toggleKey, updateConnectionBody, updateKeyBody, usableCount,
  type RouteGroup, type RouteKeyRow,
} from '@/lib/llm-route'
import type { SettingsView, LlmRouteConnection, LlmRouteView, LlmRouteWrite } from '@/lib/types.ts'

/**
 * 设置页的账号链管理卡。路由数据由设置页统一读（AsyncState 注入）：
 *  - 链上还没有号：起始态——当前生效连接（GET /api/settings）显示为第一行，
 *    备注「主号」、家「默认」可改；「添加号」补第二个号时才发生第一次 PUT
 *    （keys[0] 不带 api_key，服务端让它继承当前生效的 Key）。
 *  - 链上已有号：卡片整体替换旧表单——模型字段的保存由路由 API 接管，不再
 *    向 /api/settings 发任何模型字段；顶部一行只读的「当前生效」。
 * 号的备注与 Key 在行内编辑；家的地址/模型在家的标题处编辑，对名下所有号生效。
 * 当前用哪个号、冷却到几点，是运行态：项目页头的切换面板里看与改。
 */
export function RouteChainCard({ route, settings }: {
  route: AsyncState<LlmRouteView>
  settings: AsyncState<SettingsView>
}) {
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  // 出现过的 id 全部记下：删除后不复用（写体 id 唯一且保存后不变）。
  const seenKeys = useRef(new Set<string>())
  const seenConnections = useRef(new Set<string>())
  useEffect(() => {
    if (!route.data) return
    for (const k of route.data.keys) seenKeys.current.add(k.id)
    for (const c of route.data.connections) seenConnections.current.add(c.id)
  }, [route.data])

  async function run(body: LlmRouteWrite, what: string) {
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

  const view = route.data
  if (route.error) {
    return (
      <Panel title="账号链">
        <Callout tone="destructive">读取失败：{route.error}</Callout>
        <Button size="xs" variant="outline" className="mt-2" onClick={route.reload}>重试</Button>
      </Panel>
    )
  }
  if (!view) {
    return (
      <Panel title="账号链">
        <p className="text-body text-ink-3" aria-busy="true">读取中…</p>
      </Panel>
    )
  }

  const callouts = (
    <div aria-live="polite" className="space-y-2">
      {error && <Callout tone="destructive">{error}</Callout>}
      {notice && <Callout tone="success">{notice}</Callout>}
      {view.run.dormant && <Callout tone="warning">{view.run.dormant}</Callout>}
      {view.run.precondition && <Callout tone="info">在线切换不可用：{view.run.precondition}。改动仍会保存，下次满足条件时生效。</Callout>}
      {view.run.pending_key && <Callout tone="warning">有一个切换待应用，巡检会自动重试。</Callout>}
    </div>
  )

  // 起始态：还没有号。旧表单（ModelConnection）仍在页面上方，这里只做预览与添加。
  if (view.keys.length === 0) {
    return (
      <Panel title="账号链" bodyClassName="space-y-3">
        {callouts}
        {settings.error ? (
          <Callout tone="destructive">读取失败：{settings.error}</Callout>
        ) : !settings.data ? (
          <p className="text-body text-ink-3" aria-busy="true">读取当前生效连接…</p>
        ) : (
          <ChainStart
            settings={settings.data}
            busy={busy}
            avoidKeys={seenKeys.current}
            avoidConnections={seenConnections.current}
            onSave={(body) => void run(body, '添加号')}
          />
        )}
        <p className="text-caption text-ink-3">
          还没有账号链：上方的模型连接表单仍然生效。添加第二个号后，模型字段的保存改由链接管。
        </p>
      </Panel>
    )
  }

  const groups = routeGroups(view)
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
      bodyClassName="p-0"
    >
      <div className="space-y-3 px-3 py-3">
        {callouts}
        {/* 只读的当前生效行：<备注> · <家> · <模型>。切换在项目页头的面板里做。 */}
        <p className="text-caption text-ink-2" data-testid="route-chain-current">
          当前生效：<span className="zrcin-mono text-ink">{currentLine(view)}</span>
          {view.run.last_switch && <span className="text-ink-3"> · 上次切换 {view.run.last_switch}</span>}
        </p>
      </div>
      <GroupList
        view={view}
        groups={groups}
        busy={busy}
        avoidKeys={seenKeys.current}
        avoidConnections={seenConnections.current}
        onMove={(id, dir) => void run(moveKey(view, id, dir), '调序')}
        onToggle={(id, disabled) => void run(toggleKey(view, id, disabled), disabled ? '停用' : '恢复')}
        onDelete={(id) => void run(removeKey(view, id), '删除')}
        onUpdateKey={(id, patch) => void run(updateKeyBody(view, id, patch), '编辑号')}
        onUpdateConnection={(id, patch) => void run(updateConnectionBody(view, id, patch), '编辑家')}
        onAddKey={(entry) => void run(appendKey(view, entry, seenKeys.current), '添加号')}
        onAddConnection={(entry) => void run(appendConnection(view, entry, seenKeys.current), '添加家')}
      />
      <div className="border-t border-hairline px-3 py-2.5">
        <p className="text-caption text-ink-3">共 {view.keys.length} 个号，{usableCount(view)} 个可用。</p>
      </div>
    </Panel>
  )
}

/** 起始态：当前生效连接预填为第一行（备注「主号」、家「默认」，可改）。
 *  添加第二个号之前不保存任何东西——写体在这里现场构造。 */
function ChainStart({ settings, busy, avoidKeys, avoidConnections, onSave }: {
  settings: SettingsView
  busy: boolean
  avoidKeys: ReadonlySet<string>
  avoidConnections: ReadonlySet<string>
  onSave: (body: LlmRouteWrite) => void
}) {
  const [keyLabel, setKeyLabel] = useState('主号')
  const [familyLabel, setFamilyLabel] = useState('默认')
  // 起始态的「链」是一份未保存的草稿视图：家字段来自 GET /api/settings。
  const draft = startView(settings, keyLabel.trim() || '主号', familyLabel.trim() || '默认')
  return (
    <div className="space-y-2" data-testid="route-chain-start">
      <div className="zrcin-inset rounded-lg p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="zrcin-mono text-[11px] text-ink-3">1</span>
          <Input
            aria-label="第一行备注"
            value={keyLabel}
            onChange={(e) => setKeyLabel(e.target.value)}
            className="h-8 w-36"
          />
          <Input
            aria-label="第一行家名称"
            value={familyLabel}
            onChange={(e) => setFamilyLabel(e.target.value)}
            className="h-8 w-28"
          />
          <span className="text-caption text-ink-3">·</span>
          <span className="zrcin-mono text-caption text-ink-2">{settings.model}</span>
          <Badge size="sm" variant={settings.api_key_set ? 'success' : 'muted'}>
            {settings.api_key_set ? 'Key 已存' : '未配置 Key'}
          </Badge>
        </div>
        <p className="mt-1 text-caption text-ink-3">
          {settings.base_url} · 当前生效连接，取自模型连接设置；第一个号启用时继承这把 Key。
        </p>
      </div>
      <AddKeyEntry
        view={draft}
        busy={busy}
        avoidKeys={avoidKeys}
        avoidConnections={avoidConnections}
        onAddExisting={(entry) => onSave(appendKey(draft, entry, avoidKeys))}
        onAddNew={(entry) => onSave(appendConnection(draft, entry, avoidConnections))}
      />
    </div>
  )
}

/** 链体：按家分块（同家的号在链上连续），块间 hairline 分隔。 */
function GroupList(props: {
  view: LlmRouteView
  groups: RouteGroup[]
  busy: boolean
  avoidKeys: ReadonlySet<string>
  avoidConnections: ReadonlySet<string>
  onMove: (id: string, dir: -1 | 1) => void
  onToggle: (id: string, disabled: boolean) => void
  onDelete: (id: string) => void
  onUpdateKey: (id: string, patch: { label?: string; apiKey?: string }) => void
  onUpdateConnection: (id: string, patch: { label?: string; baseURL?: string; provider?: string; model?: string; contextWindow?: number; maxTokens?: number }) => void
  onAddKey: (entry: { connectionId: string; label: string; apiKey: string }) => void
  onAddConnection: (entry: { label: string; baseURL: string; provider: string; model: string; contextWindow?: number; maxTokens?: number; keyLabel: string; apiKey: string }) => void
}) {
  const { view, groups, busy, onMove, onToggle, onDelete, onUpdateKey, onUpdateConnection, onAddKey, onAddConnection } = props
  const confirm = useConfirm()
  const [editing, setEditing] = useState<{ kind: 'key' | 'connection'; id: string } | null>(null)
  const toggle = (kind: 'key' | 'connection', id: string) =>
    setEditing((current) => (current && current.kind === kind && current.id === id ? null : { kind, id }))
  return (
    <div className="divide-y divide-hairline border-t border-hairline">
      {groups.map((group) => (
        <section key={group.connection.id} aria-label={group.connection.label} className="px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-h4 text-ink">{group.connection.label}</h4>
            {group.connection.disabled && <Badge size="sm" variant="muted">已停用</Badge>}
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={`编辑家 ${group.connection.label}`}
              title="改这一家的地址、模型等字段，对名下所有号生效"
              disabled={busy}
              onClick={() => toggle('connection', group.connection.id)}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <span className="zrcin-mono ml-auto text-[11px] text-ink-3">{group.connection.model}</span>
          </div>
          {editing?.kind === 'connection' && editing.id === group.connection.id && (
            <ConnectionEditForm
              connection={group.connection}
              rowCount={group.rows.length}
              busy={busy}
              onCancel={() => setEditing(null)}
              onSave={(patch) => {
                setEditing(null)
                onUpdateConnection(group.connection.id, patch)
              }}
            />
          )}
          <ul role="list" className="mt-1">
            {group.rows.map((row, index) => (
              <li
                key={row.key.id}
                role="listitem"
                aria-current={row.state === 'current' ? 'true' : undefined}
                className={cn('zrcin-hover-row rounded-lg px-2 py-2', row.state === 'disabled' && 'opacity-55')}
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 truncate text-ui font-medium text-ink">{row.key.label}</span>
                  <span className="zrcin-mono text-[11px] text-ink-3">{row.key.hint}</span>
                  {row.state === 'current' && <Badge size="sm">当前</Badge>}
                  {row.pin === 'manual' && (
                    <Badge size="sm" variant="outline" title="手动指定的号；被拒后照常冷却并顺延">手动</Badge>
                  )}
                  {row.pin === 'strict' && (
                    <Badge size="sm" variant="outline" title="严格钉住：失败只冷却该号，不顺延">严格</Badge>
                  )}
                  {row.state === 'cooldown' && (
                    <Badge size="sm" variant="warning" title={row.lastError || undefined}>
                      冷却 {row.cooldownLabel}
                    </Badge>
                  )}
                  {row.state === 'disabled' && <Badge size="sm" variant="muted">已停用</Badge>}
                  <span className="ml-auto flex shrink-0 items-center">
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`编辑号 ${row.key.label}`}
                      disabled={busy}
                      onClick={() => toggle('key', row.key.id)}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`上移 ${row.key.label}`}
                      title={index === 0 ? '已是本家第一个' : '上移（只在本家内）'}
                      disabled={busy || index === 0}
                      onClick={() => onMove(row.key.id, -1)}
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`下移 ${row.key.label}`}
                      title={index === group.rows.length - 1 ? '已是本家最后一个' : '下移（只在本家内）'}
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
                          if (ok) onDelete(row.key.id)
                        })
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </span>
                </div>
                {/* 每行都带家·模型：链上不同家的号靠它区分。 */}
                <p className="mt-0.5 text-caption text-ink-3">
                  {group.connection.label} · <span className="zrcin-mono">{group.connection.model}</span>
                </p>
                {editing?.kind === 'key' && editing.id === row.key.id && (
                  <KeyEditForm
                    row={row}
                    busy={busy}
                    onCancel={() => setEditing(null)}
                    onSave={(patch) => {
                      setEditing(null)
                      onUpdateKey(row.key.id, patch)
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <div className="px-3 py-2.5">
        <AddKeyEntry
          view={props.view}
          busy={busy}
          avoidKeys={props.avoidKeys}
          avoidConnections={props.avoidConnections}
          onAddExisting={(entry) => {
            onAddKey(entry)
          }}
          onAddNew={(entry) => {
            onAddConnection(entry)
          }}
        />
      </div>
    </div>
  )
}

/** 行内编辑一个号：备注；Key 留空 = 保留已存值。 */
function KeyEditForm({ row, busy, onCancel, onSave }: {
  row: RouteKeyRow
  busy: boolean
  onCancel: () => void
  onSave: (patch: { label?: string; apiKey?: string }) => void
}) {
  const [label, setLabel] = useState(row.key.label)
  const [apiKey, setApiKey] = useState('')
  return (
    <div className="zrcin-inset mt-2 space-y-1.5 rounded-lg p-2.5">
      <Input
        className="h-8"
        aria-label={`编辑 ${row.key.label} 备注`}
        value={label}
        onChange={(e) => setLabel(e.target.value)}
      />
      <Input
        className="h-8"
        type="password"
        autoComplete="off"
        aria-label={`更换 ${row.key.label} 的 Key`}
        placeholder="留空保留已存 Key"
        value={apiKey}
        onChange={(e) => setApiKey(e.target.value)}
      />
      <div className="flex gap-1.5">
        <Button size="sm" variant="outline" className="flex-1" onClick={onCancel} disabled={busy}>取消</Button>
        <Button
          size="sm"
          className="flex-1"
          disabled={busy || !label.trim()}
          onClick={() => onSave({ label: label.trim(), apiKey: apiKey.trim() })}
        >
          保存
        </Button>
      </div>
    </div>
  )
}

/** 行内编辑一家的连接字段；改的是这一家的字段，对名下所有号生效。 */
function ConnectionEditForm({ connection, rowCount, busy, onCancel, onSave }: {
  connection: LlmRouteConnection
  rowCount: number
  busy: boolean
  onCancel: () => void
  onSave: (patch: { label?: string; baseURL?: string; provider?: string; model?: string; contextWindow?: number; maxTokens?: number }) => void
}) {
  const [label, setLabel] = useState(connection.label)
  const [baseURL, setBaseURL] = useState(connection.base_url)
  const [model, setModel] = useState(connection.model)
  const [provider, setProvider] = useState(connection.provider ?? '')
  const [contextWindow, setContextWindow] = useState(
    connection.context_window !== undefined ? String(connection.context_window) : '',
  )
  const [maxTokens, setMaxTokens] = useState(
    connection.max_tokens !== undefined ? String(connection.max_tokens) : '',
  )
  const [problem, setProblem] = useState('')
  const fieldLabel = 'block text-ui font-medium text-ink-2'
  function save() {
    const context = optionalInt(contextWindow)
    const tokens = optionalInt(maxTokens)
    if (context === 'invalid' || tokens === 'invalid') {
      setProblem('上下文窗口与输出上限必须是非负整数。')
      return
    }
    onSave({
      label: label.trim(), baseURL: baseURL.trim(), provider: provider.trim(), model: model.trim(),
      ...(context === undefined ? {} : { contextWindow: context }),
      ...(tokens === undefined ? {} : { maxTokens: tokens }),
    })
  }
  return (
    <div className="zrcin-inset mt-2 space-y-2 rounded-lg p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="space-y-1">
          <span className={fieldLabel}>家名称</span>
          <Input className="h-8" aria-label={`编辑家 ${connection.label} 名称`} value={label} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className={fieldLabel}>模型名称</span>
          <Input className="h-8" aria-label={`编辑家 ${connection.label} 模型`} value={model} onChange={(e) => setModel(e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className={fieldLabel}>接口地址</span>
          <Input className="h-8" aria-label={`编辑家 ${connection.label} 接口地址`} value={baseURL} onChange={(e) => setBaseURL(e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className={fieldLabel}>协议（可空）</span>
          <Select value={provider || '__none__'} onValueChange={(v) => setProvider(v === '__none__' ? '' : v)}>
            <SelectTrigger className="h-8" aria-label={`编辑家 ${connection.label} 协议`}>
              <span>{provider || '由引擎推断'}</span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">由引擎推断</SelectItem>
              <SelectItem value="openai">openai</SelectItem>
              <SelectItem value="anthropic">anthropic</SelectItem>
            </SelectContent>
          </Select>
        </label>
        <label className="space-y-1">
          <span className={fieldLabel}>上下文窗口（可选）</span>
          <Input className="h-8" inputMode="numeric" aria-label={`编辑家 ${connection.label} 上下文窗口`} value={contextWindow} onChange={(e) => setContextWindow(e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className={fieldLabel}>输出上限（可选）</span>
          <Input className="h-8" inputMode="numeric" aria-label={`编辑家 ${connection.label} 输出上限`} value={maxTokens} onChange={(e) => setMaxTokens(e.target.value)} />
        </label>
      </div>
      {problem && <Callout tone="destructive">{problem}</Callout>}
      <p className="text-caption text-ink-3">影响该家 {rowCount} 个号。</p>
      <div className="flex gap-1.5">
        <Button size="sm" variant="outline" onClick={onCancel} disabled={busy}>取消</Button>
        <Button size="sm" disabled={busy || !label.trim() || !baseURL.trim() || !model.trim()} onClick={save}>保存</Button>
      </div>
    </div>
  )
}

/** 可选非负整数字段：空 = 不带；非数字 = 'invalid'。 */
function optionalInt(raw: string): number | undefined | 'invalid' {
  const t = raw.trim()
  if (!t) return undefined
  if (!/^\d+$/.test(t)) return 'invalid'
  return Number(t)
}

/** 添加号：选已有的家，或新建家（填家字段 + 第一个号）。新号必须带 Key。
 *  起始态与链态共用：view 由调用方给定（链态是服务端文档，起始态是草稿）。 */
function AddKeyEntry({ view, busy, avoidKeys, avoidConnections, onAddExisting, onAddNew }: {
  view: LlmRouteView
  busy: boolean
  avoidKeys: ReadonlySet<string>
  avoidConnections: ReadonlySet<string>
  onAddExisting: (entry: { connectionId: string; label: string; apiKey: string }) => void
  onAddNew: (entry: { label: string; baseURL: string; provider: string; model: string; contextWindow?: number; maxTokens?: number; keyLabel: string; apiKey: string }) => void
}) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [connectionID, setConnectionID] = useState('')
  const [label, setLabel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [familyLabel, setFamilyLabel] = useState('')
  const [baseURL, setBaseURL] = useState('')
  const [provider, setProvider] = useState('')
  const [model, setModel] = useState('')
  const [contextWindow, setContextWindow] = useState('')
  const [maxTokens, setMaxTokens] = useState('')
  const [problem, setProblem] = useState('')
  const connections = view.connections.filter((c) => !c.disabled)
  const chosen = connectionID || connections[0]?.id || ''
  if (!open) {
    return (
      <Button size="sm" variant="outline" disabled={busy} onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" aria-hidden="true" /> 添加号
      </Button>
    )
  }
  function submit() {
    if (mode === 'existing') {
      if (!chosen) return
      onAddExisting({ connectionId: chosen, label: label.trim(), apiKey: apiKey.trim() })
    } else {
      const context = optionalInt(contextWindow)
      const tokens = optionalInt(maxTokens)
      if (context === 'invalid' || tokens === 'invalid') {
        setProblem('上下文窗口与输出上限必须是非负整数。')
        return
      }
      onAddNew({
        label: familyLabel.trim(), baseURL: baseURL.trim(), provider: provider.trim(), model: model.trim(),
        ...(context === undefined ? {} : { contextWindow: context }),
        ...(tokens === undefined ? {} : { maxTokens: tokens }),
        keyLabel: label.trim(), apiKey: apiKey.trim(),
      })
    }
    setOpen(false)
  }
  const can = Boolean(label.trim() && apiKey.trim())
  return (
    <div className="zrcin-inset space-y-2 rounded-lg p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-ui font-medium text-ink">添加号</span>
        {view.connections.length > 0 && (
          <label className="flex items-center gap-1.5 text-caption text-ink-2">
            <input
              type="radio"
              name="add-key-mode"
              checked={mode === 'existing'}
              onChange={() => setMode('existing')}
              disabled={busy}
            />
            挂到已有的家
          </label>
        )}
        <label className="flex items-center gap-1.5 text-caption text-ink-2">
          <input
            type="radio"
            name="add-key-mode"
            checked={mode === 'new'}
            onChange={() => setMode('new')}
            disabled={busy}
          />
          新建家
        </label>
      </div>
      {mode === 'existing' && connections.length > 0 && (
        <Select value={chosen} onValueChange={setConnectionID} disabled={busy}>
          <SelectTrigger aria-label="选择所属家" className="h-8">
            <span>{connections.find((c) => c.id === chosen)?.label ?? '选择家'}</span>
          </SelectTrigger>
          <SelectContent>
            {connections.map((c) => (
              <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {mode === 'new' && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="block text-ui font-medium text-ink-2">家名称</span>
            <Input className="h-8" aria-label="新家名称" value={familyLabel} onChange={(e) => setFamilyLabel(e.target.value)} placeholder="如 A 家" />
          </label>
          <label className="space-y-1">
            <span className="block text-ui font-medium text-ink-2">模型名称</span>
            <Input className="h-8" aria-label="新家模型" value={model} onChange={(e) => setModel(e.target.value)} placeholder="网关暴露的模型" />
          </label>
          <label className="space-y-1">
            <span className="block text-ui font-medium text-ink-2">接口地址</span>
            <Input className="h-8" aria-label="新家接口地址" value={baseURL} onChange={(e) => setBaseURL(e.target.value)} placeholder="http://127.0.0.1:4000/v1" />
          </label>
          <label className="space-y-1">
            <span className="block text-ui font-medium text-ink-2">协议（可空）</span>
            <Select value={provider || '__none__'} onValueChange={(v) => setProvider(v === '__none__' ? '' : v)} disabled={busy}>
              <SelectTrigger className="h-8" aria-label="新家协议">
                <span>{provider || '由引擎推断'}</span>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">由引擎推断</SelectItem>
                <SelectItem value="openai">openai</SelectItem>
                <SelectItem value="anthropic">anthropic</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="space-y-1">
            <span className="block text-ui font-medium text-ink-2">上下文窗口（可选）</span>
            <Input className="h-8" inputMode="numeric" aria-label="新家上下文窗口" value={contextWindow} onChange={(e) => setContextWindow(e.target.value)} />
          </label>
          <label className="space-y-1">
            <span className="block text-ui font-medium text-ink-2">输出上限（可选）</span>
            <Input className="h-8" inputMode="numeric" aria-label="新家输出上限" value={maxTokens} onChange={(e) => setMaxTokens(e.target.value)} />
          </label>
        </div>
      )}
      <Input
        className="h-8"
        aria-label="新号备注"
        placeholder="号备注，如 A2"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
      />
      <Input
        className="h-8"
        type="password"
        autoComplete="off"
        aria-label="新号 API Key"
        placeholder="API Key（必填）"
        value={apiKey}
        onChange={(e) => setApiKey(e.target.value)}
      />
      {problem && <Callout tone="destructive">{problem}</Callout>}
      <div className="flex gap-1.5">
        <Button size="sm" variant="outline" className="flex-1" onClick={() => setOpen(false)} disabled={busy}>
          取消
        </Button>
        <Button
          size="sm"
          className="flex-1"
          disabled={busy || !can || (mode === 'existing' && !chosen) || (mode === 'new' && (!familyLabel.trim() || !baseURL.trim() || !model.trim()))}
          aria-busy={busy}
          onClick={submit}
        >
          添加
        </Button>
      </div>
    </div>
  )
}
