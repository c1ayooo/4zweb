import { useEffect, useRef, useState } from 'react'
import { Button, Callout, Field, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@cyber/ui'
import { api } from '@/lib/api'
import { guardrailJudgeJevReady, guardrailRestartConfirm } from '@/lib/approvals-hub'
import { guardrailModeStatus, guardrailModeTarget, settingsApplyNotice } from '@/lib/settings'
import type { AsyncState } from '@/lib/hooks'
import type { GuardrailModeResult, SettingsGuardrailSummary, SettingsView } from '@/lib/types'

/**
 * The judge's two live controls, shared by the settings policy card and the
 * approvals hub so the two screens cannot drift apart:
 *
 *  - {@link GuardrailModeSwitch} — the online mode flip (全部转人工 / 切回自动).
 *    Mode-only edits ride the online push; runs, sessions and the pending
 *    queue survive it, and a quiet confirmation window is worded as
 *    「未报告拒绝」, never as a confirmed binding (the engine sends no
 *    per-switch receipt).
 *  - {@link GuardrailJudgeEditor} — who judges (provider). A decision save is
 *    restart-class for the local host. The `compact` variant (the approvals
 *    hub's cell) exposes only the provider select and asks for a confirmation
 *    that names the consequence before it saves; the settings page keeps its
 *    full editor exactly as it has always rendered.
 */

export function GuardrailModeSwitch({ guardrail }: { guardrail: SettingsGuardrailSummary }) {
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

export function GuardrailJudgeEditor({
  guardrail,
  settings,
  compact = false,
  confirmRestart,
}: {
  guardrail: SettingsGuardrailSummary
  settings: AsyncState<SettingsView>
  /** The approvals-hub cell: provider only, with the restart-class confirmation. */
  compact?: boolean
  /** Compact-only gate: the caller's confirm dialog (the app's useConfirm).
   *  The module itself stays provider-free — the settings card renders this
   *  editor without one and keeps its exact current save flow. */
  confirmRestart?: (opts: typeof guardrailRestartConfirm) => Promise<boolean>
}) {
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
    if (compact && confirmRestart) {
      // The decision save restarts the local host and interrupts its running
      // runs — the one consequence an operator must see before it happens.
      const ok = await confirmRestart(guardrailRestartConfirm)
      if (!ok) return
    }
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
  // jev / hybrid need the JEV credentials; without them the engine cannot load
  // the judge, so the choices grey out and the reason sits next to them.
  const jevReady = guardrailJudgeJevReady(guardrail.jev_configured)
  return (
    <div className="space-y-2.5 border-t border-hairline pt-2.5" data-testid="guardrail-decision">
      {!compact && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] font-medium text-ink-2">裁判决策</span>
          <span className="text-[11px] text-ink-3">guardrail · scan 启动时读取；scope 与 allow_prefixes 仍在 cyber.yaml 手改</span>
        </div>
      )}
      <div className={compact ? 'grid gap-2' : 'grid gap-2 @lg:grid-cols-3'}>
        <Field
          label="裁判来源（provider）"
          hint={compact && !jevReady ? 'jev / hybrid 需要 JEV 凭据——先在设置页保存 api_key' : undefined}
        >
          <Select value={draft.provider} onValueChange={v => { setDraft(d => ({ ...d, provider: v })); setError('') }} disabled={busy}>
            <SelectTrigger aria-label="守门裁判来源" className="h-8 w-full text-[12px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none" className="text-[12px]">none — 不判定（默认）</SelectItem>
              <SelectItem value="llm" className="text-[12px]">llm — OpenAI 兼容模型（无需 JEV）</SelectItem>
              <SelectItem value="jev" disabled={compact && !jevReady} className="text-[12px]">jev — JEV 两阶段判定{compact && !jevReady ? '（无 JEV 凭据）' : ''}</SelectItem>
              <SelectItem value="hybrid" disabled={compact && !jevReady} className="text-[12px]">hybrid — 小模型先判，异常交 JEV{compact && !jevReady ? '（无 JEV 凭据）' : ''}</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        {!compact && (
          <>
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
          </>
        )}
      </div>
      {!compact && (
        <>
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
        </>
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
