import { useEffect, useId, useRef, useState } from 'react'
import {
  ChevronDown,
  Plus,
  Puzzle,
  RefreshCw,
  Save,
  Trash2,
  TriangleAlert,
} from 'lucide-react'
import {
  Badge,
  Button,
  Callout,
  Chip,
  EmptyState,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  Spinner,
  Textarea,
} from '@cyber/ui'
import { Page, Panel } from '@/components/Page'
import { api } from '@/lib/api'
import { deepEqual } from '@/lib/equal'
import { useLoad, useUnsavedChangesGuard, type AsyncState } from '@/lib/hooks'
import {
  mcpServersDraftText,
  parseMCPServersDraft,
  settingsApplyNotice,
} from '@/lib/settings'
import type { MCPServerConfig, SettingsView } from '@/lib/types'

/**
 * MCP 服务器：scan 节点上的进程级命令注册表（cyber-harness tools/mcp.ServerConfig
 * 的线形）。同一节点上的指挥官和执行者共享这些服务器；配置在 scan 启动时读取，
 * 保存后由设置 API 如实回答是否需要重启。
 *
 * 结构化编辑器是默认面；「JSON 模式」编辑同一份草稿原文，两侧共用
 * parseMCPServersDraft 与 mcpServersDraftText（lib/settings），也共用设置页的
 * 同一个存储键 mcp_servers 与保存接口 PUT /api/settings。
 */

type ToolsMode = 'all' | 'none' | 'some'

/** 一行的可编辑草稿：字段保持字符串形态，保存时再归一化为线上形状。 */
interface ServerDraft {
  alias: string
  mode: 'command' | 'url'
  command: string
  argsText: string
  envText: string
  cwd: string
  url: string
  headersText: string
  toolsMode: ToolsMode
  toolsText: string
  startupText: string
  timeoutText: string
}

function lines(text: string): string[] {
  return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
}

function kvLines(record?: Record<string, string> | null): string {
  return Object.entries(record ?? {}).map(([key, value]) => `${key}=${value}`).join('\n')
}

function parseKV(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of lines(text)) {
    const at = line.indexOf('=')
    if (at <= 0) continue
    const key = line.slice(0, at).trim()
    if (!key) continue
    out[key] = line.slice(at + 1)
  }
  return out
}

function intText(text: string): number | undefined {
  const value = text.trim()
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) return undefined
  return Number(value)
}

function draftFromConfig(alias: string, config: MCPServerConfig): ServerDraft {
  const url = config.url?.trim() ?? ''
  const tools = config.tools
  return {
    alias,
    mode: url && !config.command ? 'url' : 'command',
    command: config.command ?? '',
    argsText: (config.args ?? []).join('\n'),
    envText: kvLines(config.env),
    cwd: config.cwd ?? '',
    url,
    headersText: kvLines(config.headers),
    toolsMode: tools == null ? 'all' : tools.length === 0 ? 'none' : 'some',
    toolsText: (tools ?? []).join(', '),
    startupText: config.startupTimeoutSeconds == null ? '' : String(config.startupTimeoutSeconds),
    timeoutText: config.timeoutSeconds == null ? '' : String(config.timeoutSeconds),
  }
}

function configFromDraft(draft: ServerDraft): MCPServerConfig {
  const config: MCPServerConfig = {}
  if (draft.mode === 'command') {
    const command = draft.command.trim()
    if (command) config.command = command
    const args = lines(draft.argsText)
    if (args.length > 0) config.args = args
    const env = parseKV(draft.envText)
    if (Object.keys(env).length > 0) config.env = env
    const cwd = draft.cwd.trim()
    if (cwd) config.cwd = cwd
  } else {
    const url = draft.url.trim()
    if (url) config.url = url
    const headers = parseKV(draft.headersText)
    if (Object.keys(headers).length > 0) config.headers = headers
  }
  config.tools = draft.toolsMode === 'all' ? null : draft.toolsMode === 'none' ? [] : lines(draft.toolsText.replace(/,/g, '\n'))
  const startup = intText(draft.startupText)
  if (startup !== undefined) config.startupTimeoutSeconds = startup
  const timeout = intText(draft.timeoutText)
  if (timeout !== undefined) config.timeoutSeconds = timeout
  return config
}

function rowsFromServers(servers: Record<string, MCPServerConfig> | undefined): ServerDraft[] {
  return Object.entries(servers ?? {}).map(([alias, config]) => draftFromConfig(alias, config))
}

/** 行草稿 → 线上对象。别名留空的行用位置占位，仅用于比较与预览；保存前会被
 *  逐行校验拦下，不会把占位名写进配置。 */
function recordFromRows(rows: ServerDraft[]): Record<string, MCPServerConfig> {
  const record: Record<string, MCPServerConfig> = {}
  rows.forEach((row, index) => {
    record[row.alias.trim() || `server-${index + 1}`] = configFromDraft(row)
  })
  return record
}

function duplicateAliases(rows: ServerDraft[]): Set<string> {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const row of rows) {
    const alias = row.alias.trim()
    if (!alias) continue
    if (seen.has(alias)) duplicates.add(alias)
    seen.add(alias)
  }
  return duplicates
}

/** One row's inline problems: the local required shape plus the same parser the
 *  save runs, so the message the operator sees here is the one the host would
 *  print. */
function draftProblems(row: ServerDraft, duplicates: Set<string>): string[] {
  const problems: string[] = []
  const alias = row.alias.trim()
  if (!alias) problems.push('名称（别名）必填')
  else if (!/^[a-zA-Z0-9_-]+$/.test(alias)) problems.push('别名只能用字母、数字、- 和 _')
  else if (duplicates.has(alias)) problems.push('别名重复')
  if (row.startupText.trim() && intText(row.startupText) === undefined) problems.push('启动超时必须是整数秒')
  if (row.timeoutText.trim() && intText(row.timeoutText) === undefined) problems.push('调用超时必须是整数秒')
  if (row.mode === 'command' && !row.command.trim()) problems.push('command 必填')
  if (row.mode === 'url' && !row.url.trim()) problems.push('url 必填')
  if (problems.length > 0) return problems
  const parsed = parseMCPServersDraft(JSON.stringify({ [alias]: configFromDraft(row) }))
  if (parsed.error) problems.push(parsed.error)
  return problems
}

/** 实例级 MCP 配置页。 */
export function McpPage() {
  const settings = useLoad(api.settings, [])
  return (
    <Page
      title="MCP"
      subtitle="scan 节点上的 MCP 服务器：同一节点上的指挥官和执行者共享同一份注册表。"
      contentWidth="max-w-[1680px]"
    >
      <McpPanel settings={settings} />
    </Page>
  )
}

export function McpPanel({ settings }: { settings: AsyncState<SettingsView> }) {
  const data = settings.data
  const uid = useId()
  const baseline = useRef<string>()
  const lock = useRef(false)
  const [mode, setMode] = useState<'structured' | 'json'>('structured')
  const [rows, setRows] = useState<ServerDraft[]>(() => rowsFromServers(data?.mcp_servers))
  const [json, setJson] = useState(() => mcpServersDraftText(data?.mcp_servers))
  const [open, setOpen] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [warnings, setWarnings] = useState<string[]>([])
  const [apply, setApply] = useState<{ tone: 'success' | 'warning' | 'info'; text: string } | null>(null)

  // 服务端归一化后的基线：tools 缺省（undefined）与显式 null 在语义上是同一
  // 件事（挂载全部工具），比较时先过一遍解析器再比，避免刷新后无故显示未保存。
  const baselineServers = parseMCPServersDraft(mcpServersDraftText(data?.mcp_servers)).value ?? {}

  useEffect(() => {
    if (!data) return
    const next = mcpServersDraftText(data.mcp_servers)
    const old = baseline.current
    baseline.current = next
    const currentText = mode === 'json' ? json : mcpServersDraftText(recordFromRows(rows))
    if (old === undefined || currentText === old) {
      setRows(rowsFromServers(data.mcp_servers))
      setJson(next)
    }
    // 只跟随服务端数据；mode/rows/json 是判断“有没有未保存改动”的当前值。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  const parsedJson = parseMCPServersDraft(json)
  const currentServers: Record<string, MCPServerConfig> | null =
    mode === 'json' ? parsedJson.value : recordFromRows(rows)
  const dirty = Boolean(data) && (
    currentServers === null
      ? json.trim() !== ''
      : !deepEqual(currentServers, baselineServers)
  )
  useUnsavedChangesGuard(dirty, '有未保存的 MCP 配置更改，离开将丢失。仍要离开吗？')

  const duplicates = duplicateAliases(rows)
  const problemsByRow = rows.map(row => draftProblems(row, duplicates))
  const invalidRows = problemsByRow.filter(list => list.length > 0)
  const serverCount = mode === 'json' ? Object.keys(parsedJson.value ?? {}).length : rows.length

  function patch(index: number, next: Partial<ServerDraft>) {
    setRows(current => current.map((row, at) => at === index ? { ...row, ...next } : row))
    setError(''); setApply(null)
  }

  function addServer() {
    const next = draftFromConfig(`server-${rows.length + 1}`, { command: '' })
    setRows(current => [...current, next])
    setOpen(rows.length)
    setError(''); setApply(null)
  }

  function removeServer(index: number) {
    setRows(current => current.filter((_, at) => at !== index))
    setOpen(current => current === null ? null : current > index ? current - 1 : current === index ? null : current)
    setError(''); setApply(null)
  }

  function switchMode(next: 'structured' | 'json') {
    if (next === mode) return
    if (next === 'json') {
      setJson(mcpServersDraftText(recordFromRows(rows)))
      setMode('json')
      setError('')
      return
    }
    const parsed = parseMCPServersDraft(json)
    if (parsed.error || parsed.value == null) {
      setError(parsed.error ?? 'MCP 服务器配置无效，先修正 JSON 再切回结构化。')
      setApply(null)
      return
    }
    setRows(rowsFromServers(parsed.value))
    setWarnings(parsed.warnings)
    setMode('structured')
    setError('')
  }

  async function save() {
    if (lock.current || !data || !dirty) return
    if (mode === 'structured' && invalidRows.length > 0) {
      setError('先修正标红的服务器配置再保存。')
      setApply(null)
      return
    }
    const parsed = mode === 'json'
      ? parseMCPServersDraft(json)
      : parseMCPServersDraft(JSON.stringify(recordFromRows(rows)))
    setWarnings(parsed.warnings)
    if (parsed.error || parsed.value == null) {
      setError(parsed.error ?? 'MCP 服务器配置无效')
      setApply(null)
      return
    }
    lock.current = true; setBusy(true); setError(''); setApply(null)
    try {
      // 只提交 mcp_servers：请求里没有的字段由服务端保留（与设置页同名同键）。
      const next = await api.saveSettings({ mcp_servers: parsed.value })
      settings.setData(next)
      const text = mcpServersDraftText(next.mcp_servers)
      baseline.current = text
      setRows(rowsFromServers(next.mcp_servers))
      setJson(text)
      setWarnings([])
      setApply(settingsApplyNotice(next))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      lock.current = false; setBusy(false)
    }
  }

  const disabled = busy || settings.loading || !data
  const mcpCount = Object.keys(baselineServers).length

  return (
    <div className="space-y-4">
      {/* 可见性模型：MCP 是 scan 节点上的进程级命令注册表，不是按角色的开关。 */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-hairline bg-surface-2/30 px-3 py-2 text-caption text-ink-3">
        <Badge size="sm" variant={mcpCount > 0 ? 'success' : 'muted'}>
          {mcpCount > 0 ? `已配置 ${mcpCount} 个 MCP 服务器` : 'MCP 未启用'}
        </Badge>
        <span className="min-w-0 basis-60 grow">
          同一 scan 节点上的指挥官和执行者共享这些服务器；配置在 scan 启动时读取，保存后会提示是否需要重启。
        </span>
      </div>

      {data?.product_error && (
        <Callout tone="destructive">已保存的产品配置无法解析：<span className="zrcin-break">{data.product_error}</span></Callout>
      )}
      {settings.error && <Callout tone="destructive">读取设置失败：{settings.error}</Callout>}

      <Panel
        title="MCP 服务器"
        extra={(
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip active={mode === 'structured'} onClick={() => switchMode('structured')}>结构化</Chip>
            <Chip active={mode === 'json'} onClick={() => switchMode('json')}>JSON 模式</Chip>
          </div>
        )}
        bodyClassName="space-y-4"
      >
        {mode === 'json' ? (
          <div className="block space-y-1.5">
            <label htmlFor={`${uid}-json`} className="block text-[12px] font-medium leading-4 text-ink-2">MCP 服务器（JSON）</label>
            <Textarea
              id={`${uid}-json`}
              aria-label="MCP 服务器 JSON"
              aria-invalid={parsedJson.error ? true : undefined}
              rows={14}
              spellCheck={false}
              autoComplete="off"
              className="font-mono text-caption"
              value={json}
              onChange={(e) => { setJson(e.target.value); setError(''); setApply(null) }}
              disabled={disabled}
              placeholder={'{\n  "playwright": {\n    "command": "npx",\n    "args": ["-y", "@playwright/mcp"]\n  }\n}'}
            />
            {parsedJson.error ? (
              <span className="flex items-start gap-1 text-[11px] leading-4 text-destructive">
                <TriangleAlert aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
                <span className="zrcin-break">{parsedJson.error}</span>
              </span>
            ) : (
              <span className="block text-[11px] leading-4 text-ink-3">
                别名可用字母、数字、- 和 _；每个服务器填写 command 或 url 中的一项。留空或 {'{}'} 会清空配置，保留 *** 会沿用已保存的密钥。
              </span>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-caption text-ink-3">
              每个服务器是一个命令（command）或一个 HTTP(S) 地址（url）。env/headers 每行一条 KEY=VALUE；值为 *** 表示已保存的密钥，原样保留即可。
            </p>
            {rows.length === 0 ? (
              <EmptyState
                icon={Puzzle}
                compact
                title="还没有 MCP 服务器"
                description="添加后，同一 scan 节点上的指挥官和执行者都能调用它暴露的工具。"
                action={<Button size="sm" variant="outline" onClick={addServer} disabled={disabled}><Plus className="h-3.5 w-3.5" />新增服务器</Button>}
              />
            ) : (
              <ul role="list" className="space-y-2.5" aria-label="MCP 服务器列表">
                {rows.map((row, index) => {
                  const problems = problemsByRow[index]
                  const expanded = open === index
                  return (
                    <li key={index} className="rounded-lg border border-hairline bg-surface-2/30">
                      <div className="flex items-center gap-2 px-3 py-2">
                        <button
                          type="button"
                          onClick={() => setOpen(expanded ? null : index)}
                          aria-expanded={expanded}
                          aria-controls={`${uid}-server-${index}`}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        >
                          <ChevronDown
                            className={'h-3.5 w-3.5 shrink-0 text-ink-3 transition-transform motion-reduce:transition-none' + (expanded ? '' : ' -rotate-90')}
                            aria-hidden="true"
                          />
                          <span className="truncate font-mono text-[13px] font-medium text-ink">{row.alias.trim() || '未命名服务器'}</span>
                          <Badge size="sm" variant={row.mode === 'command' ? 'outline' : 'info'}>
                            {row.mode === 'command' ? '命令' : 'HTTP'}
                          </Badge>
                          <span className="min-w-0 flex-1 truncate text-[11px] text-ink-3">
                            {row.mode === 'command'
                              ? [row.command.trim(), ...lines(row.argsText)].filter(Boolean).join(' ')
                              : row.url.trim()}
                          </span>
                        </button>
                        {problems.length > 0 && <Badge size="sm" variant="danger">{problems.length} 个问题</Badge>}
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          className="shrink-0 text-ink-3 hover:text-destructive"
                          aria-label={`删除服务器 ${row.alias.trim() || '未命名服务器'}`}
                          disabled={disabled}
                          onClick={() => removeServer(index)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      {expanded && (
                        <div id={`${uid}-server-${index}`} className="space-y-3 border-t border-hairline px-3 py-3">
                          <div className="grid gap-3 sm:grid-cols-2">
                            <Field label="名称（别名）" hint="小写或大小写字母、数字、- 和 _">
                              <Input
                                value={row.alias}
                                onChange={(e) => patch(index, { alias: e.target.value })}
                                className="font-mono text-[12px]"
                                autoComplete="off"
                                spellCheck={false}
                                disabled={disabled}
                                aria-label="服务器别名"
                              />
                            </Field>
                            <Field label="连接方式">
                              <Select
                                value={row.mode}
                                onValueChange={(value) => patch(index, { mode: value === 'url' ? 'url' : 'command' })}
                                disabled={disabled}
                              >
                                <SelectTrigger className="h-8" aria-label="连接方式">
                                  <span>{row.mode === 'command' ? '命令（stdio）' : 'HTTP(S) 地址'}</span>
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="command">命令（stdio）</SelectItem>
                                  <SelectItem value="url">HTTP(S) 地址</SelectItem>
                                </SelectContent>
                              </Select>
                            </Field>
                          </div>
                          {row.mode === 'command' ? (
                            <>
                              <Field label="command" hint="启动服务器的可执行文件">
                                <Input
                                  value={row.command}
                                  onChange={(e) => patch(index, { command: e.target.value })}
                                  className="font-mono text-[12px]"
                                  autoComplete="off"
                                  spellCheck={false}
                                  disabled={disabled}
                                  aria-label="command"
                                />
                              </Field>
                              <Field label="args" hint="每行一个参数">
                                <Textarea
                                  value={row.argsText}
                                  onChange={(e) => patch(index, { argsText: e.target.value })}
                                  rows={3}
                                  className="font-mono text-[12px] leading-5"
                                  autoComplete="off"
                                  spellCheck={false}
                                  disabled={disabled}
                                  aria-label="args"
                                />
                              </Field>
                              <Field label="env" hint="每行一条 KEY=VALUE；*** 表示沿用已保存的值">
                                <Textarea
                                  value={row.envText}
                                  onChange={(e) => patch(index, { envText: e.target.value })}
                                  rows={3}
                                  className="font-mono text-[12px] leading-5"
                                  autoComplete="off"
                                  spellCheck={false}
                                  disabled={disabled}
                                  aria-label="env"
                                />
                              </Field>
                              <Field label="cwd（可选）" hint="工作目录">
                                <Input
                                  value={row.cwd}
                                  onChange={(e) => patch(index, { cwd: e.target.value })}
                                  className="font-mono text-[12px]"
                                  autoComplete="off"
                                  spellCheck={false}
                                  disabled={disabled}
                                  aria-label="cwd"
                                />
                              </Field>
                            </>
                          ) : (
                            <>
                              <Field label="url" hint="HTTP(S) 绝对地址；认证信息放在 headers">
                                <Input
                                  value={row.url}
                                  onChange={(e) => patch(index, { url: e.target.value })}
                                  className="font-mono text-[12px]"
                                  autoComplete="off"
                                  spellCheck={false}
                                  disabled={disabled}
                                  aria-label="url"
                                  inputMode="url"
                                />
                              </Field>
                              <Field label="headers" hint="每行一条 KEY=VALUE；*** 表示沿用已保存的值">
                                <Textarea
                                  value={row.headersText}
                                  onChange={(e) => patch(index, { headersText: e.target.value })}
                                  rows={3}
                                  className="font-mono text-[12px] leading-5"
                                  autoComplete="off"
                                  spellCheck={false}
                                  disabled={disabled}
                                  aria-label="headers"
                                />
                              </Field>
                            </>
                          )}
                          <div className="grid gap-3 sm:grid-cols-3">
                            <Field label="工具">
                              <Select
                                value={row.toolsMode}
                                onValueChange={(value) => {
                                  const next = value as ToolsMode
                                  patch(index, {
                                    toolsMode: next,
                                    toolsText: next === 'some' ? row.toolsText : '',
                                  })
                                }}
                                disabled={disabled}
                              >
                                <SelectTrigger className="h-8" aria-label="工具范围">
                                  <span>{row.toolsMode === 'all' ? '挂载全部工具' : row.toolsMode === 'none' ? '不挂载工具' : '指定工具'}</span>
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="all">挂载全部工具</SelectItem>
                                  <SelectItem value="none">不挂载工具</SelectItem>
                                  <SelectItem value="some">指定工具</SelectItem>
                                </SelectContent>
                              </Select>
                            </Field>
                            {row.toolsMode === 'some' && (
                              <Field label="工具白名单" hint="逗号或换行分隔">
                                <Input
                                  value={row.toolsText}
                                  onChange={(e) => patch(index, { toolsText: e.target.value })}
                                  className="font-mono text-[12px]"
                                  autoComplete="off"
                                  spellCheck={false}
                                  disabled={disabled}
                                  aria-label="工具白名单"
                                />
                              </Field>
                            )}
                            <Field label="启动超时（秒）" hint="留空用引擎默认">
                              <Input
                                value={row.startupText}
                                onChange={(e) => patch(index, { startupText: e.target.value })}
                                type="number"
                                min={0}
                                step={1}
                                inputMode="numeric"
                                className="font-mono text-[12px]"
                                disabled={disabled}
                                aria-label="启动超时"
                              />
                            </Field>
                            <Field label="调用超时（秒）" hint="留空用引擎默认">
                              <Input
                                value={row.timeoutText}
                                onChange={(e) => patch(index, { timeoutText: e.target.value })}
                                type="number"
                                min={0}
                                step={1}
                                inputMode="numeric"
                                className="font-mono text-[12px]"
                                disabled={disabled}
                                aria-label="调用超时"
                              />
                            </Field>
                          </div>
                          {problems.length > 0 && (
                            <div role="alert" className="space-y-0.5 rounded-lg border border-destructive/25 bg-destructive/12 px-2.5 py-2 text-[11px] leading-4 text-destructive">
                              {problems.map((problem, at) => (
                                <div key={at} className="zrcin-break flex items-start gap-1">
                                  <TriangleAlert aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
                                  <span>{problem}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            {rows.length > 0 && (
              <div>
                <Button size="sm" variant="outline" onClick={addServer} disabled={disabled}>
                  <Plus className="h-3.5 w-3.5" />新增服务器
                </Button>
              </div>
            )}
          </div>
        )}

        {warnings.length > 0 && (
          <Callout tone="warning">
            <ul role="list" className="space-y-0.5">
              {warnings.map(warning => <li key={warning} className="zrcin-break">{warning}</li>)}
            </ul>
          </Callout>
        )}
        <div aria-live="polite" className="space-y-2">
          {apply && <Callout tone={apply.tone}>{apply.text}</Callout>}
          {error && <Callout tone="destructive">{error}</Callout>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => void save()} disabled={disabled || !dirty} aria-busy={busy}>
            {busy ? <Spinner size="sm" /> : <Save className="h-3.5 w-3.5" />}
            {busy ? '保存中…' : '保存 MCP 配置'}
          </Button>
          <Button type="button" variant="outline" onClick={() => settings.reload()} disabled={busy || settings.refreshing}>
            {settings.refreshing ? <Spinner size="sm" className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
            刷新配置
          </Button>
          {serverCount > 0 && <span className="text-[11px] text-ink-3">{serverCount} 个服务器</span>}
        </div>
      </Panel>
    </div>
  )
}
