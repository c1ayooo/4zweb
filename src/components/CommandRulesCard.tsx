import { useEffect, useRef, useState } from 'react'
import {
  Badge, Button, Callout, Dialog, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, Input, Select, SelectContent, SelectItem,
  SelectTrigger, SelectValue, Spinner, Switch,
} from '@cyber/ui'
import { api } from '@/lib/api'
import {
  COMMAND_FALLBACK_ACTION_LABELS, COMMAND_ROW_ACTION_LABELS, COMMAND_RULE_ACTIONS,
  COMMAND_FENCE_PRESETS,
  commandPayload, commandProblems, commandUsesBlockAction,
  normalizeClientCommand, seedCommandRulesFromTraffic,
  type CommandRuleAction, type CommandSectionDraft,
} from '@/lib/command-fence'
import type { CommandSectionWire, ProjectInfo, ProjectPolicyView } from '@/lib/types'

// Row actions describe what happens to a MATCHED command; the fallback
// labels describe a MISS under the allowlist fence — the same pair the
// traffic table keeps, because one shared map would make one selector lie.

function emptyRow(): CommandSectionDraft['rules'][number] {
  return { id: '', action: 'record', target: '*', content: '*', desc: '' }
}

/** True when the draft would refuse commands by itself (a row or the default). */
function usesBlock(draft: CommandSectionDraft): boolean {
  return commandUsesBlockAction(draft)
}

/**
 * The project's command fence (工单「命令目标围栏」): rows of {动作, 对象,
 * 内容, 说明} judged against every command-like tool call — 对象 matches the
 * addresses the command touches, 内容 matches the command text; first hit
 * wins, a miss falls to the section default. The interaction contract is the
 * traffic table's: enable asks first, a save carrying block asks again, and
 * a first enable can seed its object whitelist from the traffic table's
 * host rows.
 */
export function CommandRulesCard({ project, policy, onSaved, onDirty }: {
  project: ProjectInfo
  policy: ProjectPolicyView | null
  onSaved: () => void
  onDirty: (id: string, dirty: boolean) => void
}) {
  const baseline = useRef<CommandSectionDraft>(normalizeClientCommand(policy?.command as CommandSectionWire | undefined))
  const [draft, setDraft] = useState<CommandSectionDraft>(baseline.current)
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [rowErrors, setRowErrors] = useState<(string | null)[]>([])
  const [confirmEnable, setConfirmEnable] = useState<CommandSectionDraft | null>(null)
  const [confirmBlock, setConfirmBlock] = useState<CommandSectionDraft | null>(null)
  const tableDirty = JSON.stringify(draft) !== JSON.stringify(baseline.current)

  useEffect(() => {
    const incoming = normalizeClientCommand(policy?.command as CommandSectionWire | undefined)
    const previous = baseline.current
    baseline.current = incoming
    setDraft(current => (JSON.stringify(current) !== JSON.stringify(previous) ? current : incoming))
  }, [policy])

  useEffect(() => { onDirty(`${project.id}:command`, tableDirty) }, [project.id, tableDirty, onDirty])
  useEffect(() => () => onDirty(`${project.id}:command`, false), [project.id, onDirty])

  function update(mutate: (draft: CommandSectionDraft) => CommandSectionDraft) {
    setDraft(current => mutate(current))
    setRowErrors([])
    setError('')
    setNote('')
  }

  // First enable of a never-configured section: the operator's known range
  // seeds the object whitelist from the traffic table's record rows, once.
  function onEnableSwitch(next: boolean) {
    if (!next) {
      void save({ enabled: false })
      return
    }
    // First enable of a never-configured section: the traffic table's record
    // rows seed the object whitelist, once, as ordinary editable rows.
    const seeded: CommandSectionDraft = baseline.current.rules.length === 0 && project.scope_rules
      ? { ...draft, enabled: true, rules: seedCommandRulesFromTraffic(project.scope_rules) }
      : { ...draft, enabled: true }
    setConfirmEnable(seeded)
  }

  async function save(next?: Partial<CommandSectionDraft>) {
    if (lock.current) return
    const target = next ? { ...draft, ...next } : draft
    const problems = commandProblems(target)
    if (problems) {
      setRowErrors(problems.rows)
      setError(problems.default_action ?? '规则表里有未通过校验的行，已标出第一处问题。')
      setNote('')
      return
    }
    if (usesBlock(target)) {
      setConfirmBlock(target)
      return
    }
    await performSave(target)
  }

  async function performSave(target: CommandSectionDraft) {
    if (lock.current) return
    lock.current = true
    setBusy(true); setError(''); setNote('')
    try {
      await api.updateProject(project.id, { command: commandPayload(target) })
      baseline.current = target
      setDraft(target)
      setNote(target.enabled
        ? '已保存并启用。规则随每个执行回合下发，保存后从下一回合生效；范围外命令会被拒绝，目标进入待审。'
        : '已保存为草稿。未启用时命令围栏不判定，关闭也会随下一回合同步到执行端。')
      onSaved()
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { lock.current = false; setBusy(false) }
  }

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border border-hairline bg-surface-2/40 px-3 py-2.5">
      <div className="flex items-center gap-3">
        <Switch
          id={`command-enabled-${project.id}`}
          checked={draft.enabled}
          disabled={busy}
          onCheckedChange={onEnableSwitch}
        />
        <label htmlFor={`command-enabled-${project.id}`} className="cursor-pointer text-[12px] font-medium text-ink">
          启用命令围栏 · {draft.enabled ? '开启' : '关闭'}
        </label>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-[12px] font-medium text-ink">范围外动作</span>
        <span className="text-[12px] text-ink-2">{COMMAND_FALLBACK_ACTION_LABELS[draft.default_action] ?? '范围外拒绝 · 待审'}</span>
      </div>
      <span className="text-[12px] text-ink-3">
        命中的行要求「对象」与「内容」同时成立；未命中按「范围外动作」处理。
      </span>
    </div>
    {draft.rules.length === 0 && (
      <div className="rounded-lg border border-hairline px-3 py-2 text-[12px] text-ink-3">
        暂无规则：全部命令都按「范围外动作」处理。启用时会从流量围栏的放行行复制一份对象白名单作为起点；「载入预设」加入反弹 shell 与破坏类命令的内容规则。
      </div>
    )}
    {draft.rules.length > 0 && (
      <div className="space-y-2">
        <div className="grid grid-cols-[minmax(0,7rem)_minmax(0,10rem)_minmax(0,1fr)_minmax(0,10rem)_2rem] items-start gap-2 px-1 text-[11px] font-medium text-ink-3">
          <span>动作</span><span>对象</span><span>内容（正则，匹配命令原文）</span><span>说明</span><span />
        </div>
        {draft.rules.map((rule, index) => {
          const rowError = rowErrors[index] ?? null
          return <div key={index} className="grid grid-cols-[minmax(0,7rem)_minmax(0,10rem)_minmax(0,1fr)_minmax(0,10rem)_2rem] items-start gap-2">
            <Select value={rule.action} disabled={busy}
              onValueChange={next => update(current => {
                const rules = [...current.rules]
                rules[index] = { ...rules[index], action: next as CommandRuleAction }
                return { ...current, rules }
              })}>
              <SelectTrigger aria-label={`命令规则 ${index + 1} 动作`}><SelectValue /></SelectTrigger>
              <SelectContent>
                {COMMAND_RULE_ACTIONS.map(action => (
                  <SelectItem key={action} value={action}>{COMMAND_ROW_ACTION_LABELS[action]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input aria-label={`命令规则 ${index + 1} 对象`} spellCheck={false} autoCapitalize="none" placeholder="* / 10.0.0.0/8 / example.com" value={rule.target}
              aria-invalid={rowError != null ? true : undefined}
              onChange={e => update(current => {
                const rules = [...current.rules]
                rules[index] = { ...rules[index], target: e.target.value }
                return { ...current, rules }
              })} />
            <Input aria-label={`命令规则 ${index + 1} 内容`} spellCheck={false} className="font-mono text-[12px]" placeholder='* 或正则，如 (?i)bash\s+-i\b[^|;&]*>&\s*/dev/tcp/' value={rule.content}
              aria-invalid={rowError != null ? true : undefined}
              onChange={e => update(current => {
                const rules = [...current.rules]
                rules[index] = { ...rules[index], content: e.target.value }
                return { ...current, rules }
              })} />
            <Input aria-label={`命令规则 ${index + 1} 说明`} value={rule.desc}
              onChange={e => update(current => {
                const rules = [...current.rules]
                rules[index] = { ...rules[index], desc: e.target.value }
                return { ...current, rules }
              })} />
            <Button size="xs" variant="ghost" disabled={busy} aria-label={`删除命令规则 ${index + 1}`}
              onClick={() => update(current => ({ ...current, rules: current.rules.filter((_, i) => i !== index) }))}>
              ×
            </Button>
            {rowError && <div className="col-span-5 text-[11px] text-warning">{rowError}</div>}
          </div>
        })}
      </div>
    )}
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="soft" disabled={busy || draft.rules.length >= 512}
        onClick={() => update(current => ({ ...current, rules: [...current.rules, emptyRow()] }))}>
        添加规则
      </Button>
      <Button size="sm" variant="soft" disabled={busy}
        onClick={() => update(current => ({
          ...current,
          rules: [...current.rules, ...COMMAND_FENCE_PRESETS.map(row => ({ ...row }))],
        }))}>
        载入预设
      </Button>
      <span className="text-[11px] text-ink-3">{draft.rules.length}/512 条 · 自上而下首条命中 · 对象只覆盖直接写在命令里的地址</span>
    </div>
    <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-4">
      <Button size="sm" variant="soft" onClick={() => void save()} disabled={busy || !tableDirty} aria-busy={busy}>
        {busy && <Spinner size="sm" className="h-3.5 w-3.5" />}
        {busy ? '保存中…' : '保存命令围栏'}
      </Button>
      <Button size="sm" variant="ghost" disabled={busy || !tableDirty}
        onClick={() => { setDraft(baseline.current); setRowErrors([]); setError(''); setNote('') }}>
        撤销改动
      </Button>
    </div>
    <div aria-live="polite" className="space-y-2">
      {note && <Callout tone="success">{note}</Callout>}
      {error && <Callout tone="destructive">保存失败：{error}</Callout>}
    </div>
    <Dialog open={confirmEnable != null} onOpenChange={next => { if (!busy) setConfirmEnable(next ? confirmEnable : null) }}>
      <DialogContent className="max-h-[90dvh] max-w-[calc(100%-2rem)] overflow-y-auto overscroll-contain sm:max-w-md" aria-busy={busy}>
        <DialogHeader>
          <DialogTitle>启用命令围栏？</DialogTitle>
          <DialogDescription>
            「{project.name}」的命令型工具调用将逐条匹配这张规则表；范围外的命令对象会被拒绝并进入待审。
          </DialogDescription>
        </DialogHeader>
        <Callout tone="warning">
          <div className="space-y-1 text-[12px] leading-relaxed">
            {confirmEnable && confirmEnable.rules.length > 0 && (
              <p>已从流量围栏的放行行复制 {confirmEnable.rules.length} 条对象白名单作为起点，可在保存前调整。</p>
            )}
            <p>对象按词法从命令原文提取：只覆盖直接写在命令里的地址；写进文件、变量或脚本的目标围栏看不见——内容正则与实例红线仍然生效。</p>
          </div>
        </Callout>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => { setConfirmEnable(null); update(current => ({ ...current, enabled: false })) }}>再看看</Button>
          <Button variant="default" disabled={busy}
            onClick={() => { const target = confirmEnable; setConfirmEnable(null); if (target) void performSave({ ...target, enabled: true }) }}>
            {busy ? '保存中…' : '启用并保存'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={confirmBlock != null} onOpenChange={next => { if (!busy && !next) setConfirmBlock(null) }}>
      <DialogContent className="max-h-[90dvh] max-w-[calc(100%-2rem)] overflow-y-auto overscroll-contain sm:max-w-md" aria-busy={busy}>
        <DialogHeader>
          <DialogTitle>保存含「拒绝」动作的规则？</DialogTitle>
          <DialogDescription>
            这张规则表包含 block 动作：命中的命令会被直接拒绝，不会进入收件箱，也不会再问你。
          </DialogDescription>
        </DialogHeader>
        <Callout tone="warning">
          <div className="space-y-1 text-[12px] leading-relaxed">
            <p>与「挂起待审」不同，block 不留挽回机会：内容正则写错会静默拒绝真实命令。建议先确认每条正则的含义再保存。</p>
          </div>
        </Callout>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => setConfirmBlock(null)}>再看看</Button>
          <Button variant="destructive" disabled={busy}
            onClick={() => { const target = confirmBlock; setConfirmBlock(null); if (target) void performSave(target) }}>
            {busy ? '保存中…' : '确认保存'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
}
