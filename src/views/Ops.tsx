// 执行环境 · 远程操作: the connection ledger and the one manual form. Every
// operation runs on the ledger row's node; this page only reads the ledger and
// hands the operator's explicit form to the same create/update routes the API
// already enforces.

import { useMemo, useState } from 'react'
import {
  Activity,
  Database,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  Server,
  ShieldAlert,
  Trash2,
} from 'lucide-react'
import {
  Badge,
  Button,
  Callout,
  EmptyState,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SkeletonList,
  Switch,
  Textarea,
  useConfirm,
} from '@cyber/ui'
import { cn } from '@cyber/theme'
import { Page, Panel, pageBodyPad, pageGutter } from '@/components/Page'
import { CopyButton } from '@/components/CopyButton'
import { TerminalFilesActions } from '@/components/TerminalFilesActions'
import { DatabaseClient } from '@/views/DatabaseClient'
import { api } from '@/lib/api'
import { dbWriteSwitchConfirm } from '@/lib/database'
import { useLoad, usePoll } from '@/lib/hooks'
import {
  emptyOpsForm,
  formFromConnection,
  OPS_KINDS,
  OPS_TLS_MODES,
  opsAddress,
  opsAuthLabel,
  opsDeleteConfirm,
  opsFormInput,
  opsFormReady,
  opsGroups,
  opsHasTLS,
  opsIsSSH,
  opsKindMeta,
  opsPassword,
  opsPrivateKey,
  opsProbeReading,
  opsSourceLabel,
  opsSourceStateLabel,
  opsTLSLabel,
  type OpsForm,
} from '@/lib/ops'
import type { OpsConnectionView, OpsCredentialFact, OpsKind, OpsReceipt, OpsTLS } from '@/lib/types'

export function Ops() {
  const connections = usePoll(api.opsConnections, 5000)
  const facts = useLoad(api.opsCredentialFacts, [])
  const [selected, setSelected] = useState<string>('')
  const [clientID, setClientID] = useState('')
  const [editingID, setEditingID] = useState('')
  const [form, setForm] = useState<OpsForm | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [probes, setProbes] = useState<Record<string, OpsReceipt>>({})

  const rows = connections.data?.connections ?? []
  const groups = useMemo(() => opsGroups(rows), [rows])
  const current = rows.find((row) => row.id === selected) ?? null
  const client = rows.find((row) => row.id === clientID) ?? null

  const startCreate = () => {
    setError('')
    setNotice('')
    setEditingID('')
    setSelected('')
    setForm(emptyOpsForm())
  }

  const startEdit = (row: OpsConnectionView) => {
    setError('')
    setNotice('')
    setEditingID(row.id)
    setSelected(row.id)
    setForm(formFromConnection(row))
  }

  async function startPrefill(fact: OpsCredentialFact) {
    setError('')
    try {
      const prefill = await api.opsCredentialPrefill(fact.id)
      setSelected('')
      setEditingID('')
      setForm(emptyOpsForm({ id: fact.id, host: prefill.prefill.host, username: prefill.prefill.username }))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  async function submit() {
    if (!form || busy || !opsFormReady(form)) return
    setBusy(true)
    setError('')
    try {
      const input = opsFormInput(form, Boolean(editingID))
      const saved = editingID
        ? await api.updateOpsConnection(editingID, input)
        : await api.createOpsConnection(input)
      setSelected(saved.connection.id)
      setEditingID('')
      setNotice('已保存')
      setForm(null)
      connections.reload()
      facts.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function remove(row: OpsConnectionView) {
    setBusy(true)
    setError('')
    try {
      await api.deleteOpsConnection(row.id)
      setSelected('')
      setEditingID('')
      setForm(null)
      setNotice('')
      connections.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function probe(row: OpsConnectionView) {
    setBusy(true)
    setError('')
    try {
      const out = await api.probeOpsConnection(row.id)
      setProbes((prev) => ({ ...prev, [row.id]: out.receipt }))
      connections.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page
      title="远程操作"
      scroll={false}
      className="@container"
      actions={
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => connections.reload()} disabled={connections.loading || connections.refreshing}>
            <RefreshCw className={cn('h-3.5 w-3.5', connections.refreshing && 'motion-safe:animate-spin')} aria-hidden="true" />
            刷新
          </Button>
          <Button size="sm" onClick={() => startCreate()}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            新建连接
          </Button>
        </div>
      }
    >
      {client ? (
        <div className={cn('h-full min-h-0', pageBodyPad, pageGutter)}>
          <DatabaseClient row={client} onClose={() => setClientID('')} onChanged={() => connections.reload()} />
        </div>
      ) : (
      <div className={cn('flex h-full min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain @4xl:flex-row @4xl:overflow-hidden', pageBodyPad, pageGutter)}>
        <div className="min-w-0 flex-none space-y-3 @4xl:flex-1 @4xl:overflow-y-auto @4xl:pr-1">
          {connections.error && (
            <Callout tone="destructive">
              {connections.error}
              <Button size="xs" variant="outline" className="ml-2" onClick={connections.reload}>重试</Button>
            </Callout>
          )}
          {connections.loading && (
            <Panel bodyClassName="p-4"><SkeletonList count={4} /></Panel>
          )}
          {!connections.loading && !connections.error && rows.length === 0 && (
            <Panel bodyClassName="p-0">
              <EmptyState
                icon={Server}
                title="还没有连接"
                description="新建一条 SSH 或数据库连接；执行者声明带结构块的凭据事实时也会出现在这里。"
              />
            </Panel>
          )}
          {!connections.loading && groups.ssh.length > 0 && (
            <ConnectionGroup title="SSH" icon={<Server className="h-3.5 w-3.5" />} rows={groups.ssh} selected={selected} onSelect={setSelected} />
          )}
          {!connections.loading && groups.database.length > 0 && (
            <ConnectionGroup title="数据库" icon={<Database className="h-3.5 w-3.5" />} rows={groups.database} selected={selected} onSelect={setSelected} />
          )}
          {error && !form && !current && <Callout tone="destructive">{error}</Callout>}
          <UnclassifiedFacts
            facts={facts.data?.facts ?? []}
            loading={facts.loading}
            error={facts.error}
            onRetry={facts.reload}
            onPrefill={(fact) => void startPrefill(fact)}
            disabled={busy}
          />
        </div>

        <div className="min-w-0 flex-none pb-1 @4xl:w-[30rem] @4xl:max-h-full @4xl:overflow-y-auto @4xl:pl-1">
          {form ? (
            <ConnectionForm
              form={form}
              editing={Boolean(editingID)}
              busy={busy}
              error={error}
              onChange={(next) => { setError(''); setForm(next) }}
              onSubmit={() => void submit()}
              onCancel={() => { setForm(null); setError('') }}
            />
          ) : current ? (
            <ConnectionDetail
              row={current}
              probe={probes[current.id]}
              busy={busy}
              error={error}
              notice={notice}
              onEdit={() => startEdit(current)}
              onDelete={() => void remove(current)}
              onProbe={() => void probe(current)}
              onChanged={() => connections.reload()}
              onOpenClient={opsIsSSH(current.kind) ? undefined : () => setClientID(current.id)}
            />
          ) : (
            <Panel bodyClassName="p-4">
              <EmptyState icon={ShieldAlert} title="选择一条连接" description="查看凭据、来源与最近探测；或新建一条连接。" />
            </Panel>
          )}
        </div>
      </div>
      )}
    </Page>
  )
}

function ConnectionGroup({
  title,
  icon,
  rows,
  selected,
  onSelect,
}: {
  title: string
  icon: React.ReactNode
  rows: OpsConnectionView[]
  selected: string
  onSelect: (id: string) => void
}) {
  return (
    <Panel
      title={<span className="inline-flex items-center gap-1.5">{icon}{title}</span>}
      extra={<span className="zrcin-nums font-mono text-[11px] text-ink-3">{rows.length} 条</span>}
      bodyClassName="p-0"
    >
      <ul role="list" className="divide-y divide-hairline" aria-label={`${title} 连接`}>
        {rows.map((row) => (
          <ConnectionRow key={row.id} row={row} selected={selected === row.id} onSelect={() => onSelect(row.id)} />
        ))}
      </ul>
    </Panel>
  )
}

export function ConnectionRow({ row, selected, onSelect }: { row: OpsConnectionView; selected: boolean; onSelect: () => void }) {
  const probe = opsProbeReading(row.last_probe)
  const state = opsSourceStateLabel(row.source_state)
  const password = opsPassword(row)
  const key = opsPrivateKey(row)
  return (
    <li className={cn('flex items-stretch transition-colors', selected ? 'bg-primary/[0.09] shadow-[inset_2px_0_0_var(--primary)]' : 'hover:bg-surface-2')}>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? 'true' : undefined}
        className="min-w-0 flex-1 px-3 py-2.5 text-left"
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Badge size="sm" variant="outline">{opsKindMeta(row.kind).label}</Badge>
          <span className="zrcin-break font-mono text-[13px] font-medium text-ink">{opsAddress(row)}</span>
          {row.username && <span className="font-mono text-[11px] text-ink-2">{row.username}</span>}
          <span className="text-[11px] text-ink-3">{opsAuthLabel(row.auth)}</span>
          {state && <Badge size="sm" variant="warning">{state}</Badge>}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-3">
          <span>{opsSourceLabel(row.source)}</span>
          <span>·</span>
          <span className={probe.tone === 'destructive' ? 'text-destructive' : probe.tone === 'success' ? 'text-success' : 'text-ink-3'}>{probe.label}</span>
        </span>
        {(password || key) && (
          <span className="mt-1 block break-all font-mono text-[11px] leading-4 text-ink-2">
            {password ? `口令 ${password}` : '私钥'}
          </span>
        )}
      </button>
      <div className="flex shrink-0 items-center pr-2">
        <CopyButton text={password || key} label={password ? '复制口令' : '复制私钥'} iconOnly />
      </div>
    </li>
  )
}

function UnclassifiedFacts({
  facts,
  loading,
  error,
  onRetry,
  onPrefill,
  disabled,
}: {
  facts: OpsCredentialFact[]
  loading: boolean
  error?: string
  onRetry: () => void
  onPrefill: (fact: OpsCredentialFact) => void
  disabled: boolean
}) {
  if (!loading && !error && facts.length === 0) return null
  return (
    <Panel
      title="未归类凭据"
      extra={<span className="zrcin-nums font-mono text-[11px] text-ink-3">{facts.length} 条</span>}
      bodyClassName="p-0"
    >
      {loading && <div className="p-3"><SkeletonList count={2} /></div>}
      {error && (
        <div className="p-3">
          <Callout tone="destructive">
            {error}
            <Button size="xs" variant="outline" className="ml-2" onClick={onRetry}>重试</Button>
          </Callout>
        </div>
      )}
      <ul role="list" className="divide-y divide-hairline" aria-label="未归类凭据">
        {facts.map((fact) => (
          <li key={fact.id} className="flex items-center gap-2 px-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="zrcin-break block font-mono text-[12px] text-ink">{fact.title}</span>
              <span className="mt-0.5 block text-[11px] text-ink-3">
                {[fact.host, fact.username].filter(Boolean).join(' · ') || '未提取到主机'}
              </span>
            </span>
            <Button size="xs" variant="outline" disabled={disabled} onClick={() => onPrefill(fact)}>建立连接</Button>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

export function ConnectionDetail({
  row,
  probe,
  busy,
  error,
  notice,
  onEdit,
  onDelete,
  onProbe,
  onChanged,
  onOpenClient,
}: {
  row: OpsConnectionView
  probe?: OpsReceipt
  busy: boolean
  error: string
  notice: string
  onEdit: () => void
  onDelete: () => void
  onProbe: () => void
  onChanged?: () => void
  onOpenClient?: () => void
}) {
  const confirm = useConfirm()
  const reading = opsProbeReading(row.last_probe)
  const state = opsSourceStateLabel(row.source_state)
  const password = opsPassword(row)
  const key = opsPrivateKey(row)

  return (
    <Panel
      title={opsAddress(row)}
      extra={
        <div className="flex items-center gap-1">
          {onOpenClient && (
            <Button size="xs" onClick={onOpenClient}>
              <Database className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> 打开客户端
            </Button>
          )}
          <Button size="xs" variant="outline" disabled={busy} onClick={onProbe}>
            <Activity className="mr-1 h-3.5 w-3.5" /> 探测
          </Button>
          <Button size="icon-xs" variant="ghost" aria-label="编辑连接" disabled={busy || Boolean(row.credential_error)} title={row.credential_error ? '凭据无法解封，请重新登记' : undefined} onClick={onEdit}><Pencil className="h-3.5 w-3.5" /></Button>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="删除连接"
            disabled={busy}
            onClick={() => void confirm(opsDeleteConfirm()).then((ok) => { if (ok) onDelete() })}
          >
            <Trash2 className="h-3.5 w-3.5 text-destructive" />
          </Button>
        </div>
      }
      bodyClassName="space-y-3"
    >
      <TerminalFilesActions row={row} onChanged={onChanged} />
      {state && <Callout tone="warning">{state}</Callout>}
      {notice && <Callout tone="success">{notice}</Callout>}
      {row.credential_error && <Callout tone="destructive">{row.credential_error}</Callout>}
      {error && <Callout tone="destructive">{error}</Callout>}
      {probe && (
        <Callout tone={probe.ok ? 'success' : 'destructive'}>
          {probe.ok
            ? probe.fingerprint || probe.version || '探测成功'
            : probe.error?.message || probe.error?.code || '探测失败'}
        </Callout>
      )}
      <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[12px]">
        <DetailTerm>类型</DetailTerm><DetailValue>{opsKindMeta(row.kind).label}</DetailValue>
        <DetailTerm>用户</DetailTerm><DetailValue>{row.username || '—'}</DetailValue>
        <DetailTerm>认证</DetailTerm><DetailValue>{opsAuthLabel(row.auth)}</DetailValue>
        <DetailTerm>库名</DetailTerm><DetailValue>{row.database || '—'}</DetailValue>
        <DetailTerm>主机指纹</DetailTerm><DetailValue mono>{row.fingerprint || '—'}</DetailValue>
        {opsHasTLS(row.kind) && <><DetailTerm>TLS</DetailTerm><DetailValue>{opsTLSLabel(row.tls)}</DetailValue></>}
        <DetailTerm>写操作</DetailTerm><DetailValue>{opsIsSSH(row.kind) ? '—' : row.allow_write ? '允许' : '默认拒绝'}</DetailValue>
        <DetailTerm>来源</DetailTerm><DetailValue>{opsSourceLabel(row.source)}{row.source_run_id ? ` · run ${row.source_run_id}` : ''}{row.origin_fact_id ? ` · 预填 ${row.origin_fact_id}` : ''}</DetailValue>
        <DetailTerm>最近探测</DetailTerm>
        <DetailValue>
          <span className={reading.tone === 'destructive' ? 'text-destructive' : reading.tone === 'success' ? 'text-success' : 'text-ink-3'}>{reading.label}</span>
          {reading.detail && <span className="ml-1 text-ink-3">{reading.detail}</span>}
        </DetailValue>
      </dl>
      <div className="space-y-2 border-t border-hairline pt-3">
        <SecretField label="口令" value={password} multiline={false} />
        <SecretField label="私钥" value={key} multiline />
      </div>
    </Panel>
  )
}

function SecretField({ label, value, multiline }: { label: string; value: string; multiline: boolean }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <span className="text-[12px] text-ink-2">{label}</span>
        <CopyButton text={value} label={`复制${label}`} />
      </div>
      {value ? (
        multiline
          ? <pre className="zrcin-scroll max-h-40 overflow-auto rounded-lg bg-surface-2 p-2 font-mono text-[11px] leading-4 text-ink whitespace-pre-wrap break-all">{value}</pre>
          : <code className="zrcin-break block font-mono text-[11px] text-ink">{value}</code>
      ) : <span className="font-mono text-[11px] text-ink-3">—</span>}
    </div>
  )
}

type FormChange = (next: OpsForm) => void

export function ConnectionForm({
  form,
  editing,
  busy,
  error,
  onChange,
  onSubmit,
  onCancel,
}: {
  form: OpsForm
  editing: boolean
  busy: boolean
  error: string
  onChange: FormChange
  onSubmit: () => void
  onCancel: () => void
}) {
  const ssh = opsIsSSH(form.kind)
  const confirm = useConfirm()
  const set = (patch: Partial<OpsForm>) => onChange({ ...form, ...patch })
  return (
    <Panel
      title={editing ? '编辑连接' : '新建连接'}
      extra={<Button size="xs" variant="ghost" onClick={onCancel} disabled={busy}>取消</Button>}
      bodyClassName="space-y-3"
    >
      {form.factID && <Badge size="sm" variant="info">来源事实 {form.factID}</Badge>}
      <div className="grid grid-cols-2 gap-2">
        <Field label="类型">
          <Select
            value={form.kind}
            onValueChange={(value) => {
              const kind = value as OpsKind
              const meta = opsKindMeta(kind)
              set({ kind, port: String(meta.port), auth: opsIsSSH(kind) ? form.auth : 'password', tls: opsHasTLS(kind) ? form.tls : 'off' })
            }}
          >
            <SelectTrigger aria-label="连接类型" className="h-8 text-[12px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {OPS_KINDS.map((meta) => <SelectItem key={meta.value} value={meta.value}>{meta.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        <Field label="端口">
          <Input value={form.port} onChange={(e) => set({ port: e.target.value })} aria-label="端口" inputMode="numeric" className="font-mono text-[12px]" disabled={busy} />
        </Field>
      </div>
      <Field label="主机">
        <Input value={form.host} onChange={(e) => set({ host: e.target.value })} aria-label="主机" placeholder="10.0.0.5 或 db.example.test" spellCheck={false} className="font-mono text-[12px]" disabled={busy} required />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="用户名">
          <Input value={form.username} onChange={(e) => set({ username: e.target.value })} aria-label="用户名" spellCheck={false} className="font-mono text-[12px]" disabled={busy} />
        </Field>
        {ssh ? (
          <Field label="认证">
            <Select value={form.auth} onValueChange={(value) => set({ auth: value as OpsForm['auth'] })}>
              <SelectTrigger aria-label="认证方式" className="h-8 text-[12px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="password">口令</SelectItem>
                <SelectItem value="key">私钥</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        ) : (
          <Field label="库名">
            <Input value={form.database} onChange={(e) => set({ database: e.target.value })} aria-label="库名" spellCheck={false} className="font-mono text-[12px]" disabled={busy} />
          </Field>
        )}
      </div>
      {opsHasTLS(form.kind) ? (
        <Field label="TLS">
          <Select value={form.tls} onValueChange={(value) => set({ tls: value as OpsTLS })}>
            <SelectTrigger aria-label="TLS" className="h-8 text-[12px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {OPS_TLS_MODES.map((mode) => <SelectItem key={mode.value} value={mode.value}>{mode.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
      ) : null}
      {ssh ? (
        <Field label="主机指纹">
          <Input value={form.fingerprint} onChange={(e) => set({ fingerprint: e.target.value })} aria-label="主机指纹" placeholder="SHA256:…" spellCheck={false} className="font-mono text-[12px]" disabled={busy} />
        </Field>
      ) : null}
      {ssh && form.auth === 'key' ? (
        <>
          <Field label="私钥">
            <Textarea value={form.privateKey} onChange={(e) => set({ privateKey: e.target.value })} aria-label="私钥" className="min-h-[120px] font-mono text-[11px]" spellCheck={false} disabled={busy} />
          </Field>
          <Field label="私钥口令">
            <Input value={form.passphrase} onChange={(e) => set({ passphrase: e.target.value })} aria-label="私钥口令" className="font-mono text-[12px]" disabled={busy} />
          </Field>
        </>
      ) : (
        <Field label="口令">
          <Input value={form.password} onChange={(e) => set({ password: e.target.value })} aria-label="口令" className="font-mono text-[12px]" disabled={busy} />
        </Field>
      )}
      {!ssh && (
        <label className="flex items-center gap-2 text-[12px] text-ink-2">
          <Switch
            checked={form.allowWrite}
            onCheckedChange={(checked) => {
              void confirm(dbWriteSwitchConfirm(checked)).then((ok) => { if (ok) set({ allowWrite: checked }) })
            }}
            disabled={busy}
            aria-label="允许写操作"
          />
          允许写操作
        </label>
      )}
      {error && <Callout tone="destructive">{error}</Callout>}
      <div className="flex items-center gap-2">
        <Button size="sm" disabled={busy || !opsFormReady(form)} onClick={onSubmit}>{editing ? '保存' : '新建'}</Button>
        <Button size="sm" variant="outline" onClick={onCancel} disabled={busy}>取消</Button>
      </div>
    </Panel>
  )
}


function DetailTerm({ children }: { children: React.ReactNode }) {
  return <dt className="text-ink-3">{children}</dt>
}

function DetailValue({ children, mono }: { children: React.ReactNode; mono?: boolean }) {
  return <dd className={cn('min-w-0 text-ink', mono && 'zrcin-break font-mono text-[11px]')}>{children}</dd>
}
