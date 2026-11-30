import { useEffect, useRef, useState } from 'react'
import { KeyRound, ShieldCheck, ShieldOff, TriangleAlert } from 'lucide-react'
import { Badge, Button, Callout, Field, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from '@cyber/ui'
import { Panel } from '@/components/Page'
import { api } from '@/lib/api'
import { guardrailModeStatus, guardrailModeTarget, jevProjectionNotice, jevSwitchStatus, settingsApplyNotice } from '@/lib/settings'
import type { AsyncState } from '@/lib/hooks'
import {
  guardrailAllowPrefixesExplainText,
  guardrailAllowPrefixesSummary,
  guardrailEnableText,
  guardrailFailOpenText,
  guardrailLLMLabel,
  guardrailLLMSemanticsText,
  guardrailPolicyFlags,
  guardrailProviderLabel,
  guardrailScopeExplainText,
  guardrailScopeSummary,
  guardrailUsesLLM,
} from '@/lib/settings'
import type { GuardrailModeResult, JEVSwitchResult, SettingsGuardrailSummary, SettingsJEVSummary, SettingsView } from '@/lib/types'

/**
 * Summary of the operator's `guardrail` policy, plus two editors: the judge
 * decision (provider/mode/on_error/shadow and the llm judge subsection) and
 * the JEV credentials (`jev`).
 *
 * scope/allow_prefixes and every other policy oddity stay read-only (the
 * operator writes them in cyber.yaml directly). The decision and the secrets
 * are console-sized choices — switching a deployment between "no judge",
 * "JEV", "a plain OpenAI-compatible model" (`provider: llm`, no JEV needed)
 * and "human review" should not be a text-editing exercise, and a key is a
 * secret the console can hold but never echo. The card reports what is in
 * effect — and, just as important, how to read it:
 *
 *  - provider none / configured=false is "守门未启用" in neutral grey — a
 *    configuration state, not an error; JEV is optional (llm-only is valid);
 *  - on_error=allow is the explicit fail-open tradeoff and must be called out
 *    prominently: a let-through is not a passed judgement (docs §10.3);
 *  - shadow=true is "只判定不拦截" — grey rollout, never enforcement;
 *  - scope is a reduction of the checked surface, NOT isolation: unlisted tools
 *    are never judged, and bash/subagent can still do the same work;
 *  - allow_prefixes is literal prefix matching in safe mode only (`ls` matches
 *    `lsof`) — a noise reducer, not a semantic firewall;
 *  - JEV/LLM show only whether they are configured (plus model/base_url), never
 *    a key.
 */
export function GuardrailPolicyCard({
  guardrail,
  jev,
  settings,
}: {
  guardrail?: SettingsGuardrailSummary
  jev?: SettingsJEVSummary
  settings: AsyncState<SettingsView>
}) {
  // An older server has no guardrail projection at all: render nothing instead
  // of inventing a "not configured" state that could be wrong.
  if (!guardrail) return null
  const flags = guardrailPolicyFlags(guardrail)
  const allowPrefixes = guardrail.allow_prefixes_count ?? 0
  const usesLLM = guardrailUsesLLM(guardrail.provider)
  return (
    <Panel
      title="守门策略"
      extra={<Badge variant="outline" size="sm">决策可改 · scope/prefixes 只读 · cyber.yaml</Badge>}
      bodyClassName="@container space-y-3"
      data-testid="guardrail-policy"
    >
      <div className="flex flex-wrap items-center gap-2">
        {flags.enabled ? (
          <ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" />
        ) : (
          <ShieldOff className="h-4 w-4 text-ink-3" aria-hidden="true" />
        )}
        <Badge size="sm" variant={flags.enabled ? 'success' : 'muted'}>{flags.label}</Badge>
        {flags.shadow && <Badge size="sm" variant="info">影子模式：只判定不拦截</Badge>}
        <span className="text-[11px] text-ink-3">决策与凭据可在此修改；scope 等其余策略仍在 cyber.yaml 手改。</span>
      </div>

      {!flags.enabled && (
        <p className="text-[12px] leading-relaxed text-ink-2">
          守门未启用：工具调用前不会经过自动判定，也不会进入人工审批流程。
          只配置凭据不会启用策略。在下方「裁判决策」里选择 provider（provider: llm 加 llm 子段，不需要 JEV）或 jev / hybrid，重启宿主后生效。
        </p>
      )}

      {flags.failOpen && (
        <Callout tone="warning" icon={<TriangleAlert className="h-4 w-4" aria-hidden="true" />}>
          <span className="font-medium">守门未生效时自动放行（fail-open）</span>：裁判不可用、超时或输出不合法时会直接放行被拦截的工具调用。这是显式的安全取舍，放行不等于已判定通过。
        </Callout>
      )}

      <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-[12px] leading-relaxed @md:grid-cols-2">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <dt className="shrink-0 text-ink-3">裁判</dt>
          <dd className="zrcin-break min-w-0 text-ink-2">{guardrailProviderLabel(guardrail.provider)}</dd>
        </div>
        <div className="flex min-w-0 items-baseline gap-1.5">
          <dt className="shrink-0 text-ink-3">模式</dt>
          <dd className="zrcin-break min-w-0 text-ink-2">{guardrail.mode?.trim() || '默认'}</dd>
        </div>
        <div className="flex min-w-0 items-baseline gap-1.5">
          <dt className="shrink-0 text-ink-3">检查面（scope）</dt>
          <dd className="zrcin-break min-w-0 text-ink-2">{guardrailScopeSummary(guardrail.scope)}</dd>
        </div>
        <div className="flex min-w-0 items-baseline gap-1.5">
          <dt className="shrink-0 text-ink-3">前缀放行（allow_prefixes）</dt>
          <dd className="zrcin-break min-w-0 text-ink-2">{guardrailAllowPrefixesSummary(allowPrefixes)}</dd>
        </div>
        <div className="flex min-w-0 items-baseline gap-1.5">
          <dt className="shrink-0 text-ink-3">异常处理（on_error）</dt>
          <dd className={`zrcin-break min-w-0 ${flags.failOpen ? 'font-medium text-warning' : 'text-ink-2'}`}>
            {guardrail.on_error?.trim() || '未设置（默认 review）'}
            {flags.failOpen ? ' · 自动放行' : guardrail.on_error === 'review' ? ' · 转人工复核' : guardrail.on_error === 'block' ? ' · 直接拦截' : ''}
          </dd>
        </div>
        <div className="flex min-w-0 items-baseline gap-1.5">
          <dt className="shrink-0 text-ink-3">小模型裁判</dt>
          <dd className="zrcin-break min-w-0 font-mono text-[11px] text-ink-2">{guardrailLLMLabel(guardrail.llm)}</dd>
        </div>
      </dl>

      <ModeSwitcher guardrail={guardrail} />

      <DecisionEditor guardrail={guardrail} settings={settings} />

      <JEVEditor jev={jev} settings={settings} />

      {/* How to read the two operator-facing switches. These are the same
          caveats the harness documentation states; the card must not imply that
          scope isolates executions or that prefix matching understands shell. */}
      <div className="space-y-1.5 border-t border-hairline pt-2 text-[11px] leading-relaxed text-ink-3">
        <p className="zrcin-break">
          <span className="font-medium text-ink-2">scope（只缩小检查面）</span>：{guardrailScopeExplainText}
        </p>
        <p className="zrcin-break">
          <span className="font-medium text-ink-2">allow_prefixes（仅 safe，字面匹配）</span>：{guardrailAllowPrefixesExplainText}
        </p>
        <p className="zrcin-break">
          <span className="font-medium text-ink-2">如何启用</span>：{guardrailEnableText}
        </p>
        {usesLLM && (
          <p className="zrcin-break">
            <span className="font-medium text-ink-2">LLM 判定语义</span>：{guardrailLLMSemanticsText}
          </p>
        )}
      </div>

      {flags.failOpen && (
        <p className="text-[11px] leading-relaxed text-ink-3">{guardrailFailOpenText}</p>
      )}
    </Panel>
  )
}

/** The live switch (28 号工单 07): one button — 全部转人工 flips every node's
 *  mode to safe online (runs, sessions and the pending queue survive; the
 *  pending approvals are never released), clicking again switches back — and
 *  one status line answering both the standing mode and the per-node outcome
 *  of the last click. The engine sends no per-switch receipt, so a quiet
 *  confirmation window is worded as "未报告拒绝", never as a confirmed
 *  binding. Mode-only edits ride the online push; a decision save with any
 *  other field change still needs a restart (the decision editor below). */
function ModeSwitcher({ guardrail }: { guardrail: SettingsGuardrailSummary }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<GuardrailModeResult | null>(null)
  const mode = guardrail.mode?.trim() || 'auto'
  const target = guardrailModeTarget(mode)
  const lock = useRef(false)

  async function switchMode() {
    if (lock.current) return
    lock.current = true; setBusy(true); setError('')
    try {
      setResult(await api.switchGuardrailMode(target))
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { lock.current = false; setBusy(false) }
  }

  const status = guardrailModeStatus(result, mode)
  return (
    <div className="space-y-2 border-t border-hairline pt-2.5" data-testid="guardrail-mode-switch">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant={target === 'safe' ? 'default' : 'outline'}
          disabled={busy}
          aria-label={target === 'safe' ? '全部转人工' : '切回自动'}
          onClick={() => { void switchMode() }}
        >
          {busy ? '切换中…' : target === 'safe' ? '全部转人工' : '切回自动'}
        </Button>
        <span
          className={`text-[12px] ${status.tone === 'success' ? 'text-success' : status.tone === 'warning' ? 'text-warning' : 'text-ink-2'}`}
          role="status"
        >
          {status.text}
        </span>
      </div>
      {error && <p className="text-[12px] text-destructive" role="alert">{error}</p>}
    </div>
  )
}

/** The decision editor: who judges (provider), what a verdict does (mode),
 *  the fail-open stance (on_error), the grey rollout (shadow), and the llm
 *  judge subsection — the path that needs no JEV at all: any OpenAI-compatible
 *  endpoint judges. The llm key follows the keep-on-empty contract. scope and
 *  allow_prefixes stay read-only: they narrow a checked surface the operator
 *  should think about in the file, not flip from a dashboard. */
function DecisionEditor({ guardrail, settings }: { guardrail: SettingsGuardrailSummary; settings: AsyncState<SettingsView> }) {
  const [draft, setDraft] = useState({
    provider: '', mode: '', on_error: '', shadow: false,
    llm_base_url: '', llm_model: '', llm_api_key: '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [apply, setApply] = useState<{ tone: 'success' | 'warning' | 'info'; text: string } | null>(null)
  const baseline = useRef({ provider: '', mode: '', on_error: '', shadow: false, llm_base_url: '', llm_model: '' })
  const lock = useRef(false)
  useEffect(() => {
    const next = {
      provider: guardrail.provider || 'none', mode: guardrail.mode || 'auto',
      on_error: guardrail.on_error || '', shadow: guardrail.shadow ?? false,
      llm_base_url: guardrail.llm?.base_url || '', llm_model: guardrail.llm?.model || '',
    }
    const old = baseline.current
    baseline.current = next
    setDraft(current => (current.provider === old.provider && current.mode === old.mode
      && current.on_error === old.on_error && current.shadow === old.shadow
      && current.llm_base_url === old.llm_base_url && current.llm_model === old.llm_model
      ? { ...current, ...next, llm_api_key: '' } : current))
  }, [guardrail])
  const dirty = draft.provider !== baseline.current.provider || draft.mode !== baseline.current.mode
    || draft.on_error !== baseline.current.on_error || draft.shadow !== baseline.current.shadow
    || draft.llm_base_url !== baseline.current.llm_base_url || draft.llm_model !== baseline.current.llm_model
    || draft.llm_api_key.trim() !== ''

  async function save() {
    if (lock.current || !settings.data || !dirty) return
    lock.current = true; setBusy(true); setError(''); setApply(null)
    try {
      const llm: Record<string, unknown> = {
        base_url: draft.llm_base_url.trim(),
        model: draft.llm_model.trim(),
      }
      if (draft.llm_api_key.trim()) llm.api_key = draft.llm_api_key.trim()
      // Only the decision section is sent; the server keeps the model fields
      // a request leaves out.
      const next = await api.saveSettings({
        guardrail_decision_write: {
          provider: draft.provider, mode: draft.mode,
          ...(draft.on_error ? { on_error: draft.on_error } : {}),
          shadow: draft.shadow,
          llm,
        },
      })
      settings.setData(next)
      const g = next.guardrail
      baseline.current = {
        provider: g?.provider || 'none', mode: g?.mode || 'auto', on_error: g?.on_error || '',
        shadow: g?.shadow ?? false, llm_base_url: g?.llm?.base_url || '', llm_model: g?.llm?.model || '',
      }
      setDraft({ ...baseline.current, llm_api_key: '' })
      setApply(settingsApplyNotice(next))
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { lock.current = false; setBusy(false) }
  }

  const usesLLMJudge = draft.provider === 'llm' || draft.provider === 'hybrid'
  return (
    <div className="space-y-2.5 border-t border-hairline pt-2.5" data-testid="guardrail-decision">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-medium text-ink-2">裁判决策</span>
        <span className="text-[11px] text-ink-3">guardrail · scan 启动时读取；scope 与 allow_prefixes 仍在 cyber.yaml 手改</span>
      </div>
      <div className="grid gap-2 @lg:grid-cols-3">
        <Field label="裁判来源（provider）">
          <Select value={draft.provider} onValueChange={v => { setDraft(d => ({ ...d, provider: v })); setError('') }} disabled={busy}>
            <SelectTrigger aria-label="守门裁判来源" className="h-8 w-full text-[12px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none" className="text-[12px]">none — 不判定（默认）</SelectItem>
              <SelectItem value="llm" className="text-[12px]">llm — OpenAI 兼容模型（无需 JEV）</SelectItem>
              <SelectItem value="jev" className="text-[12px]">jev — JEV 两阶段判定</SelectItem>
              <SelectItem value="hybrid" className="text-[12px]">hybrid — 小模型先判，异常交 JEV</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field label="裁决模式（mode）">
          <Select value={draft.mode} onValueChange={v => { setDraft(d => ({ ...d, mode: v })); setError('') }} disabled={busy}>
            <SelectTrigger aria-label="守门裁决模式" className="h-8 w-full text-[12px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto" className="text-[12px]">auto — 机器裁决直接生效</SelectItem>
              <SelectItem value="safe" className="text-[12px]">safe — 非放行转人工审批</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field label="裁判失败时（on_error）" hint={draft.provider === 'llm' || draft.provider === 'hybrid' ? 'llm/hybrid 专用' : 'jev 自带默认'}>
          {/* 草稿里空串表示「跟随默认 review」；Radix 的 item 不接受空 value，
              用哨兵值承载该状态，提交语义保持不变（仍写空串）。 */}
          <Select value={draft.on_error || '__default'} onValueChange={v => { setDraft(d => ({ ...d, on_error: v === '__default' ? '' : v })); setError('') }} disabled={busy}>
            <SelectTrigger aria-label="守门裁判失败处理" className="h-8 w-full text-[12px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__default" className="text-[12px]">review — 转人工复核（默认）</SelectItem>
              <SelectItem value="block" className="text-[12px]">block — 直接拦截</SelectItem>
              <SelectItem value="allow" className="text-[12px]">allow — 放行（fail-open）</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>
      <label className="flex items-center gap-2 text-[12px] text-ink-2">
        <input
          type="checkbox"
          checked={draft.shadow}
          disabled={busy}
          onChange={e => { setDraft(d => ({ ...d, shadow: e.target.checked })); setError('') }}
          aria-label="影子模式（shadow）"
          className="h-3.5 w-3.5 accent-current"
        />
        影子模式（shadow）——只判定并记录，永远放行；用于灰度统计
      </label>

      {usesLLMJudge && (
        <div className="space-y-2 rounded-lg bg-surface-2 p-2.5">
          <p className="text-[11px] leading-relaxed text-ink-3">
            provider={draft.provider} 走 OpenAI 兼容的 <code className="rounded bg-surface-2 px-1 font-mono text-[11px]">/chat/completions</code>
            ：任何模型都能当裁判，不需要 JEV。判定提示词刻意偏向放行——只有明确且不可逆的破坏才判 BLOCK，不确定一律放行并记录。
          </p>
          <div className="grid gap-2 @md:grid-cols-2">
            <Field label="裁判 Base URL">
              <Input
                value={draft.llm_base_url}
                onChange={e => { setDraft(d => ({ ...d, llm_base_url: e.target.value })); setError('') }}
                disabled={busy}
                aria-label="LLM 裁判 Base URL"
                spellCheck={false}
                autoCapitalize="none"
                placeholder="https://relay.example/v1"
                className="font-mono text-[12px]"
              />
            </Field>
            <Field label="裁判模型">
              <Input
                value={draft.llm_model}
                onChange={e => { setDraft(d => ({ ...d, llm_model: e.target.value })); setError('') }}
                disabled={busy}
                aria-label="LLM 裁判模型"
                spellCheck={false}
                autoCapitalize="none"
                className="font-mono text-[12px]"
              />
            </Field>
          </div>
          <Field
            label="裁判 API Key"
            hint={guardrail.llm?.api_key_set ? '已配置——留空保持不变，输入新值即轮换' : '未配置。本地网关可不填'}
          >
            <Input
              type="password"
              value={draft.llm_api_key}
              onChange={e => { setDraft(d => ({ ...d, llm_api_key: e.target.value })); setError('') }}
              disabled={busy}
              aria-label="LLM 裁判 API Key"
              spellCheck={false}
              autoCapitalize="none"
              autoComplete="new-password"
              placeholder={guardrail.llm?.api_key_set ? '············' : '粘贴 API Key'}
              className="font-mono text-[12px]"
            />
          </Field>
        </div>
      )}

      {error && <p className="text-[12px] text-destructive" role="alert">{error}</p>}
      {apply && <Callout tone={apply.tone}>{apply.text}</Callout>}

      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          disabled={busy || !dirty}
          aria-label="保存守门决策"
          onClick={() => { void save() }}
        >
          {busy ? '保存中…' : '保存决策'}
        </Button>
      </div>
    </div>
  )
}

function JEVEditor({ jev, settings }: { jev?: SettingsJEVSummary; settings: AsyncState<SettingsView> }) {
  const [draft, setDraft] = useState({ base_url: '', model: '', api_key: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [apply, setApply] = useState<{ tone: 'success' | 'warning' | 'info'; text: string } | null>(null)
  const baseline = useRef({ base_url: '', model: '' })
  const lock = useRef(false)
  // The two runtime switches: the standing values come from the projection and
  // the last switch's answer updates them until the next settings refresh.
  const [live, setLive] = useState({ mode: jev?.mode || 'off', learning: jev?.learning || 'auto' })
  const [switchResult, setSwitchResult] = useState<JEVSwitchResult | null>(null)
  const [switchBusy, setSwitchBusy] = useState(false)
  const [switchError, setSwitchError] = useState('')
  const switchLock = useRef(false)
  useEffect(() => {
    const next = { base_url: jev?.base_url || '', model: jev?.model || '' }
    const old = baseline.current
    baseline.current = next
    setDraft(current => (current.base_url === old.base_url && current.model === old.model ? { ...current, ...next } : current))
  }, [jev])
  useEffect(() => {
    setLive({ mode: jev?.mode || 'off', learning: jev?.learning || 'auto' })
  }, [jev?.mode, jev?.learning])
  const configured = jev?.configured ?? false
  const dirty = draft.base_url.trim() !== baseline.current.base_url
    || draft.model.trim() !== baseline.current.model
    || draft.api_key.trim() !== ''

  async function save(clear?: boolean) {
    if (lock.current || !settings.data) return
    if (!dirty && !clear) return
    lock.current = true; setBusy(true); setError(''); setApply(null)
    try {
      const write: Record<string, unknown> = {
        base_url: draft.base_url.trim(),
        model: draft.model.trim(),
      }
      if (clear) write.clear_api_key = true
      else if (draft.api_key.trim()) write.api_key = draft.api_key.trim()
      // Only the jev section is sent; the server keeps the model fields a
      // request leaves out.
      const next = await api.saveSettings({ jev_write: write })
      settings.setData(next)
      baseline.current = { base_url: next.jev?.base_url || '', model: next.jev?.model || '' }
      setDraft({ base_url: baseline.current.base_url, model: baseline.current.model, api_key: '' })
      setApply(settingsApplyNotice(next))
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { lock.current = false; setBusy(false) }
  }

  async function switchSwitches(mode: string, learning: string) {
    if (switchLock.current) return
    switchLock.current = true; setSwitchBusy(true); setSwitchError(''); setSwitchResult(null)
    try {
      const result = await api.switchJEVSwitches(mode, learning)
      setSwitchResult(result)
      setLive({ mode: result.mode || mode, learning: result.learning || learning })
    } catch (e) { setSwitchError(e instanceof Error ? e.message : String(e)) } finally { switchLock.current = false; setSwitchBusy(false) }
  }
  const switchStatus = switchResult ? jevSwitchStatus(switchResult, live.mode, live.learning) : null
  const projectionNotice = jevProjectionNotice(jev?.projection_bytes, live.mode)
  const takeoverOn = live.mode === 'auto'

  // An older server has no jev projection: render nothing rather than an
  // editor whose save would be rejected.
  if (!jev) return null
  return (
    <div className="space-y-2.5 border-t border-hairline pt-2.5" data-testid="guardrail-jev">
      <div className="flex flex-wrap items-center gap-2">
        {configured ? (
          <KeyRound className="h-4 w-4 text-success" aria-hidden="true" />
        ) : (
          <KeyRound className="h-4 w-4 text-ink-3" aria-hidden="true" />
        )}
        <Badge size="sm" variant={configured ? 'success' : 'muted'}>
          {configured ? 'JEV 凭据已配置' : 'JEV 凭据未配置（llm 模式不需要）'}
        </Badge>
        <span className="text-[11px] text-ink-3">jev 段 · 凭据重启读取</span>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border border-hairline bg-surface-2/40 px-3 py-2.5">
        <div className="flex items-center gap-3">
          <Switch
            id="jev-takeover"
            checked={takeoverOn}
            disabled={switchBusy || (!configured && !takeoverOn)}
            onCheckedChange={next => { void switchSwitches(next ? 'auto' : 'off', live.learning) }}
            aria-label="JEV 接管开关"
          />
          <label htmlFor="jev-takeover" className="cursor-pointer text-[12px] font-medium text-ink">
            接管 · {takeoverOn ? '自动' : '关'}
          </label>
        </div>
        <div className="flex items-center gap-3">
          <Switch
            id="jev-learning"
            checked={live.learning === 'auto'}
            disabled={switchBusy || !configured}
            onCheckedChange={next => { void switchSwitches(live.mode, next ? 'auto' : 'frozen') }}
            aria-label="JEV 学习开关"
          />
          <label htmlFor="jev-learning" className="cursor-pointer text-[12px] font-medium text-ink">
            学习 · {live.learning === 'frozen' ? '冻结' : '自动'}
          </label>
        </div>
      </div>
      <p className="text-[11px] leading-relaxed text-ink-3">热接管通过不等于省钱，冷学习一次可能上百万 token。</p>
      {projectionNotice && <p className="text-[11px] leading-relaxed text-warning">{projectionNotice}</p>}
      {!configured && (
        <p className="text-[11px] leading-relaxed text-ink-3">
          {takeoverOn
            ? '没有 JEV 凭据：可以切回关，不能开启或改学习。'
            : '没有 JEV 凭据，接管与学习开关不可用（先在下方保存 api_key）。'}
        </p>
      )}
      {/* The switch rows already say the standing values, so the status slot
          stays empty until something happens: busy reads 「切换中…」 (the same
          form the 全部转人工 button uses), then the last answer. */}
      {switchBusy ? (
        <span className="text-[12px] text-ink-2" role="status">切换中…</span>
      ) : switchStatus ? (
        <span
          className={`text-[12px] ${switchStatus.tone === 'success' ? 'text-success' : switchStatus.tone === 'warning' ? 'text-warning' : 'text-ink-2'}`}
          role="status"
        >
          {switchStatus.text}
        </span>
      ) : null}
      {switchError && <p className="text-[12px] text-destructive" role="alert">{switchError}</p>}

      {jev.reason && (
        <Callout tone="warning" icon={<TriangleAlert className="h-4 w-4" aria-hidden="true" />}>
          {jev.reason}
        </Callout>
      )}

      <div className="grid gap-2 @md:grid-cols-2">
        <Field label="Base URL" hint="留空 = 引擎默认端点">
          <Input
            value={draft.base_url}
            onChange={e => { setDraft(d => ({ ...d, base_url: e.target.value })); setError('') }}
            disabled={busy}
            aria-label="JEV Base URL"
            spellCheck={false}
            autoCapitalize="none"
            placeholder="https://relay.example/v1"
            className="font-mono text-[12px]"
          />
        </Field>
        <Field label="模型" hint="留空 = 引擎默认">
          <Input
            value={draft.model}
            onChange={e => { setDraft(d => ({ ...d, model: e.target.value })); setError('') }}
            disabled={busy}
            aria-label="JEV 模型"
            spellCheck={false}
            autoCapitalize="none"
            className="font-mono text-[12px]"
          />
        </Field>
      </div>
      <Field
        label="API Key"
        hint={configured ? '已配置——留空保持不变，输入新值即轮换' : '未配置。也可用 TYPESAFE_API_KEY 环境变量'}
      >
        <Input
          type="password"
          value={draft.api_key}
          onChange={e => { setDraft(d => ({ ...d, api_key: e.target.value })); setError('') }}
          disabled={busy}
          aria-label="JEV API Key"
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="new-password"
          placeholder={configured ? '············' : '粘贴 TypeSafe API Key'}
          className="font-mono text-[12px]"
        />
      </Field>

      {jev.source && <p className="text-[11px] text-ink-3">{jev.source}</p>}
      {error && <p className="text-[12px] text-destructive" role="alert">{error}</p>}
      {apply && <Callout tone={apply.tone}>{apply.text}</Callout>}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          disabled={busy || !dirty}
          aria-label="保存 JEV 凭据"
          onClick={() => { void save() }}
        >
          {busy ? '保存中…' : '保存凭据'}
        </Button>
        {configured && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || takeoverOn}
            aria-label="清除 JEV 密钥"
            onClick={() => { void save(true) }}
          >
            清除密钥
          </Button>
        )}
      </div>
      {configured && takeoverOn && (
        <p className="text-[11px] text-ink-3">接管开启时不能清除密钥——先把接管切回关。</p>
      )}
    </div>
  )
}
