import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { Activity, Cable, Eye, EyeOff, FolderCog, KeyRound, Puzzle, ShieldCheck, TriangleAlert } from 'lucide-react'
import { Badge, Button, Callout, EmptyState, Input, Skeleton, Spinner, Switch, Textarea, Select, SelectContent, SelectItem, SelectTrigger } from '@cyber/ui'
import { Page, Panel } from '@/components/Page'
import { GuardrailPolicyCard } from '@/components/GuardrailPolicyCard'
import { RouteChainCard } from '@/components/RouteChainCard'
import { ProjectSettingsCard } from '@/components/ProjectSettingsCard'
import { ScopeRulesCard } from '@/components/ScopeRulesCard'
import { ProxyCard } from '@/components/ProxyCard'
import { TrafficCaptureCard } from '@/components/TrafficCaptureCard'
import { api } from '@/lib/api'
import { useLoad, type AsyncState } from '@/lib/hooks'
import {
  concurrencyProblem,
  mcpServersDraftText,
  parseMCPServersDraft,
  retentionBytesFromDraft,
  retentionDraft,
  retentionProblem,
  retentionStatusText,
  searchKeyStatus,
  settingsApplyNotice,
  TRAFFIC_RETENTION_MAX_MIB,
  TRAFFIC_RETENTION_MIN_MIB,
} from '@/lib/settings'
import type { NodeDoctorReport, RuntimeSettings, SettingsView } from '@/lib/types'

const SETTINGS_TABS = [
  { id: 'model', label: '模型', icon: Cable },
  { id: 'extensions', label: '扩展工具', icon: Puzzle },
  { id: 'reviews', label: '复核与护栏', icon: ShieldCheck },
  { id: 'traffic', label: '流量捕获', icon: Activity },
  { id: 'projects', label: '项目设置', icon: FolderCog },
  { id: 'account', label: '账号', icon: KeyRound },
] as const

type SettingsTab = (typeof SETTINGS_TABS)[number]['id']

/** The active tab lives in `?tab=` like every other merged view, so a refresh
 *  or a shared link lands on the same tab. replaceState (not push) keeps one
 *  history entry per page visit; popstate / zrcin:navigate re-sync on Back. */
function settingsTabFromURL(): SettingsTab {
  try {
    const v = new URLSearchParams(window.location.search).get('tab')
    if (v && SETTINGS_TABS.some((item) => item.id === v)) return v as SettingsTab
  } catch { /* noop */ }
  return 'model'
}

function useSettingsTab(): [SettingsTab, (tab: SettingsTab) => void] {
  const [tab, setTab] = useState<SettingsTab>(settingsTabFromURL)
  useEffect(() => {
    const sync = () => setTab(settingsTabFromURL())
    window.addEventListener('popstate', sync)
    window.addEventListener('zrcin:navigate', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('zrcin:navigate', sync)
    }
  }, [])
  const onTab = useCallback((next: SettingsTab) => {
    setTab(next)
    try {
      const url = new URL(window.location.href)
      url.searchParams.set('tab', next)
      window.history.replaceState(window.history.state, '', url)
    } catch { /* noop */ }
  }, [])
  return [tab, onTab]
}

export function SettingsPage() {
 const settings = useLoad(api.settings, [])
 const route = useLoad(api.llmRoute, [])
 const index = useLoad(api.projectIndex, [])
 const runtime = useLoad(api.runtimeSettings, [])
 const [tab, setTab] = useSettingsTab()
 const [dirtyProjects, setDirtyProjects] = useState<Set<string>>(new Set())
 const onDirty = useCallback((id: string, dirty: boolean) => {
  setDirtyProjects(current => {
   if (current.has(id) === dirty) return current
   const next = new Set(current)
   if (dirty) next.add(id)
   else next.delete(id)
   return next
  })
 }, [])
 const hasProjectDrafts = dirtyProjects.size > 0
 useEffect(() => {
  if (!hasProjectDrafts) return
  const prevent = (event: BeforeUnloadEvent) => {
   event.preventDefault()
   event.returnValue = ''
  }
  window.addEventListener('beforeunload', prevent)
  return () => window.removeEventListener('beforeunload', prevent)
 }, [hasProjectDrafts])
 return <Page title="设置" subtitle="管理模型、扩展工具、复核与护栏、流量捕获和各项目的运行参数。" contentWidth="max-w-[1680px]" className="@container">
  <div className="zrcin-settings space-y-5">
   <SettingsTabs tab={tab} onTab={setTab} />
   <div role="tabpanel" id="settings-panel-model" aria-labelledby="settings-tab-model" hidden={tab !== 'model'} className="space-y-4">
    <RouteChainCard route={route} settings={settings} />
    {settings.data && <CaptureFramesPanel settings={settings} />}
   </div>
   <div role="tabpanel" id="settings-panel-extensions" aria-labelledby="settings-tab-extensions" hidden={tab !== 'extensions'} className="space-y-4">
    <ExtensionsPanel settings={settings} />
    {settings.data && <ReconCard settings={settings} />}
   </div>
   <div role="tabpanel" id="settings-panel-reviews" aria-labelledby="settings-tab-reviews" hidden={tab !== 'reviews'} className="space-y-4">
    {/* 三张实例级卡片同一行（@3xl 两列、@4xl 三列，沿用页面既有容器断点），
        等高由网格 stretch 承担；守门策略大卡不进网格，通栏排在这行下面。 */}
    <div className="grid items-stretch gap-4 @3xl:grid-cols-2 @4xl:grid-cols-3">
     <ReviewDefaultPanel runtime={runtime} />
     <RuntimeConcurrencyPanel runtime={runtime} />
     {settings.data && <ScanVerifyCard settings={settings} />}
    </div>
    {settings.data?.guardrail && (
     <GuardrailPolicyCard guardrail={settings.data.guardrail} jev={settings.data.jev} settings={settings} />
    )}
   </div>
   <div role="tabpanel" id="settings-panel-traffic" aria-labelledby="settings-tab-traffic" hidden={tab !== 'traffic'} className="space-y-4">
    <div className="grid items-stretch gap-4 @3xl:grid-cols-2">
     {settings.data?.traffic_capture && <TrafficCaptureCard capture={settings.data.traffic_capture} settings={settings} />}
     <TrafficRetentionPanel settings={settings} />
    </div>
   </div>
   <div role="tabpanel" id="settings-panel-account" aria-labelledby="settings-tab-account" hidden={tab !== 'account'} className="space-y-4">
    <AccountPanel />
   </div>
   <div role="tabpanel" id="settings-panel-projects" aria-labelledby="settings-tab-projects" hidden={tab !== 'projects'} className="space-y-4">
    {index.error && <Callout tone="destructive">{index.error}</Callout>}
    {index.loading && !index.data && <Skeleton className="h-36 w-full rounded-xl" />}
    {index.data && index.data.projects.length === 0 && <EmptyState title="暂无项目" description="创建项目后，可在这里调整它的运行参数。" />}
    {index.data && (
     <div className="grid items-stretch gap-4 @3xl:grid-cols-2">
      {index.data.projects.map(project => (
       <div key={project.id} className="space-y-4">
        <ProjectSettingsCard project={project} defaults={index.data!} onSaved={index.reload} onDirty={onDirty} />
        <ScopeRulesCard project={project} onSaved={index.reload} onDirty={onDirty} />
        <ProxyCard project={project} onSaved={index.reload} onDirty={onDirty} />
       </div>
      ))}
     </div>
    )}
   </div>
  </div>
 </Page>
}

/**
 * Two tabs, one keyboard stop: the standard tablist roving-tabindex pattern.
 * The panels stay in the DOM (`hidden` removes them from the tab order and the
 * accessibility tree), so switching never refetches and a half-written form is
 * not unmounted. Arrow keys move and activate, Home/End jump to the ends.
 */
function SettingsTabs({ tab, onTab }: { tab: SettingsTab; onTab: (tab: SettingsTab) => void }) {
 const buttons = useRef<(HTMLButtonElement | null)[]>([])
 function select(index: number) {
  const next = ((index % SETTINGS_TABS.length) + SETTINGS_TABS.length) % SETTINGS_TABS.length
  onTab(SETTINGS_TABS[next].id)
  buttons.current[next]?.focus()
 }
 function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
  const current = SETTINGS_TABS.findIndex((item) => item.id === tab)
  switch (event.key) {
   case 'ArrowRight': event.preventDefault(); select(current + 1); break
   case 'ArrowLeft': event.preventDefault(); select(current - 1); break
   case 'Home': event.preventDefault(); select(0); break
   case 'End': event.preventDefault(); select(SETTINGS_TABS.length - 1); break
   default: break
  }
 }
 return <div role="tablist" aria-label="设置分栏" onKeyDown={onKeyDown} className="zrcin-settings-tabs inline-flex max-w-full gap-1 rounded-xl border border-hairline bg-surface-2/60 p-1">
  {SETTINGS_TABS.map(({ icon: Icon, ...item }, index) => (
   <Button
    key={item.id}
    ref={(node) => { buttons.current[index] = node }}
    role="tab"
    id={`settings-tab-${item.id}`}
    aria-selected={tab === item.id}
    aria-controls={`settings-panel-${item.id}`}
    tabIndex={tab === item.id ? 0 : -1}
    variant="ghost"
    className="min-w-0 gap-2 px-3.5"
    onClick={() => onTab(item.id)}
   ><Icon className="size-4 shrink-0" aria-hidden="true" /><span className="@max-[22rem]:hidden">{item.label}</span></Button>
  ))}
 </div>
}

/**
 * The cyber-ui <Field> is a label wrapper with an implicit association; these
 * settings fields need explicit for/id plus hint and error ids so the control's
 * `aria-describedby` can point at the hint and only at the error while it is
 * shown. Same type ramp and spacing as Field, so the panel keeps its look.
 */
function SettingsField({ id, label, hint, hintID, error, errorID, children }: {
 id: string
 label: ReactNode
 hint?: ReactNode
 hintID?: string
 error?: ReactNode
 errorID?: string
 children: ReactNode
}) {
 return <div className="block space-y-1.5">
  <label htmlFor={id} className="block text-ui font-medium text-ink-2">{label}</label>
  {children}
  {error ? (
   <span id={errorID} className="flex items-start gap-1 text-[11px] leading-4 text-destructive">
    <TriangleAlert aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
    <span>{error}</span>
   </span>
  ) : hint ? <span id={hintID} className="block text-[11px] leading-4 text-ink-3">{hint}</span> : null}
 </div>
}

/**
 * 扩展工具: the scan node's product sections (MCP servers, Tavily search keys).
 *
 * They are edited as JSON because the harness shape is nested (command/url,
 * args, env, headers, timeouts) and a row editor would still serialise it. The
 * secret semantics are the server's: env/header values read back as "***" and a
 * save keeps the stored value; a typed Tavily key is write-only (only has_key /
 * count are ever returned). Product sections are read when the scan starts, so
 * a changed save says "needs restart" instead of claiming it is already live.
 */
export function ExtensionsPanel({ settings }: { settings: AsyncState<SettingsView> }) {
 const data = settings.data
 const baseline = useRef<string>()
 const [draft,setDraft] = useState('')
 const [touched,setTouched] = useState(false)
 const [searchKey,setSearchKey] = useState('')
 const [revealKey,setRevealKey] = useState(false)
 const [clearKey,setClearKey] = useState(false)
 const [busy,setBusy] = useState(false)
 const [error,setError] = useState('')
 const [warnings,setWarnings] = useState<string[]>([])
 const [apply,setApply] = useState<{tone:'success'|'warning'|'info';text:string}|null>(null)
 const lock = useRef(false)
 const uid = useId()
 const jsonID = `${uid}-mcp`
 const jsonHintID = `${uid}-mcp-hint`
 const jsonErrorID = `${uid}-mcp-error`
 const keyID = `${uid}-tavily`
 const keyHintID = `${uid}-tavily-hint`
 // Stored (masked) count, not the draft's: it reports what the scan will load.
 const mcpCount = Object.keys(data?.mcp_servers ?? {}).length
 useEffect(()=>{
  if(!data) return
  const next = mcpServersDraftText(data.mcp_servers)
  const old = baseline.current
  baseline.current = next
  setDraft(current => (old === undefined || current === old) ? next : current)
 },[data])
 const dirty = !!data && (touched || (baseline.current !== undefined && draft !== baseline.current) || searchKey.trim() !== '' || clearKey)
 useEffect(()=>{if(!dirty)return; const prevent=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''}; window.addEventListener('beforeunload',prevent); return()=>window.removeEventListener('beforeunload',prevent)},[dirty])
 async function save(){
  if(lock.current || !data || !dirty) return
  const parsed = parseMCPServersDraft(draft)
  setWarnings(parsed.warnings)
  if(parsed.error || parsed.value == null){
   setError(parsed.error ?? 'MCP 服务器配置无效')
   setApply(null)
   return
  }
  lock.current=true;setBusy(true);setError('');setApply(null)
  try{
   // Only this save's own fields are sent; the server keeps the model fields
   // a request leaves out.
   const body: Partial<SettingsView> = { mcp_servers: parsed.value }
   if(searchKey.trim()) body.search_tavily_key = searchKey.trim()
   if(clearKey) body.clear_search_key = true
   const next = await api.saveSettings(body)
   settings.setData(next)
   baseline.current = mcpServersDraftText(next.mcp_servers)
   setDraft(baseline.current)
   setTouched(false); setSearchKey(''); setClearKey(false)
   setApply(settingsApplyNotice(next))
  }catch(e){setError(e instanceof Error?e.message:String(e))}finally{lock.current=false;setBusy(false)}
 }
 return <Panel title="扩展工具" extra={<Badge variant="outline" size="sm">实例级</Badge>} bodyClassName="@container space-y-4">
  <p className="text-body text-ink-2">
   配置 scan 节点上的 MCP 服务器和 Tavily 搜索。节点启动时读取配置，保存后会提示是否需要重启。
  </p>
  {/* Visibility model: MCP is a process-level command registry on the scan
      node. It is not a per-role switch, so the commander and executor sessions
      on the same node see the same servers. */}
  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-hairline bg-surface-2/30 px-3 py-2 text-caption text-ink-3">
   <Badge size="sm" variant={mcpCount > 0 ? 'success' : 'muted'}>
    {mcpCount > 0 ? `已配置 ${mcpCount} 个 MCP 服务器` : 'MCP 未启用'}
   </Badge>
   <span className="min-w-0 basis-60 grow">
    同一 scan 节点上的指挥官和执行者共享这些服务器。
   </span>
  </div>
  {data?.product_error && <Callout tone="destructive">已保存的产品配置无法解析：<span className="zrcin-break">{data.product_error}</span></Callout>}
  {settings.error && <Callout tone="destructive">读取设置失败：{settings.error}</Callout>}
  <form noValidate onSubmit={(event) => { event.preventDefault(); void save() }} className="space-y-4">
   <fieldset disabled={busy||settings.loading||!data} className="space-y-4">
    <div className="block space-y-1.5">
     <label htmlFor={jsonID} className="block text-[12px] font-medium leading-4 text-ink-2">MCP 服务器（JSON）</label>
     <Textarea
      id={jsonID}
      aria-label="MCP 服务器 JSON"
      aria-describedby={[jsonHintID, error ? jsonErrorID : ''].filter(Boolean).join(' ')}
      aria-invalid={error ? true : undefined}
      data-user-invalid={error ? 'true' : undefined}
      rows={8}
      spellCheck={false}
      autoComplete="off"
      className="font-mono text-caption"
      value={draft}
      onChange={(e) => { setDraft(e.target.value); setTouched(true); setError('') }}
      placeholder={'{\n  "playwright": {\n    "command": "npx",\n    "args": ["-y", "@playwright/mcp"],\n    "env": { "TOKEN": "***" }\n  }\n}'}
     />
     {error ? (
      <span id={jsonErrorID} className="flex items-start gap-1 text-[11px] leading-4 text-destructive">
       <TriangleAlert aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
       <span className="zrcin-break">{error}</span>
      </span>
     ) : (
      <span id={jsonHintID} className="block text-[11px] leading-4 text-ink-3">
       别名可用字母、数字、- 和 _。每个服务器填写 command 或 url 中的一项。留空或填写 {'{}'} 会清空配置，保留 *** 会沿用已保存的密钥。
      </span>
     )}
    </div>
    {warnings.length > 0 && (
     <Callout tone="warning">
      <ul role="list" className="space-y-0.5">
       {warnings.map((warning) => <li key={warning} className="zrcin-break">{warning}</li>)}
      </ul>
     </Callout>
    )}
    <div className="block space-y-1.5">
     <label htmlFor={keyID} className="block text-[12px] font-medium leading-4 text-ink-2">Tavily 搜索 Key</label>
     <div className="flex flex-wrap gap-1.5">
      <div className="flex min-w-0 flex-1 gap-1.5">
       <Input
        id={keyID}
        aria-label="Tavily 搜索 Key"
        aria-describedby={keyHintID}
        type={revealKey ? 'text' : 'password'}
        autoComplete="new-password"
        spellCheck={false}
        autoCapitalize="none"
        enterKeyHint="next"
        value={searchKey}
        onChange={(e) => { setSearchKey(e.target.value); if (e.target.value) setClearKey(false) }}
        placeholder={data?.search_has_key ? '留空保留已保存的 key' : '填写 Tavily key（多个用逗号分隔）'}
        className="min-w-0 flex-1"
       />
       <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        aria-pressed={revealKey}
        aria-label={revealKey ? '隐藏 Tavily Key' : '显示新输入的 Tavily Key'}
        title={revealKey ? '隐藏 Tavily Key' : '显示新输入的 Tavily Key'}
        onClick={() => setRevealKey((current) => !current)}
       >
        {revealKey ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
       </Button>
      </div>
      <Button
       type="button"
       size="sm"
       variant={clearKey ? 'destructive' : 'outline'}
       disabled={!data?.search_has_key}
       aria-pressed={clearKey}
       onClick={() => { setClearKey((current) => !current); setSearchKey('') }}
      >
       <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> {clearKey ? '取消清除' : '清除已保存 Key'}
      </Button>
     </div>
     <span id={keyHintID} className="block text-[11px] leading-4 text-ink-3">
      {clearKey ? '保存后会清除 Tavily Key。' : `${searchKeyStatus(data ?? { search_has_key: false })}。留空会保留当前密钥。`}
     </span>
    </div>
   </fieldset>
   <button type="submit" tabIndex={-1} aria-hidden="true" className="hidden" />
  </form>
  <div aria-live="polite" className="space-y-2">
   {apply && <Callout tone={apply.tone}>{apply.text}</Callout>}
   {error && <Callout tone="destructive">{error}</Callout>}
  </div>
  <div className="zrcin-settings-actions flex flex-wrap items-center gap-2">
   <Button onClick={() => void save()} disabled={busy||!data||!dirty}>
    {busy && <Spinner size="sm" />} 保存扩展工具
   </Button>
   <Button type="button" variant="outline" onClick={() => settings.reload()} disabled={busy||settings.refreshing}>
    刷新配置
   </Button>
  </div>
 </Panel>
}

/**
 * 流量捕获：the scan node's capture-directory retention cap.
 *
 * One number for the whole node — the capture directory is shared by every
 * project on that machine, so this is not a per-project body quota and 4zrcin
 * keeps no project-level copy of capture bodies. The wire field is bytes
 * (`traffic_body_retention_bytes`); the operator edits MiB. 0/absent means the
 * generated default applies and is shown as "默认 2 GiB（未显式设置）", never 0.
 * The runtime yaml is read when the scan starts, so a changed value needs the
 * scan node restart the save response reports.
 */
export function TrafficRetentionPanel({ settings }: { settings: AsyncState<SettingsView> }) {
 const data = settings.data
 const [draft,setDraft] = useState('')
 const [busy,setBusy] = useState(false)
 const [error,setError] = useState('')
 const [fieldError,setFieldError] = useState('')
 const [apply,setApply] = useState<{tone:'success'|'warning'|'info';text:string}|null>(null)
 const baseline = useRef<string>()
 const lock = useRef(false)
 const uid = useId()
 const inputID = `${uid}-retention`
 const hintID = `${uid}-retention-hint`
 const errorID = `${uid}-retention-error`
 const inputRef = useRef<HTMLInputElement>(null)
 useEffect(()=>{
  if(!data) return
  const next = retentionDraft(data.traffic_body_retention_bytes)
  const old = baseline.current
  baseline.current = next
  setDraft(current => (old === undefined || current === old) ? next : current)
 },[data])
 const dirty = !!data && baseline.current !== undefined && draft !== baseline.current
 async function save(){
  if(lock.current || !data || !dirty) return
  const problem = retentionProblem(draft)
  if(problem){
   setFieldError(problem); setError(''); setApply(null)
   inputRef.current?.focus()
   return
  }
  lock.current=true;setBusy(true);setError('');setFieldError('');setApply(null)
  try{
   // Only the retention field is sent; the server keeps the model fields a
   // request leaves out.
   const next = await api.saveSettings({
    traffic_body_retention_bytes: retentionBytesFromDraft(draft),
   })
   settings.setData(next)
   baseline.current = retentionDraft(next.traffic_body_retention_bytes)
   setDraft(baseline.current)
   setApply(settingsApplyNotice(next))
  }catch(e){setError(e instanceof Error?e.message:String(e))}finally{lock.current=false;setBusy(false)}
 }
 const storedBytes = data?.traffic_body_retention_bytes
 return <Panel
  title="捕获保留上限"
  extra={<Badge variant="outline" size="sm">scan 节点 · 所有项目共享</Badge>}
  bodyClassName="@container space-y-3"
  data-testid="traffic-retention"
 >
  <p className="text-body text-ink-2">
   设置 scan 节点 <code className="rounded bg-surface-2 px-1 font-mono text-caption">.http</code> 捕获目录的总容量。该节点上的项目共享这个上限。
  </p>
  <form noValidate onSubmit={(event) => { event.preventDefault(); void save() }} className="grid min-w-0 gap-3 @md:grid-cols-[minmax(0,280px)_auto] @md:items-start">
   <div className="block space-y-1.5">
    <label htmlFor={inputID} className="block text-ui font-medium text-ink-2">捕获保留上限（MiB）</label>
    <div className="flex items-center gap-1.5">
     <Input
      id={inputID}
      ref={inputRef}
      aria-label="捕获保留上限（MiB）"
      aria-describedby={[hintID, fieldError ? errorID : ''].filter(Boolean).join(' ')}
      aria-invalid={fieldError ? true : undefined}
      data-user-invalid={fieldError ? 'true' : undefined}
      type="number"
      min={TRAFFIC_RETENTION_MIN_MIB}
      max={TRAFFIC_RETENTION_MAX_MIB}
      step={1}
      inputMode="numeric"
      enterKeyHint="done"
      value={draft}
      onChange={(e) => { setDraft(e.target.value); setFieldError('') }}
      placeholder="2048"
      disabled={busy || settings.loading || !data}
      className="min-w-0 flex-1"
     />
     <span className="shrink-0 text-[11px] text-ink-3">MiB</span>
     <span className="zrcin-nums shrink-0 font-mono text-[11px] text-ink-3">{retentionStatusText(storedBytes)}</span>
    </div>
    {fieldError ? (
     <span id={errorID} className="flex items-start gap-1 text-[11px] leading-4 text-destructive">
      <TriangleAlert aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
      <span>{fieldError}</span>
     </span>
    ) : (
     <span id={hintID} className="block text-[11px] leading-4 text-ink-3">
      范围为 {TRAFFIC_RETENTION_MIN_MIB}–1,048,576 MiB。留空恢复默认值（2 GiB）。
     </span>
    )}
   </div>
   <div className="flex flex-wrap items-center gap-2 @md:pt-[26px]">
    <Button
     type="button"
     onClick={() => void save()}
     disabled={busy || !data || !dirty}
     aria-busy={busy}
     aria-label="保存捕获保留上限"
    >
     {busy && <Spinner size="sm" className="h-3.5 w-3.5" />}
     {busy ? '保存中…' : '保存保留上限'}
    </Button>
   </div>
  </form>
  <p className="text-[11px] leading-relaxed text-ink-3">
   保存后需重启 scan 节点生效。单条正文默认上限 8 MiB，可通过 <code className="rounded bg-surface-2 px-1 font-mono text-[11px]">traffic.body_max_bytes</code> 调整。
  </p>
  <div aria-live="polite" className="space-y-2">
   {apply && <Callout tone={apply.tone}>{apply.text}</Callout>}
   {error && <Callout tone="destructive">{error}</Callout>}
   {settings.error && <Callout tone="warning">读取设置失败：{settings.error}</Callout>}
  </div>
 </Panel>
}

/** 保留模型请求原件（agent.capture_provider_frames）：默认关；在线生效，
 *  所有节点（含远程）生效。原件是逐字节的请求/响应帧——敏感、占空间，两句
 *  话照实说，不做自动轮询也不代操作员决定。 */
export function CaptureFramesPanel({ settings }: { settings: AsyncState<SettingsView> }) {
 const [busy, setBusy] = useState(false)
 const [error, setError] = useState('')
 const [notice, setNotice] = useState('')
 const on = settings.data?.capture_provider_frames === true

 async function toggle(next: boolean) {
  if (busy) return
  setBusy(true); setError(''); setNotice('')
  try {
   const saved = await api.saveSettings({ capture_provider_frames_write: next })
   settings.setData(saved)
   const applied = saved.requires_restart ? '需重启本机宿主后生效。' : saved.applied === 'online' ? '已在线应用，所有节点生效。' : saved.applied === 'restart' ? '本机宿主重启中，就绪后生效。' : '已保存。'
   setNotice(next ? `已打开。${applied}` : `已关闭。${applied}`)
  } catch (e) {
   setError(`保存失败：${e instanceof Error ? e.message : String(e)}`)
  } finally {
   setBusy(false)
  }
 }

 return (
  <Panel
   title="保留模型请求原件"
   extra={<Badge variant="outline" size="sm">agent.capture_provider_frames</Badge>}
   bodyClassName="space-y-3"
  >
   <div className="flex items-center gap-3 rounded-lg border border-hairline bg-surface-2/40 p-3">
    <Switch
     id="capture-frames"
     checked={on}
     disabled={busy || settings.loading}
     onCheckedChange={(next) => void toggle(next)}
    />
    <label htmlFor="capture-frames" className="min-w-0 flex-1 cursor-pointer text-ui text-ink-2">
     <span className="block font-medium text-ink">{settings.loading ? '读取中…' : on ? '开启' : '关闭（默认）'}</span>
    </label>
   </div>
   <p className="text-caption text-ink-3">
    原件是逐字节的模型请求与响应，可能含敏感内容，且每轮约几十 KB 起、随会话增长。
   </p>
   <div aria-live="polite" className="space-y-2">
    {notice && <Callout tone="success">{notice}</Callout>}
    {error && <Callout tone="destructive">{error}</Callout>}
    {settings.error && <Callout tone="warning">读取设置失败：{settings.error}</Callout>}
   </div>
  </Panel>
 )
}

/** 测绘源凭据卡（recon + gateway 来源实例）：hunter/tavily 密钥 + 引擎声明的
 *  其余来源 + 源代理 + 单次限额。来源名单来自引擎（settings.recon.sources），
 *  前端不持有名单。scan 启动时读取，保存需重启本机宿主（响应如实转述）。
 *  密钥只写不读；代理读回打码，掩码回传沿用已存凭据。「配好了没有」的可观测
 *  信号是节点启动行与自检——「测试连接」调节点自检接口（一次出网动作，无
 *  自动轮询），只显示引擎自检里测绘那一族行的原文，外壳不另写一套测试。 */
const RECON_CHECK_NAMES = new Set(['recon', 'hunter', 'fofa', 'tavily'])

export function ReconCard({ settings }: { settings: AsyncState<SettingsView> }) {
 const data = settings.data
 const view = data?.recon
 const [hunterKey,setHunterKey] = useState('')
 const [clearHunter,setClearHunter] = useState(false)
 const [tavilyKey,setTavilyKey] = useState('')
 const [clearTavily,setClearTavily] = useState(false)
 const [sourceKeys,setSourceKeys] = useState<Record<string,string>>({})
 const [sourceClears,setSourceClears] = useState<Record<string,boolean>>({})
 const [revealKeys,setRevealKeys] = useState(false)
 const [proxy,setProxy] = useState('')
 const [proxyTouched,setProxyTouched] = useState(false)
 const [limit,setLimit] = useState('')
 const [clearLimit,setClearLimit] = useState(false)
 const [busy,setBusy] = useState(false)
 const [error,setError] = useState('')
 const [notice,setNotice] = useState<{tone:'success'|'warning'|'info';text:string}|null>(null)
 const [test,setTest] = useState<{busy:boolean; report?:NodeDoctorReport; error?:string}>({busy:false})
 useEffect(()=>{
  if(!data || proxyTouched) return
  setProxy(data.recon?.proxy ?? '')
 },[data, proxyTouched])
 useEffect(()=>{
  if(!data) return
  setLimit(data.recon?.limit != null ? String(data.recon.limit) : '')
  setClearLimit(false)
  setSourceKeys({})
  setSourceClears({})
 },[data])
 const limitDraft = limit.trim() === '' ? null : Number(limit)
 const limitValid = limit.trim() === '' || (Number.isInteger(limitDraft) && (limitDraft as number) >= 0)
 const limitChanged = clearLimit || (limitValid && limitDraft !== (view?.limit ?? null))
 const sourceDirty = Object.keys(sourceKeys).some(n => sourceKeys[n].trim() !== '') ||
  Object.keys(sourceClears).some(n => sourceClears[n])
 const dirty = !!data && (
  hunterKey.trim() !== '' || clearHunter || tavilyKey.trim() !== '' || clearTavily ||
  sourceDirty ||
  (proxyTouched && proxy.trim() !== (view?.proxy ?? '')) ||
  limitChanged
 )
 const configuredCount = (view?.hunter_key_set?1:0) + (view?.tavily_key_set?1:0) +
  (view?.sources ?? []).filter(s => s.key_set).length
 const uid = useId()

 async function save(){
  if(busy || !data || !dirty || !limitValid) return
  setBusy(true); setError(''); setNotice(null)
  try{
   const write: NonNullable<SettingsView['recon_write']> = {}
   if(clearHunter) write.clear_hunter_key = true
   else if(hunterKey.trim()) write.hunter_api_key = hunterKey.trim()
   if(clearTavily) write.clear_tavily_key = true
   else if(tavilyKey.trim()) write.tavily_key = tavilyKey.trim()
   if(sourceDirty){
    const sources: NonNullable<NonNullable<SettingsView['recon_write']>['sources']> = {}
    // 清除按钮会把该来源的输入同步置空，所以 entry 全覆盖：清除态与填了新值的
    // 来源都从这里出。
    for(const [name, value] of Object.entries(sourceKeys)){
     if(sourceClears[name]) sources[name] = { clear: true }
     else if(value.trim()) sources[name] = { key: value.trim() }
    }
    if(Object.keys(sources).length > 0) write.sources = sources
   }
   if(proxyTouched && proxy.trim() !== (view?.proxy ?? '')) write.proxy = proxy.trim()
   if(clearLimit) write.clear_limit = true
   else if(limitValid && limitDraft !== null && limitDraft !== (view?.limit ?? null)) write.limit = limitDraft
   const saved = await api.saveSettings({ recon_write: write })
   settings.setData(saved)
   setHunterKey(''); setClearHunter(false); setTavilyKey(''); setClearTavily(false)
   setSourceKeys({}); setSourceClears({})
   setProxyTouched(false); setProxy(saved.recon?.proxy ?? '')
   setLimit(saved.recon?.limit != null ? String(saved.recon.limit) : ''); setClearLimit(false)
   setNotice(settingsApplyNotice(saved))
  }catch(e){setError(e instanceof Error?e.message:String(e))}finally{setBusy(false)}
 }

 async function runTest(){
  if(test.busy) return
  setTest({busy:true}); setError('')
  try{
   const report = await api.nodeDoctor()
   setTest({busy:false, report})
  }catch(e){setTest({busy:false, error:e instanceof Error?e.message:String(e)})}
 }

 const testRows = test.report?.state === 'ok' ? (test.report.doctor ?? []).filter(row => RECON_CHECK_NAMES.has(row.name)) : []
 const keyField = (id: string, label: string, value: string, onValue: (v: string) => void, clear: boolean, onClear: (next: boolean) => void, hasStored: boolean | undefined, savedLabel: string) => (
  <div className="block space-y-1.5">
   <label htmlFor={id} className="block text-[12px] font-medium leading-4 text-ink-2">{label}</label>
   <div className="flex flex-wrap gap-1.5">
    <div className="flex min-w-0 flex-1 gap-1.5">
     <Input
      id={id}
      aria-label={label}
      type={revealKeys ? 'text' : 'password'}
      autoComplete="new-password"
      spellCheck={false}
      autoCapitalize="none"
      value={value}
      onChange={(e) => { onValue(e.target.value); if (e.target.value) onClear(false) }}
      placeholder={hasStored ? '留空保留已保存的 key' : `填写 ${savedLabel}`}
      className="min-w-0 flex-1"
     />
     <Button
      type="button"
      size="icon-sm"
      variant="ghost"
      aria-pressed={revealKeys}
      aria-label={revealKeys ? '隐藏新输入的密钥' : '显示新输入的密钥'}
      title={revealKeys ? '隐藏新输入的密钥' : '显示新输入的密钥'}
      onClick={() => setRevealKeys((current) => !current)}
     >
      {revealKeys ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
     </Button>
    </div>
    <Button
     type="button"
     size="sm"
     variant={clear ? 'destructive' : 'outline'}
     disabled={!hasStored}
     aria-pressed={clear}
     onClick={() => { onClear(!clear); onValue('') }}
    >
     <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> {clear ? '取消清除' : '清除'}
    </Button>
   </div>
  </div>
 )

 return (
  <Panel
   title="测绘源"
   extra={<Badge variant="outline" size="sm">recon</Badge>}
   bodyClassName="space-y-3"
  >
   <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
    {/* Unconfigured, the engine's status sentence starts with「未配置：」and
        says what to do — a bare badge would repeat the word. With sources,
        the badge carries the count and the sentence the list. */}
    {configuredCount > 0 && (
     <Badge size="sm" variant="success">已配置 {configuredCount} 个来源</Badge>
    )}
    {view?.source && <span className="text-caption text-ink-3">{view.source}</span>}
   </div>
   <p className="text-caption text-ink-3">
    passive 测绘在模型回合的 bash 里可用，命令菜单不出现；配置在 scan 启动时读取，保存后需重启本机宿主。
   </p>
   {data?.recon_error && <Callout tone="destructive">已存的 recon 段引擎不接受：<span className="zrcin-break">{data.recon_error}</span></Callout>}
   <div className="space-y-3">
    {keyField(`${uid}-hunter`, 'Hunter API Key', hunterKey, setHunterKey, clearHunter, setClearHunter, view?.hunter_key_set, 'Hunter key（64 位十六进制）')}
    {keyField(`${uid}-tavily`, 'Tavily Key', tavilyKey, setTavilyKey, clearTavily, setClearTavily, view?.tavily_key_set, 'Tavily key')}
    {(view?.sources?.length ?? 0) > 0 && (
     <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
      {(view?.sources ?? []).map(source => {
       const clearing = !!sourceClears[source.name]
       return (
        <div key={source.name} className="flex items-center gap-1.5">
         <label htmlFor={`${uid}-src-${source.name}`} className="w-24 shrink-0 truncate font-mono text-[11px] leading-4 text-ink-2">{source.name}</label>
         <Input
          id={`${uid}-src-${source.name}`}
          aria-label={`${source.name} key`}
          type={revealKeys ? 'text' : 'password'}
          autoComplete="new-password"
          spellCheck={false}
          autoCapitalize="none"
          value={clearing ? '' : (sourceKeys[source.name] ?? '')}
          onChange={(e) => { setSourceKeys(c => ({ ...c, [source.name]: e.target.value })); if (e.target.value) setSourceClears(c => ({ ...c, [source.name]: false })) }}
          placeholder={source.key_set ? '留空保留已保存的 key' : `填写 ${source.name} key`}
          className="h-8 min-w-0 flex-1 font-mono text-caption"
         />
         <Button
          type="button"
          size="icon-sm"
          variant={clearing ? 'destructive' : 'ghost'}
          disabled={!source.key_set && !clearing}
          aria-pressed={clearing}
          aria-label={clearing ? `取消清除 ${source.name} key` : `清除 ${source.name} key`}
          title={clearing ? `取消清除 ${source.name} key` : `清除 ${source.name} key`}
          onClick={() => { setSourceClears(c => ({ ...c, [source.name]: !clearing })); setSourceKeys(c => ({ ...c, [source.name]: '' })) }}
         >
          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
         </Button>
        </div>
       )
      })}
     </div>
    )}
    <div className="block space-y-1.5">
     <label htmlFor={`${uid}-proxy`} className="block text-[12px] font-medium leading-4 text-ink-2">测绘出网代理（可选）</label>
     <Input
      id={`${uid}-proxy`}
      aria-label="测绘出网代理"
      autoComplete="off"
      spellCheck={false}
      value={proxy}
      onChange={(e) => { setProxy(e.target.value); setProxyTouched(true) }}
      placeholder="socks5://host:port；留空保持不变，清空 = 直连"
      className="font-mono text-caption"
     />
     <span className="block text-[11px] leading-4 text-ink-3">已存凭据按 *** 显示；保存回 *** 沿用已存凭据。</span>
    </div>
    <div className="block space-y-1.5">
     <label htmlFor={`${uid}-limit`} className="block text-[12px] font-medium leading-4 text-ink-2">单次查询限额（可选）</label>
     <div className="flex flex-wrap gap-1.5">
      <Input
       id={`${uid}-limit`}
       aria-label="单次查询限额"
       type="number"
       min={0}
       value={clearLimit ? '' : limit}
       onChange={(e) => { setLimit(e.target.value); setClearLimit(false) }}
       placeholder="0 = 不限量"
       className={`w-32 ${limitValid ? '' : 'border-destructive'}`}
      />
      {view?.limit != null && (
       <Button
        type="button"
        size="sm"
        variant={clearLimit ? 'destructive' : 'outline'}
        aria-pressed={clearLimit}
        onClick={() => { setClearLimit((current)=>!current); setLimit('') }}
       >
        {clearLimit ? '取消清除' : '清除限额'}
       </Button>
      )}
     </div>
     {!limitValid && <span className="block text-[11px] leading-4 text-destructive">限额是非负整数。</span>}
    </div>
   </div>
   <div aria-live="polite" className="space-y-2">
    {notice && <Callout tone={notice.tone}>{notice.text}</Callout>}
    {error && <Callout tone="destructive">{error}</Callout>}
    {settings.error && <Callout tone="warning">读取设置失败：{settings.error}</Callout>}
   </div>
   <div className="zrcin-settings-actions flex flex-wrap items-center gap-2">
    <Button onClick={() => void save()} disabled={busy || !data || !dirty || !limitValid}>
     {busy && <Spinner size="sm" />} 保存测绘源
    </Button>
    <Button type="button" variant="outline" onClick={() => void runTest()} disabled={test.busy || busy || !data}>
     {test.busy && <Spinner size="sm" />} 测试连接
    </Button>
    <Button type="button" variant="outline" onClick={() => settings.reload()} disabled={busy || settings.refreshing}>
     刷新配置
    </Button>
   </div>
   <p className="text-caption text-ink-3">
    测试连接是一次出网动作（doctor --online 拿真凭据测模型与配了密钥的测绘源），不做自动轮询。
   </p>
   {test.error && <Callout tone="destructive">自检请求失败：{test.error}</Callout>}
   {test.report && test.report.state !== 'ok' && (
    <Callout tone={test.report.state === 'unavailable' ? 'warning' : 'destructive'}>
     自检{test.report.state === 'unavailable' ? '没跑起来' : '失败'}：<span className="zrcin-break">{test.report.error || test.report.doctor_error || ''}</span>
    </Callout>
   )}
   {test.report && test.report.state === 'ok' && (
    testRows.length === 0
     ? <Callout tone="info">自检里没有测绘相关的行：未配置来源时引擎不产生对应检查。</Callout>
     : <div className="space-y-1">
        {testRows.map(row => (
         <div key={row.name} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption">
          <Badge size="sm" variant={row.ok ? 'success' : 'destructive'}>{row.ok ? '通过' : '失败'}</Badge>
          <span className="font-mono">{row.name}</span>
          <span className="min-w-0 basis-40 grow text-ink-3"><span className="zrcin-break">{row.message}</span></span>
         </div>
        ))}
       </div>
   )}
  </Panel>
 )
}

/** 扫描器内建复核（scan.verify）的三态卡：跟随引擎默认（配置了模型即开）、
 *  显式开、显式关。scan 启动时读取，保存需要重启本机宿主——响应的
 *  requires_restart/restart_reason 如实转述，不以「已应用」掩盖。 */
export function ScanVerifyCard({ settings }: { settings: AsyncState<SettingsView> }) {
 const [busy, setBusy] = useState(false)
 const [error, setError] = useState('')
 const [notice, setNotice] = useState('')
 const view = settings.data?.scan_verify
 const known = view !== undefined

 async function save(mode: 'on' | 'off' | 'default') {
  if (busy || !known) return
  setBusy(true); setError(''); setNotice('')
  try {
   const saved = await api.saveSettings({ scan_verify_write: { mode } })
   settings.setData(saved)
   const restart = saved.requires_restart
    ? `需重启本机宿主后生效：${saved.restart_reason || 'scan 启动时读取'}`
    : saved.applied === 'online' ? '已在线应用。' : saved.applied === 'restart' ? '本机宿主重启中，就绪后生效。' : '已保存。'
   setNotice(mode === 'default' ? `已清除显式设置，回到跟随引擎默认。${restart}` : `已保存：显式${mode === 'on' ? '开启' : '关闭'}。${restart}`)
  } catch (e) {
   setError(`保存失败：${e instanceof Error ? e.message : String(e)}`)
  } finally {
   setBusy(false)
  }
 }

 return (
  <Panel
   title="扫描器内建复核"
   extra={<Badge variant="outline" size="sm">scan.verify</Badge>}
   bodyClassName="space-y-3"
  >
   <div className="flex flex-wrap items-center gap-3">
    <Select
     value={known ? (view?.mode === 'on' || view?.mode === 'off' ? view.mode : 'default') : '__loading__'}
     onValueChange={(v) => { if (v !== '__loading__') void save(v as 'on' | 'off' | 'default') }}
     disabled={busy || !known || settings.loading}
    >
     <SelectTrigger className="h-8 w-56" aria-label="扫描器内建复核">
      <span>{known ? (view?.mode === 'on' ? '显式开启' : view?.mode === 'off' ? '显式关闭' : '跟随引擎默认') : '读取中…'}</span>
     </SelectTrigger>
     <SelectContent>
      <SelectItem value="default">跟随引擎默认（配置了模型即开）</SelectItem>
      <SelectItem value="on">显式开启</SelectItem>
      <SelectItem value="off">显式关闭</SelectItem>
     </SelectContent>
    </Select>
    {known && view?.source && <span className="text-caption text-ink-3">{view.source}</span>}
   </div>
   {known && view?.raw && <Callout tone="warning">{view.raw && `存储值不是 on/off：${view.raw}。引擎会在 scan 启动时拒绝它。`}</Callout>}
   <div aria-live="polite" className="space-y-2">
    {notice && <Callout tone="success">{notice}</Callout>}
    {error && <Callout tone="destructive">{error}</Callout>}
    {settings.error && <Callout tone="warning">读取设置失败：{settings.error}</Callout>}
   </div>
  </Panel>
 )
}

/**
 * The instance default for reviews. It shares the runtime-settings endpoint with
 * the auxiliary gate: an omitted field keeps its stored value, so saving one panel
 * never overwrites the other. `--no-verify` only seeds the initial value; once
 * this is saved the file wins. Per-project overrides still take precedence — this
 * panel decides what new, reopened and inheriting projects do, never what an
 * explicitly pinned project does. The default is read when a project attaches, so
 * a running project keeps the switch it started with and is changed on its card.
 */
export function ReviewDefaultPanel({ runtime }: { runtime: AsyncState<RuntimeSettings> }) {
 const [busy, setBusy] = useState(false)
 const [error, setError] = useState('')
 const [notice, setNotice] = useState('')
 const value = runtime.data?.reviews_disabled
 const known = value !== undefined
 const on = value === false

 async function toggle(next: boolean) {
  if (busy || !known) return
  setBusy(true); setError(''); setNotice('')
  try {
   const saved = await api.saveRuntimeSettings({ reviews_disabled: !next })
   runtime.setData(saved)
   setNotice(next ? '已保存，默认开启复核。' : '已保存，默认关闭复核。')
  } catch (e) {
   setError(`保存失败：${e instanceof Error ? e.message : String(e)}`)
  } finally {
   setBusy(false)
  }
 }

 return (
  <Panel
   title="复核默认值"
   extra={<Badge variant="outline" size="sm">实例级</Badge>}
   bodyClassName="space-y-3"
  >
   <div className="flex items-center gap-3 rounded-lg border border-hairline bg-surface-2/40 p-3">
    <Switch
     id="review-default"
     checked={on}
     disabled={busy || !known || runtime.loading}
     onCheckedChange={(next) => void toggle(next)}
    />
    <label htmlFor="review-default" className="min-w-0 flex-1 cursor-pointer text-ui text-ink-2">
     <span className="block font-medium text-ink">
      新项目的复核默认值：{known ? (on ? '开启' : '关闭') : '读取中…'}
     </span>
    </label>
   </div>
   <p className="text-caption text-ink-3">
    跟随实例的项目在启动时读取默认值。要立即调整运行中项目的复核，请在「项目设置」中操作。
   </p>
   <div aria-live="polite" className="space-y-2">
    {notice && <Callout tone="success">{notice}</Callout>}
    {error && <Callout tone="destructive">{error}</Callout>}
    {runtime.error && <Callout tone="warning">读取运行时设置失败：{runtime.error}</Callout>}
   </div>
  </Panel>
 )
}

/**
 * 账号与安全: the operator's self-service account card. Two independent forms
 * — rename and re-password — each closed by the current password, which is
 * what stops a borrowed-but-active session from rewriting the account. The
 * server re-issues the session on success, so the login survives both changes.
 * There is one account per instance and no reset flow, which is why the
 * password form asks for the new password twice.
 */
function AccountPanel() {
 const uid = useId()
 const id = (name: string) => `${uid}-${name}`
 // Rename form state.
 const [newName,setNewName] = useState('')
 const [renamePass,setRenamePass] = useState('')
 const [renameBusy,setRenameBusy] = useState(false)
 const [renameError,setRenameError] = useState('')
 const [renameNotice,setRenameNotice] = useState('')
 // Password form state.
 const [currentPass,setCurrentPass] = useState('')
 const [nextPass,setNextPass] = useState('')
 const [confirmPass,setConfirmPass] = useState('')
 const [passBusy,setPassBusy] = useState(false)
 const [passError,setPassError] = useState('')
 const [passNotice,setPassNotice] = useState('')

 const usernameProblem = (value:string) =>
  USERNAME_RULE.test(value) ? '' : '用户名需为 3–32 位字母、数字、下划线或连字符。'
 const passwordProblem = (value:string) => {
  if (value.length < 8) return '密码至少 8 位。'
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return '密码需同时包含字母和数字。'
  return ''
 }

 async function rename(event: FormEvent) {
  event.preventDefault()
  if (renameBusy) return
  const problem = usernameProblem(newName.trim())
  if (problem) { setRenameError(problem); setRenameNotice(''); return }
  if (!renamePass) { setRenameError('请输入当前密码以确认身份。'); setRenameNotice(''); return }
  setRenameBusy(true); setRenameError(''); setRenameNotice('')
  try {
   await api.updateAccount({ currentPassword: renamePass, username: newName.trim() })
   setRenameNotice(`用户名已改为 ${newName.trim()}，后续登录请使用新用户名。`)
   setNewName(''); setRenamePass('')
  } catch (e) {
   setRenameError(e instanceof Error ? e.message : String(e))
  } finally {
   setRenameBusy(false)
  }
 }

 async function changePassword(event: FormEvent) {
  event.preventDefault()
  if (passBusy) return
  const problem = passwordProblem(nextPass)
  if (problem) { setPassError(problem); setPassNotice(''); return }
  if (nextPass !== confirmPass) { setPassError('两次输入的新密码不一致。'); setPassNotice(''); return }
  if (!currentPass) { setPassError('请输入当前密码以确认身份。'); setPassNotice(''); return }
  setPassBusy(true); setPassError(''); setPassNotice('')
  try {
   await api.updateAccount({ currentPassword: currentPass, newPassword: nextPass })
   setPassNotice('密码已更新，当前会话仍然有效；下次登录请使用新密码。')
   setCurrentPass(''); setNextPass(''); setConfirmPass('')
  } catch (e) {
   setPassError(e instanceof Error ? e.message : String(e))
  } finally {
   setPassBusy(false)
  }
 }

 return <Panel title="账号与安全" extra={<Badge variant="outline" size="sm">单管理员 · 修改需当前密码</Badge>} bodyClassName="grid items-start gap-6 @3xl:grid-cols-2">
  <form noValidate onSubmit={rename} className="space-y-4">
   <SettingsField id={id('rename-user')} label="新用户名" hintID={id('rename-user-hint')} hint="3–32 位字母、数字、下划线或连字符。">
    <Input id={id('rename-user')} aria-label="新用户名" aria-describedby={id('rename-user-hint')} type="text" autoComplete="username" spellCheck={false} autoCapitalize="none" enterKeyHint="next" value={newName} onChange={e=>{setNewName(e.target.value); setRenameError(''); setRenameNotice('')}} placeholder="新的登录用户名" />
   </SettingsField>
   <SettingsField id={id('rename-pass')} label="当前密码" hint="修改任何账号信息都要先确认当前密码。">
    <Input id={id('rename-pass')} aria-label="当前密码" type="password" autoComplete="current-password" enterKeyHint="done" value={renamePass} onChange={e=>{setRenamePass(e.target.value); setRenameError('')}} />
   </SettingsField>
   <div aria-live="polite" className="space-y-2">
    {renameNotice && <Callout tone="success">{renameNotice}</Callout>}
    {renameError && <Callout tone="destructive">{renameError}</Callout>}
   </div>
   <Button type="submit" disabled={renameBusy || !newName.trim() || !renamePass} aria-busy={renameBusy}>
    {renameBusy && <Spinner size="sm" />} 修改用户名
   </Button>
  </form>
  <form noValidate onSubmit={changePassword} className="space-y-4">
   <SettingsField id={id('pass-current')} label="当前密码">
    <Input id={id('pass-current')} aria-label="当前密码" type="password" autoComplete="current-password" enterKeyHint="next" value={currentPass} onChange={e=>{setCurrentPass(e.target.value); setPassError('')}} />
   </SettingsField>
   <SettingsField id={id('pass-new')} label="新密码" hint="至少 8 位，需同时包含字母和数字。">
    <Input id={id('pass-new')} aria-label="新密码" type="password" autoComplete="new-password" enterKeyHint="next" value={nextPass} onChange={e=>{setNextPass(e.target.value); setPassError(''); setPassNotice('')}} />
   </SettingsField>
   <SettingsField id={id('pass-confirm')} label="确认新密码" error={confirmPass && nextPass !== confirmPass ? '两次输入不一致。' : undefined}>
    <Input id={id('pass-confirm')} aria-label="确认新密码" aria-invalid={confirmPass && nextPass !== confirmPass ? true : undefined} type="password" autoComplete="new-password" enterKeyHint="done" value={confirmPass} onChange={e=>{setConfirmPass(e.target.value); setPassError('')}} />
   </SettingsField>
   <div aria-live="polite" className="space-y-2">
    {passNotice && <Callout tone="success">{passNotice}</Callout>}
    {passError && <Callout tone="destructive">{passError}</Callout>}
   </div>
   <Button type="submit" disabled={passBusy || !currentPass || !nextPass || !confirmPass} aria-busy={passBusy}>
    {passBusy && <Spinner size="sm" />} 修改密码
   </Button>
  </form>
 </Panel>
}

const USERNAME_RULE = /^[A-Za-z0-9_-]{3,32}$/

function RuntimeConcurrencyPanel({ runtime }: { runtime: AsyncState<RuntimeSettings> }) {
 const [draft, setDraft] = useState('')
 const baseline = useRef<string>()
 const lock = useRef(false)
 const [busy, setBusy] = useState(false)
 const [error, setError] = useState('')
 const [notice, setNotice] = useState('')
 const uid = useId()
 const inputRef = useRef<HTMLInputElement>(null)
 const inputID = `${uid}-concurrency`
 const hintID = `${uid}-concurrency-hint`
 const errorID = `${uid}-concurrency-error`

 const current = runtime.data?.auxiliary_concurrency
 const max = runtime.data?.max_auxiliary_concurrency ?? 8
 const dirty = runtime.data != null && draft !== String(current)
 useEffect(() => {
  if (current === undefined) return
  const next = String(current)
  const old = baseline.current
  baseline.current = next
  setDraft(value => old === undefined || value === old ? next : value)
 }, [current])

 async function save() {
  if (lock.current || !dirty) return
  const problem = concurrencyProblem(draft, max)
  if (problem) {
   setError(problem); setNotice('')
   inputRef.current?.focus()
   return
  }
  lock.current = true
  setBusy(true); setError(''); setNotice('')
  try {
   const next = await api.saveRuntimeSettings({ auxiliary_concurrency: Number(draft) })
   runtime.setData(next)
   setDraft(String(next.auxiliary_concurrency))
   setNotice('已保存。新提交的复核与报告按此上限调度。')
  } catch (e) {
   setError(e instanceof Error ? e.message : String(e))
  } finally {
   lock.current = false
   setBusy(false)
  }
 }

 return (
  <Panel
   title="复核与报告并发"
   extra={<Badge variant="outline" size="sm">实例级</Badge>}
   bodyClassName="@container space-y-3"
  >
   <form noValidate onSubmit={(event) => { event.preventDefault(); void save() }} className="grid min-w-0 gap-3 @md:grid-cols-[minmax(0,240px)_auto] @md:items-start">
    <SettingsField
     id={inputID}
     label="同时运行的复核/报告数"
     hintID={hintID}
     hint={runtime.loading ? '加载中…' : `当前 ${current ?? '…'}，必填，可设 1–${max}`}
     errorID={errorID}
     error={error}
    >
     <Input
      id={inputID}
      ref={inputRef}
      type="number"
      min={1}
      max={max}
      step={1}
      required
      inputMode="numeric"
      enterKeyHint="done"
      value={draft}
      onChange={e => { setDraft(e.target.value); setError('') }}
      disabled={busy || !runtime.data}
      aria-label="复核与报告并发"
      aria-invalid={error ? true : undefined} data-user-invalid={(error ? true : undefined) ? 'true' : undefined}
      aria-describedby={[hintID, error ? errorID : ''].filter(Boolean).join(' ')}
     />
    </SettingsField>
    <div className="flex flex-wrap items-center gap-2 @md:pt-[26px]">
     <Button type="button" onClick={() => void save()} disabled={busy || !runtime.data || !dirty} aria-busy={busy}>
      {busy && <Spinner size="sm" className="h-3.5 w-3.5" />}
      {busy ? '保存中…' : '保存并发'}
     </Button>
     {runtime.error && <Button type="button" size="xs" variant="outline" onClick={runtime.reload}>重试读取</Button>}
    </div>
   </form>
   <p className="text-caption text-ink-3">
    复核与报告共享此上限。默认一次运行一项，执行者使用各项目自己的并发设置。
   </p>
   <div aria-live="polite" className="space-y-2">
    {notice && <Callout tone="success">{notice}</Callout>}
    {runtime.error && <Callout tone="destructive">读取复核并发失败：{runtime.error}</Callout>}
   </div>
  </Panel>
 )
}
