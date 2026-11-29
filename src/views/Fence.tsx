// The instance fence page (spec #1 工单3/#9): the operator's own red lines —
// commands that never execute, domains that are never reached — plus the
// cross-project audit of what they actually stopped. Approvals are judged
// inside each project; this page only writes the rules and reads the hits,
// so its tabs are 命令 / 域名 / 内置禁令 / 命中 and nothing here waits on a human.
//
// The tab lives in the URL (`?view=fence&tab=`, deep-linkable), one save
// rides the next turn on every node. Switches are honest states — off keeps
// every row and judges nothing — and each switch's dangerous direction asks
// before it writes: enabling a custom list, disabling the builtin group.

import { useEffect, useMemo, useState } from 'react'
import { Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import {
  Badge,
  Button,
  Callout,
  EmptyState,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SkeletonList,
  Spinner,
  Switch,
  useConfirm,
} from '@cyber/ui'
import { cn } from '@cyber/theme'
import { TabBar, type TabItem } from '@/components/TabBar'
import { navigate } from '@/lib/navigation'
import { Page, Panel } from '@/components/Page'
import { api } from '@/lib/api'
import {
  BUILTIN_CATEGORY_LABELS,
  COMMAND_ACTION_LABELS,
  builtinSave,
  commandProblem,
  domainProblem,
  forSave,
  groupBuiltinRows,
  hitActionLabel,
  hitKindLabel,
  hitRuleText,
  hitSourceLabel,
  needsBuiltinDisableConfirm,
  needsEnableConfirm,
  normalizeBuiltin,
  normalizeClientFence,
  withBuiltinEnabled,
  withBuiltinRowDisabled,
  withCommandAdded,
  withCommandRemoved,
  withCommandUpdated,
  withDomainAdded,
  withDomainRemoved,
  withDomainUpdated,
  withAllowDomainAdded,
  withAllowDomainRemoved,
} from '@/lib/global-fence'
import type { FenceBuiltinState } from '@/lib/global-fence'
import { fmtTime } from '@/lib/format'
import { useLoad } from '@/lib/hooks'
import type { FenceHit, GlobalFence, GlobalFenceCommand } from '@/lib/types'

export type FenceTab = 'commands' | 'domains' | 'builtin' | 'hits'

const FENCE_TABS: readonly TabItem<FenceTab>[] = [
  { id: 'commands', label: '命令' },
  { id: 'domains', label: '域名' },
  { id: 'builtin', label: '内置禁令' },
  { id: 'hits', label: '命中' },
]

type ReceiptScope = 'commands' | 'domains' | 'allow' | 'builtin'

export function Fence({ tab }: { tab?: string }) {
  const active: FenceTab = tab === 'domains' || tab === 'builtin' || tab === 'hits' ? tab : 'commands'

  function selectTab(next: FenceTab) {
    navigate(`/g/?view=fence&tab=${next}`)
  }

  const load = useLoad(api.globalFence, [])
  const [draft, setDraft] = useState<GlobalFence | null>(null)
  const [builtin, setBuiltin] = useState<FenceBuiltinState | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // Receipt carries the list that triggered it: a save made deep in the page
  // used to print its line at the very top, off-screen once the page had
  // any length (2026-11-29 review).
  const [receipt, setReceipt] = useState<{ text: string; scope: ReceiptScope } | null>(null)
  const [auditVersion, setAuditVersion] = useState(0)
  const confirm = useConfirm()

  useEffect(() => {
    if (!load.data || draft) return
    setDraft(normalizeClientFence(load.data.fence))
    setBuiltin(normalizeBuiltin(load.data.builtin))
  }, [load.data, draft])

  // The one write path: fence lists plus the builtin bookkeeping in the same
  // PUT (builtinSave sends nothing while the block has not loaded). A response
  // without a builtin block keeps the state we had — absence there means an
  // older control plane, not "reset to defaults".
  async function commit(next: GlobalFence, builtinNext: FenceBuiltinState | undefined, note: string, scope: ReceiptScope): Promise<boolean> {
    if (busy) return false
    setBusy(true)
    setError('')
    setReceipt(null)
    try {
      const saved = await api.saveGlobalFence({ ...forSave(next), ...builtinSave(builtinNext) })
      setDraft(normalizeClientFence(saved.fence))
      if (saved.builtin) setBuiltin(normalizeBuiltin(saved.builtin))
      setReceipt({ text: note, scope })
      setAuditVersion((n) => n + 1)
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  // The one-click preset load: the server appends the rows this fence does
  // not carry yet (idempotent), so the button is safe to press twice. The
  // confirm names the three categories and the review semantics — every
  // preset row asks the operator before the command runs.
  async function loadPreset() {
    if (busy || !draft) return
    const ok = await confirm({
      title: '载入命令预设？',
      description:
        '载入下载（wget/git clone/包安装/镜像拉取/curl 写文件）、删除（rm -r、find -delete、git clean、SQL DROP）、上传（scp/rsync/curl 上传）三类预设，全部转人工：命令执行前先问你。已存在的相同模式不会重复添加；载入后每行都可以单独修改或删除。',
      confirmLabel: '载入预设',
    })
    if (!ok) return
    setBusy(true)
    setError('')
    setReceipt(null)
    try {
      const out = await api.fencePreset()
      setDraft(normalizeClientFence(out.fence))
      setReceipt({ text: out.added > 0 ? `已载入 ${out.added} 条命令预设，下一轮起生效；每行可单独修改或删除。` : '预设已在清单里，没有新增行。', scope: 'commands' })
      setAuditVersion((n) => n + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function loadAllowPreset() {
    if (busy || !draft) return
    const ok = await confirm({
      title: '载入基础设施放行预设？',
      description: '载入 DNS/DoH 解析入口与被动情报源（crt.sh、certspotter 等）的默认放行：这些基础设施执行者始终可以访问，已存在的相同域名不重复添加。载入后每行可单独删除。',
      confirmLabel: '载入预设',
    })
    if (!ok) return
    setBusy(true)
    setError('')
    setReceipt(null)
    try {
      const out = await api.fencePreset('allow_domains')
      setDraft(normalizeClientFence(out.fence))
      setReceipt({ text: out.added > 0 ? `已载入 ${out.added} 条放行域名，下一轮起生效；每行可单独删除。` : '放行域名已在清单里，没有新增行。', scope: 'allow' })
      setAuditVersion((n) => n + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function toggleCommands(next: boolean) {
    if (!draft || !builtin) return
    if (needsEnableConfirm(draft.commands, next)) {
      const ok = await confirm({
        title: '启用命令禁令？',
        description: `清单里有 ${draft.commands.length} 条模式。启用后，下一轮起每个节点都会先判定命令：拒绝项直接不执行，转人工项会挂起等待人工确认。关闭开关只停用判定，不删除清单。`,
        confirmLabel: '启用',
        destructive: true,
      })
      if (!ok) return
    }
    await commit(draft, builtin, next ? '命令禁令已启用，下一轮起生效。' : '命令禁令已停用，清单保留。', 'commands')
  }

  async function toggleDomains(next: boolean) {
    if (!draft || !builtin) return
    if (needsEnableConfirm(draft.domains, next)) {
      const ok = await confirm({
        title: '启用域名禁令？',
        description: `清单里有 ${draft.domains.length} 条域名/网段。启用后，下一轮起任何项目对这些目标的请求都会在任何节点被拒绝，包括已派发的意图。关闭开关只停用判定，不删除清单。`,
        confirmLabel: '启用',
        destructive: true,
      })
      if (!ok) return
    }
    await commit(draft, builtin, next ? '域名禁令已启用，下一轮起生效。' : '域名禁令已停用，清单保留。', 'domains')
  }

  // Switching the factory group off waves every builtin red line through —
  // the one builtin action that asks first. Row switches stay granular.
  async function toggleBuiltin(next: boolean) {
    if (!draft || !builtin) return
    if (needsBuiltinDisableConfirm(next)) {
      const ok = await confirm({
        title: '停用内置禁令？',
        // rows 未随控制面内嵌出厂清单时不报数：说 0 条等于谎报清单是空的。
        description: builtin.rows.length > 0
          ? `内置禁令是出厂红线（${builtin.rows.length} 条，磁盘、系统目录、反弹 shell 等）。停用后整组不再判定，这些命令直接放行；清单保留，重新打开即恢复。`
          : '内置禁令是出厂红线（磁盘、系统目录、反弹 shell 等九类）。停用后整组不再判定，这些命令直接放行；清单保留，重新打开即恢复。',
        confirmLabel: '停用',
        destructive: true,
      })
      if (!ok) return
    }
    await commit(draft, withBuiltinEnabled(builtin, next), next ? '内置禁令已启用，下一轮起生效。' : '内置禁令已停用，出厂清单保留。', 'builtin')
  }

  async function toggleBuiltinRow(id: string, on: boolean) {
    if (!draft || !builtin) return
    const row = builtin.rows.find((entry) => entry.id === id)
    await commit(draft, withBuiltinRowDisabled(builtin, id, !on), `${row?.desc ?? id} 已${on ? '恢复判定' : '停用'}，下一轮起生效。`, 'builtin')
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-background">
      <TabBar tabs={FENCE_TABS} tab={active} onTab={selectTab} ariaLabel="围栏" />
      <div className="isolate min-h-0 min-w-0 flex-1 overflow-hidden">
        {active === 'commands' ? (
          <Page title="命令">
            <div className="space-y-3">
              {load.error && (
                <Callout tone="destructive">
                  读围栏失败：{load.error}
                  <Button size="xs" variant="outline" className="ml-2" onClick={load.reload}>
                    重试
                  </Button>
                </Callout>
              )}
              {error && <Callout tone="destructive">{error}</Callout>}
              {load.loading && !draft && <SkeletonList count={4} />}
              {/* builtin stays in the guard though the panel lives on its own
                  tab now: every PUT from this page carries the builtin block. */}
              {draft && builtin && (
                <CommandList
                  fence={draft}
                  busy={busy}
                  receipt={receipt?.scope === 'commands' ? receipt.text : undefined}
                  onToggle={(next) => void toggleCommands(next)}
                  onPreset={() => void loadPreset()}
                  onAdd={(row) => commit(withCommandAdded(draft, row), builtin, `已添加命令禁令：${row.pattern}`, 'commands')}
                  onUpdate={(id, patch) => commit(withCommandUpdated(draft, id, patch), builtin, '命令禁令已更新。', 'commands')}
                  onRemove={(id) => commit(withCommandRemoved(draft, id), builtin, '命令禁令已删除。', 'commands')}
                />
              )}
            </div>
          </Page>
        ) : active === 'domains' ? (
          <Page title="域名">
            <div className="space-y-3">
              {load.error && (
                <Callout tone="destructive">
                  读围栏失败：{load.error}
                  <Button size="xs" variant="outline" className="ml-2" onClick={load.reload}>
                    重试
                  </Button>
                </Callout>
              )}
              {error && <Callout tone="destructive">{error}</Callout>}
              {load.loading && !draft && <SkeletonList count={4} />}
              {draft && (
                <>
                  <DomainList
                    fence={draft}
                    busy={busy}
                    receipt={receipt?.scope === 'domains' ? receipt.text : undefined}
                    onToggle={(next) => void toggleDomains(next)}
                    onAdd={(host) => commit(withDomainAdded(draft, { id: '', host }), builtin, `已添加域名禁令：${host}`, 'domains')}
                    onUpdate={(id, host) => commit(withDomainUpdated(draft, id, { host }), builtin, '域名禁令已更新。', 'domains')}
                    onRemove={(id) => commit(withDomainRemoved(draft, id), builtin, '域名禁令已删除。', 'domains')}
                  />
                  <AllowDomainList
                    fence={draft}
                    busy={busy}
                    receipt={receipt?.scope === 'allow' ? receipt.text : undefined}
                    onToggle={(next) => commit({ ...draft, enabled_allow_domains: next }, builtin, next ? '默认放行已启用，下一轮起生效。' : '默认放行已停用，清单保留。', 'allow')}
                    onAdd={(host) => commit(withAllowDomainAdded(draft, { id: '', host }), builtin, `已添加放行域名：${host}`, 'allow')}
                    onRemove={(id) => commit(withAllowDomainRemoved(draft, id), builtin, '放行域名已移除。', 'allow')}
                    onPreset={() => void loadAllowPreset()}
                  />
                </>
              )}
            </div>
          </Page>
        ) : active === 'builtin' ? (
          <Page title="内置禁令">
            <div className="space-y-3">
              {load.error && (
                <Callout tone="destructive">
                  读围栏失败：{load.error}
                  <Button size="xs" variant="outline" className="ml-2" onClick={load.reload}>
                    重试
                  </Button>
                </Callout>
              )}
              {error && <Callout tone="destructive">{error}</Callout>}
              {load.loading && !draft && <SkeletonList count={4} />}
              {draft && builtin && (
                <FenceBuiltinPanel
                  builtin={builtin}
                  busy={busy}
                  receipt={receipt?.scope === 'builtin' ? receipt.text : undefined}
                  onToggle={(next) => void toggleBuiltin(next)}
                  onToggleRow={(id, on) => void toggleBuiltinRow(id, on)}
                />
              )}
            </div>
          </Page>
        ) : (
          <Page title="命中">
            <div className="space-y-3">
              <AuditPanel version={auditVersion} />
              <NodeCoverage />
            </div>
          </Page>
        )}
      </div>
    </div>
  )
}

function AllowDomainList({
  fence,
  busy,
  receipt,
  onToggle,
  onAdd,
  onRemove,
  onPreset,
}: {
  fence: GlobalFence
  busy: boolean
  receipt?: string
  onToggle: (next: boolean) => void
  onAdd: (host: string) => Promise<boolean>
  onRemove: (id: string) => Promise<boolean>
  onPreset: () => void
}) {
  const [host, setHost] = useState('')
  const rows = fence.allow_domains ?? []
  const problem = host ? domainProblem(host) : undefined

  async function add() {
    if (problem || !host.trim()) return
    if (await onAdd(host.trim())) setHost('')
  }

  return (
    <Panel
      title={`默认放行 · ${rows.length}`}
      extra={<Switch checked={fence.enabled_allow_domains} disabled={busy} onCheckedChange={onToggle} aria-label="默认放行开关" />}
      bodyClassName="p-0"
    >
      {receipt && <p className="border-b border-hairline px-3 py-2 text-[11.5px] leading-5 text-ink-2">{receipt}</p>}
      {rows.length === 0 ? (
        <p className="px-3 py-4 text-[12px] text-ink-3">还没有放行域名，可在下方添加或载入基础设施预设。</p>
      ) : (
        <ul role="list" className="divide-y divide-hairline">
          {rows.map((row) => (
            <li key={row.id} className="flex items-center gap-2 px-3 py-2 text-[12px]">
              <span className="zrcin-break min-w-0 truncate font-mono text-ink">{row.host}</span>
              {row.desc && <span className="zrcin-break min-w-0 truncate text-[11px] text-ink-3">{row.desc}</span>}
              <Button size="xs" variant="ghost" className="ml-auto shrink-0 px-1.5 text-destructive" disabled={busy} onClick={() => void onRemove(row.id)} aria-label={`移除 ${row.host}`}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-1.5 border-t border-hairline px-3 py-2">
        <div className="flex items-center gap-1.5">
          <Input
            value={host}
            onChange={(e) => setHost(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void add()
              }
            }}
            placeholder="放行域名"
            aria-label="新的放行域名"
            className="h-7 min-w-0 flex-1 font-mono text-[11.5px]"
            spellCheck={false}
          />
          <Button size="xs" variant="outline" className="shrink-0" onClick={() => void add()} disabled={busy || !host.trim() || Boolean(problem)}>
            添加
          </Button>
          <Button size="xs" variant="ghost" className="shrink-0" disabled={busy} onClick={onPreset}>
            载入基础设施预设
          </Button>
        </div>
        {problem && <p className="text-[11px] text-destructive">{problem}</p>}
      </div>
    </Panel>
  )
}

function CommandList({
  fence,
  busy,
  receipt,
  onToggle,
  onPreset,
  onAdd,
  onUpdate,
  onRemove,
}: {
  fence: GlobalFence
  busy: boolean
  receipt?: string
  onToggle: (next: boolean) => void
  onPreset: () => void
  onAdd: (row: Omit<GlobalFenceCommand, 'id'>) => Promise<boolean>
  onUpdate: (id: string, patch: Partial<GlobalFenceCommand>) => Promise<boolean>
  onRemove: (id: string) => Promise<boolean>
}) {
  return (
    <Panel
      title={`自定义禁令 · ${fence.commands.length}`}
      extra={<Switch checked={fence.enabled_commands} disabled={busy} onCheckedChange={onToggle} aria-label="命令禁令开关" />}
      bodyClassName="p-0"
    >
      {receipt && <p className="border-b border-hairline px-3 py-2 text-[11.5px] leading-5 text-ink-2">{receipt}</p>}
      {fence.commands.length === 0 ? (
        <p className="px-3 py-4 text-[12px] text-ink-3">还没有命令禁令。</p>
      ) : (
        <ul role="list" className="divide-y divide-hairline">
          {fence.commands.map((row) => (
            <CommandRow key={row.id} row={row} busy={busy} onUpdate={onUpdate} onRemove={onRemove} />
          ))}
        </ul>
      )}
      {/* 增行动作同行：添加规则在左，载入预设殿后。 */}
      <div className="flex flex-wrap items-center gap-1.5 border-t border-hairline px-3 py-2">
        <AddCommand busy={busy} onAdd={onAdd} />
        <Button size="xs" variant="ghost" className="ml-auto shrink-0" disabled={busy} onClick={onPreset}>
          载入预设
        </Button>
      </div>
    </Panel>
  )
}

/** 行设计：说明优先做题（人话），无说明时正则即题；说明有值时正则以 mono
 *  次行呈现。动作章是行上唯一持久的语义色。 */
function CommandRow({
  row,
  busy,
  onUpdate,
  onRemove,
}: {
  row: GlobalFenceCommand
  busy: boolean
  onUpdate: (id: string, patch: Partial<GlobalFenceCommand>) => Promise<boolean>
  onRemove: (id: string) => Promise<boolean>
}) {
  const [editing, setEditing] = useState(false)
  const [pattern, setPattern] = useState(row.pattern)
  const [desc, setDesc] = useState(row.desc ?? '')
  const [action, setAction] = useState(row.action)
  const problem = editing ? commandProblem(pattern, desc) : undefined
  const title = row.desc || row.pattern

  async function save() {
    if (problem) return
    if (await onUpdate(row.id, { pattern: pattern.trim(), desc: desc.trim(), action })) setEditing(false)
  }

  return (
    <li className="px-3 py-2">
      {editing ? (
        <div className="space-y-1.5">
          {/* 字段顺序 说明 → 模式 → 动作：自然语言先行，正则殿后。 */}
          <Input value={desc} onChange={(e) => setDesc(e.target.value)} aria-label="命令禁令说明" placeholder="禁止批量下载" className="h-7 text-[11.5px]" />
          <div className="flex gap-1.5">
            <Input value={pattern} onChange={(e) => setPattern(e.target.value)} aria-label="命令匹配模式" className="h-7 min-w-0 flex-1 font-mono text-[11.5px]" spellCheck={false} />
            <Select value={action} onValueChange={(value) => setAction(value as GlobalFenceCommand['action'])}>
              <SelectTrigger className="h-7 w-[92px] shrink-0 text-[11.5px]" aria-label="命令禁令动作">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="deny">{COMMAND_ACTION_LABELS.deny}</SelectItem>
                <SelectItem value="review">{COMMAND_ACTION_LABELS.review}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {problem && <p className="text-[11px] text-destructive">{problem}</p>}
          <div className="flex gap-1.5">
            <Button size="xs" onClick={() => void save()} disabled={busy || Boolean(problem)}>
              保存
            </Button>
            <Button size="xs" variant="ghost" onClick={() => { setEditing(false); setPattern(row.pattern); setDesc(row.desc ?? ''); setAction(row.action) }} disabled={busy}>
              取消
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn('zrcin-break min-w-0 flex-1 text-ink', row.desc ? 'text-[12px]' : 'font-mono text-[11.5px]')}>{title}</span>
            <Badge size="sm" variant={row.action === 'deny' ? 'destructive' : 'info'}>
              {COMMAND_ACTION_LABELS[row.action] ?? row.action}
            </Badge>
            <Button size="xs" variant="ghost" className="px-1.5" onClick={() => setEditing(true)} disabled={busy} aria-label={`编辑 ${title}`}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button size="xs" variant="ghost" className="px-1.5 text-destructive" onClick={() => void onRemove(row.id)} disabled={busy} aria-label={`删除 ${title}`}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
          {row.desc && <p className="zrcin-break font-mono text-[11px] leading-4 text-ink-3">{row.pattern}</p>}
        </div>
      )}
    </li>
  )
}

function AddCommand({
  busy,
  onAdd,
}: {
  busy: boolean
  onAdd: (row: Omit<GlobalFenceCommand, 'id'>) => Promise<boolean>
}) {
  const [open, setOpen] = useState(false)
  const [pattern, setPattern] = useState('')
  const [desc, setDesc] = useState('')
  const [action, setAction] = useState<GlobalFenceCommand['action']>('deny')
  const problem = open ? commandProblem(pattern, desc) : undefined

  async function add() {
    if (problem) return
    if (await onAdd({ pattern: pattern.trim(), desc: desc.trim(), action })) {
      setPattern('')
      setDesc('')
      setAction('deny')
      setOpen(false)
    }
  }

  if (!open) {
    return (
      <Button size="xs" variant="ghost" className="gap-1 px-1.5" onClick={() => setOpen(true)} disabled={busy}>
        <Plus className="h-3.5 w-3.5" /> 添加规则
      </Button>
    )
  }
  return (
    <div className="min-w-0 flex-1 space-y-1.5">
      {/* 字段顺序 说明 → 模式 → 动作：与行内编辑一致，正则以 mono 殿后。 */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="禁止批量下载" aria-label="新的命令禁令说明" className="h-7 min-w-0 flex-1 basis-48 text-[11.5px]" autoFocus />
        <Input value={pattern} onChange={(e) => setPattern(e.target.value)} placeholder="\brm\s+-rf\b" aria-label="新的命令匹配模式" className="h-7 min-w-0 flex-[2] basis-56 font-mono text-[11.5px]" spellCheck={false} />
        <Select value={action} onValueChange={(value) => setAction(value as GlobalFenceCommand['action'])}>
          <SelectTrigger className="h-7 w-[92px] shrink-0 text-[11.5px]" aria-label="新的命令禁令动作">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="deny">{COMMAND_ACTION_LABELS.deny}</SelectItem>
            <SelectItem value="review">{COMMAND_ACTION_LABELS.review}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {problem && <p className="text-[11px] text-destructive">{problem}</p>}
      <div className="flex gap-1.5">
        <Button size="xs" onClick={() => void add()} disabled={busy || Boolean(problem)}>
          {busy && <Spinner size="sm" className="mr-1" />}添加
        </Button>
        <Button size="xs" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
          取消
        </Button>
      </div>
    </div>
  )
}

function DomainList({
  fence,
  busy,
  receipt,
  onToggle,
  onAdd,
  onUpdate,
  onRemove,
}: {
  fence: GlobalFence
  busy: boolean
  receipt?: string
  onToggle: (next: boolean) => void
  onAdd: (host: string) => Promise<boolean>
  onUpdate: (id: string, host: string) => Promise<boolean>
  onRemove: (id: string) => Promise<boolean>
}) {
  const [host, setHost] = useState('')
  const problem = host ? domainProblem(host) : undefined

  async function add() {
    if (problem || !host.trim()) return
    if (await onAdd(host.trim())) setHost('')
  }

  return (
    <Panel
      title={`禁止访问 · ${fence.domains.length}`}
      extra={<Switch checked={fence.enabled_domains} disabled={busy} onCheckedChange={onToggle} aria-label="域名禁令开关" />}
      bodyClassName="p-0"
    >
      {receipt && <p className="border-b border-hairline px-3 py-2 text-[11.5px] leading-5 text-ink-2">{receipt}</p>}
      {fence.domains.length === 0 ? (
        <p className="px-3 py-4 text-[12px] text-ink-3">还没有域名禁令。</p>
      ) : (
        <ul role="list" className="divide-y divide-hairline">
          {fence.domains.map((row) => (
            <DomainRow key={row.id} row={row} busy={busy} onUpdate={onUpdate} onRemove={onRemove} />
          ))}
        </ul>
      )}
      <div className="space-y-1.5 border-t border-hairline px-3 py-2">
        <div className="flex gap-1.5">
          <Input
            value={host}
            onChange={(e) => setHost(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void add()
              }
            }}
            placeholder="gov.cn 或 10.0.0.0/8"
            aria-label="新的域名禁令"
            className="h-7 min-w-0 flex-1 font-mono text-[11.5px]"
            spellCheck={false}
          />
          <Button size="xs" variant="outline" className="shrink-0" onClick={() => void add()} disabled={busy || !host.trim() || Boolean(problem)}>
            添加
          </Button>
        </div>
        {problem && <p className="text-[11px] text-destructive">{problem}</p>}
      </div>
    </Panel>
  )
}

function DomainRow({
  row,
  busy,
  onUpdate,
  onRemove,
}: {
  row: { id: string; host: string }
  busy: boolean
  onUpdate: (id: string, host: string) => Promise<boolean>
  onRemove: (id: string) => Promise<boolean>
}) {
  const [editing, setEditing] = useState(false)
  const [host, setHost] = useState(row.host)
  const problem = editing ? domainProblem(host) : undefined

  async function save() {
    if (problem) return
    if (await onUpdate(row.id, host.trim())) setEditing(false)
  }

  return (
    <li className="px-3 py-2">
      {editing ? (
        <div className="space-y-1.5">
          <Input value={host} onChange={(e) => setHost(e.target.value)} aria-label="域名禁令" className="h-7 font-mono text-[11.5px]" spellCheck={false} autoFocus />
          {problem && <p className="text-[11px] text-destructive">{problem}</p>}
          <div className="flex gap-1.5">
            <Button size="xs" onClick={() => void save()} disabled={busy || Boolean(problem)}>保存</Button>
            <Button size="xs" variant="ghost" onClick={() => { setEditing(false); setHost(row.host) }} disabled={busy}>取消</Button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span className="zrcin-break min-w-0 flex-1 font-mono text-[11.5px] text-ink">{row.host}</span>
          <Button size="xs" variant="ghost" className="px-1.5" onClick={() => setEditing(true)} disabled={busy} aria-label={`编辑 ${row.host}`}>
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button size="xs" variant="ghost" className="px-1.5 text-destructive" onClick={() => void onRemove(row.id)} disabled={busy} aria-label={`删除 ${row.host}`}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
    </li>
  )
}

/** 内置禁令：出厂红线清单，按类别分节、只读——没有行编辑与删除，行上只有
 *  一个开关。rows 未随控制面内嵌出厂清单时只剩开关与计数（面板照常诚实）。 */
function FenceBuiltinPanel({
  builtin,
  busy,
  receipt,
  onToggle,
  onToggleRow,
}: {
  builtin: FenceBuiltinState
  busy: boolean
  receipt?: string
  onToggle: (next: boolean) => void
  onToggleRow: (id: string, on: boolean) => void
}) {
  const groups = useMemo(() => groupBuiltinRows(builtin.rows), [builtin.rows])
  const total = builtin.rows.length
  return (
    <Panel
      title={total > 0 ? `内置禁令 · ${total - builtin.disabled.size}/${total}` : '内置禁令'}
      extra={<Switch checked={builtin.enabled} disabled={busy} onCheckedChange={onToggle} aria-label="内置禁令开关" />}
      bodyClassName="p-0"
    >
      {receipt && <p className="border-b border-hairline px-3 py-2 text-[11.5px] leading-5 text-ink-2">{receipt}</p>}
      {groups.map(([category, rows], index) => (
        <section key={category} className={cn(index > 0 && 'border-t border-hairline')}>
          <h3 className="px-3 pb-1 pt-2.5 text-[11px] font-medium text-ink-3">{BUILTIN_CATEGORY_LABELS[category] ?? category}</h3>
          <ul role="list" className="divide-y divide-hairline">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="zrcin-break min-w-0 flex-1 text-[12px] text-ink">{row.desc}</span>
                <Badge size="sm" variant={row.action === 'deny' ? 'destructive' : 'info'}>
                  {COMMAND_ACTION_LABELS[row.action] ?? row.action}
                </Badge>
                <Switch
                  checked={!builtin.disabled.has(row.id)}
                  disabled={busy}
                  onCheckedChange={(on) => onToggleRow(row.id, on)}
                  aria-label={`内置规则 ${row.desc}`}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Panel>
  )
}

function AuditPanel({ version }: { version: number }) {
  const [source, setSource] = useState('')
  const [action, setAction] = useState('')
  const hits = useLoad(
    () => api.fenceHits({ source: source || undefined, action: action || undefined, limit: 200 }),
    [source, action, version],
  )

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-ink-3">
        <FilterChips
          label="来源"
          value={source}
          onChange={setSource}
          options={[
            { id: '', label: '全部' },
            { id: 'global', label: '全局' },
            { id: 'builtin', label: '内置' },
            { id: 'rule', label: '项目规则' },
          ]}
        />
        <FilterChips
          label="动作"
          value={action}
          onChange={setAction}
          options={[
            { id: '', label: '全部' },
            { id: 'block', label: '拒绝' },
            { id: 'review', label: '待审' },
          ]}
        />
      </div>
      <Panel
        title={hits.data ? `命中记录 · 共 ${hits.data.total}` : '命中记录'}
        bodyClassName="p-0"
      >
        {hits.error && (
          <div className="px-3 py-3">
            <Callout tone="destructive">读审计失败：{hits.error}</Callout>
          </div>
        )}
        {hits.loading && !hits.data && (
          <div className="p-3">
            <SkeletonList count={4} />
          </div>
        )}
        {hits.data && (hits.data.hits ?? []).length === 0 && (
          <EmptyState compact icon={ShieldCheck} title="还没有命中记录" description="围栏触发后，这里会按时间列出所有项目里的命中；改规则不会删除历史。" />
        )}
        {hits.data && (hits.data.hits ?? []).length > 0 && (
          <>
            {/* 窄容器降级为行卡（UI DESIGN §7.2）：表格在 @3xl 以下不再硬撑
                720px 横向滚动，改为每条命中一张卡。 */}
            <div className="zrcin-scroll max-h-[min(520px,58vh)] overflow-auto overscroll-contain [scrollbar-width:thin] @container">
              <table className="hidden w-full min-w-[720px] border-separate border-spacing-0 text-[11.5px] @3xl:table">
                <thead className="sticky top-0 z-10 bg-surface-2 text-left text-[11px] font-medium text-ink-3">
                  <tr>
                    <th scope="col" className="border-b border-hairline px-3 py-1.5 font-medium">时间</th>
                    <th scope="col" className="border-b border-hairline px-3 py-1.5 font-medium">项目</th>
                    <th scope="col" className="border-b border-hairline px-3 py-1.5 font-medium">来源</th>
                    <th scope="col" className="border-b border-hairline px-3 py-1.5 font-medium">类型</th>
                    <th scope="col" className="border-b border-hairline px-3 py-1.5 font-medium">规则</th>
                    <th scope="col" className="border-b border-hairline px-3 py-1.5 font-medium">命中内容</th>
                    <th scope="col" className="border-b border-hairline px-3 py-1.5 font-medium">动作</th>
                  </tr>
                </thead>
                <tbody>
                  {(hits.data.hits ?? []).map((hit, index) => (
                    <AuditRow key={`${hit.project_id}-${hit.run_id}-${hit.rule_id}-${hit.at}-${index}`} hit={hit} />
                  ))}
                </tbody>
              </table>
              <ul role="list" aria-label="命中记录" className="divide-y divide-hairline @3xl:hidden">
                {(hits.data.hits ?? []).map((hit, index) => (
                  <AuditCard key={`${hit.project_id}-${hit.run_id}-${hit.rule_id}-${hit.at}-${index}`} hit={hit} />
                ))}
              </ul>
            </div>
            {hits.data.total > hits.data.hits.length && (
              <p className="border-t border-hairline px-3 py-1.5 text-[11px] text-ink-3">显示最近 {hits.data.hits.length} 条</p>
            )}
          </>
        )}
      </Panel>
    </>
  )
}

/** 来源章：全局=primary、内置=muted（出厂清单不是操作员写的）、项目规则=secondary。 */
const SOURCE_VARIANTS: Record<string, 'primary' | 'muted' | 'secondary'> = {
  global: 'primary',
  builtin: 'muted',
  rule: 'secondary',
}

function AuditRow({ hit }: { hit: FenceHit }) {
  const review = hit.action === 'review'
  return (
    <tr className="border-b border-hairline last:border-0">
      <td className="whitespace-nowrap px-3 py-1.5 font-mono text-[11px] text-ink-3">{fmtTime(hit.at)}</td>
      <td className="zrcin-break px-3 py-1.5 text-[11px] text-ink-2">{hit.project || hit.project_id}</td>
      <td className="px-3 py-1.5">
        <Badge size="sm" variant={SOURCE_VARIANTS[hit.source] ?? 'secondary'}>
          {hitSourceLabel(hit.source)}
        </Badge>
      </td>
      <td className="px-3 py-1.5 text-[11px] text-ink-2">{hitKindLabel(hit.kind)}</td>
      <td className="zrcin-break max-w-[220px] px-3 py-1.5 font-mono text-[11px] text-ink-3" title={hitRuleText(hit)}>{hitRuleText(hit)}</td>
      <td className="zrcin-break max-w-[320px] px-3 py-1.5 font-mono text-[11px] text-ink-2" title={hit.content}>{hit.content}</td>
      <td className="px-3 py-1.5">
        <Badge size="sm" variant={review ? 'warning' : 'destructive'}>{hitActionLabel(hit)}</Badge>
      </td>
    </tr>
  )
}

/** 审计表的窄容器形态：一行一卡，信息顺序与表格列一致。 */
function AuditCard({ hit }: { hit: FenceHit }) {
  const review = hit.action === 'review'
  return (
    <li className="space-y-1 px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="zrcin-nums whitespace-nowrap font-mono text-[11px] text-ink-3">{fmtTime(hit.at)}</span>
        <span className="zrcin-break min-w-0 truncate text-[11px] text-ink-2">{hit.project || hit.project_id}</span>
        <Badge size="sm" variant={SOURCE_VARIANTS[hit.source] ?? 'secondary'} className="ml-auto shrink-0">
          {hitSourceLabel(hit.source)}
        </Badge>
        <Badge size="sm" variant={review ? 'warning' : 'destructive'} className="shrink-0">{hitActionLabel(hit)}</Badge>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-2">
        <span>{hitKindLabel(hit.kind)}</span>
        <span className="zrcin-break min-w-0 truncate font-mono text-ink-3" title={hitRuleText(hit)}>{hitRuleText(hit)}</span>
      </div>
      <p className="zrcin-break font-mono text-[11px] text-ink-2" title={hit.content}>{hit.content}</p>
    </li>
  )
}

function FilterChips({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (next: string) => void
  options: { id: string; label: string }[]
}) {
  return (
    <span role="group" aria-label={`按${label}筛选`} className="flex items-center gap-1">
      {options.map((option) => (
        <Button
          key={option.id || 'all'}
          size="xs"
          variant={value === option.id ? 'default' : 'ghost'}
          className="h-6 px-1.5 text-[11px]"
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </Button>
      ))}
    </span>
  )
}

/** 节点覆盖压成一行：判定可信度正是在读命中时才被问起。控制面无法从握手
 *  确认远端构建版本，标「无法确认」的节点按可能未覆盖对待——诚实状态不许
 *  美化，细节收进章的悬停说明。 */
function NodeCoverage() {
  const nodes = useLoad(api.remoteNodes, [])
  const remote = nodes.data?.nodes ?? []
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-[11px] leading-5 text-ink-3">
      <span>节点覆盖：本地宿主随控制面构建</span>
      {nodes.error && <span>· 节点接入未开启</span>}
      {nodes.data && !nodes.error && remote.length === 0 && <span>· 没有通过接入通道加入的远端节点</span>}
      {remote.map((node) => (
        <span
          key={node.id}
          className="zrcin-inset flex items-center gap-1.5 rounded-md px-2 py-0.5"
          title="控制面无法从握手确认远端构建基线：无法确认的节点按可能未覆盖对待，不当作红线已生效"
        >
          <span className="font-mono">{node.name || node.id}</span>
          <Badge size="sm" variant={node.online ? 'warning' : 'muted'}>
            {node.online ? '无法确认' : '离线'}
          </Badge>
        </span>
      ))}
    </p>
  )
}
