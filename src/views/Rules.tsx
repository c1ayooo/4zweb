import { useEffect, useState } from 'react'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileCode2,
  FilePlus2,
  Fingerprint,
  Search,
  SquarePen,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react'
import {
  Badge,
  Button,
  Callout,
  Chip,
  EmptyState,
  Field,
  Input,
  SkeletonList,
  Spinner,
  StatusIndicator,
  Textarea,
  useConfirm,
} from '@cyber/ui'
import { Page, Panel } from '@/components/Page'
import { RuleSourcePanel } from '@/components/RuleSourcePanel'
import { api } from '@/lib/api'
import { fmtBytes, severityLabel, severityVariant } from '@/lib/format'
import { useDebounced, useLoad, usePoll } from '@/lib/hooks'
import { RULE_BADGE, nodeState, nodeStatus, visibleRules } from '@/lib/rule-state'
import type { Rule, RuleUploadFile, RuleUploadReport } from '@/lib/types'

type Kind = 'poc' | 'finger'
type Source = 'all' | 'builtin' | 'instance'

/** An open editor: a new rule, a rewrite, or a built-in saved as an instance rule. */
interface Draft {
  content: string
  category: string
  /** The instance file being rewritten; absent for a new rule. */
  path?: string
  revision?: string
}

/** One page of the library. Search and paging are the server's: the built-in
 *  layer alone is thousands of rows. */
const PAGE_SIZE = 100

/** The smallest rule of each kind the node accepts. */
const TEMPLATES: Record<Kind, string> = {
  poc: `id: my-poc
info:
  name: My POC
  severity: info
# scan 只对命中这些指纹的目标跑这条 POC；不写则只有直接调用 neutron 时才会跑
finger:
  - fingerprint-name
http:
  - method: GET
    path:
      - "{{BaseURL}}/"
    matchers:
      - type: status
        status:
          - 200
`,
  finger: `- name: my-fingerprint
  rule:
    - regexps:
        body:
          - marker-in-the-response
`,
}

// Where the content endpoint finds a rule: an instance file by path, a
// built-in POC by id and a built-in fingerprint by name.
function contentRef(rule: Rule) {
  return { kind: rule.kind, source: rule.origin, path: rule.path, name: rule.kind === 'poc' ? rule.id : rule.name }
}

// One uploaded file's verdict, as the rail shows it. The server explains
// every entry it did not import; the badge only colors what it already said.
const UPLOAD_LABEL: Record<RuleUploadFile['action'], string> = {
  imported: '已导入', skipped: '跳过', conflict: '冲突', failed: '失败',
}
const UPLOAD_BADGE: Record<RuleUploadFile['action'], 'success' | 'warning' | 'danger' | 'muted'> = {
  imported: 'success', skipped: 'muted', conflict: 'warning', failed: 'danger',
}

export function Rules() {
  const confirm = useConfirm()
  const [kind, setKind] = useState<Kind>('poc')
  const [source, setSource] = useState<Source>('all')
  const [q, setQ] = useState('')
  const query = useDebounced(q, 200)
  const [offset, setOffset] = useState(0)
  const [selected, setSelected] = useState('')
  // The key of the rule whose detail is open. Empty on first paint: the detail
  // body stays hidden until the operator opens it or picks a row.
  const [openDetail, setOpenDetail] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [importPath, setImportPath] = useState('')
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploadCategory, setUploadCategory] = useState('')
  const [uploadReport, setUploadReport] = useState<RuleUploadReport | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const list = useLoad(
    () => api.rules({ kind, source, q: query, offset, limit: PAGE_SIZE }),
    [kind, source, query, offset],
  )
  // The node reports each change it applies. A new report is the only reason
  // to read the list again, so the list itself is not polled.
  const node = usePoll(() => api.rulesStatus(), 3000, [])
  const reportedAt = node.data?.state?.updated_at
  const reload = list.reload
  useEffect(() => {
    if (reportedAt) reload()
  }, [reportedAt, reload])

  const rules = list.data?.rules ?? []
  const matched = list.data?.matched ?? rules.length
  const searching = query.trim() !== ''
  const hasPrev = offset > 0
  const hasNext = offset + PAGE_SIZE < matched
  // Every rendered row needs its own key and selection identity. Duplicate
  // keys leave detached DOM rows behind on a kind/source/page switch: they
  // have no backing rule in the new list, so they show nothing and their
  // clicks open nothing. Nameless rows are hidden for the same reason.
  const rows = visibleRules(rules)
  const selectedRow = rows.find(row => row.key === selected) ?? rows[0]
  const current = selectedRow?.rule
  const currentKey = selectedRow?.key ?? ''
  const detailOpen = currentKey !== '' && openDetail === currentKey
  const verdict = current ? nodeState(current) : null
  const page = Math.floor(offset / PAGE_SIZE) + 1
  const pageCount = Math.max(1, Math.ceil(matched / PAGE_SIZE))

  const content = useLoad(
    () => (current ? api.ruleContent(contentRef(current)) : Promise.resolve(null)),
    [current?.kind, current?.origin, current?.path, current?.name, current?.id, current?.revision],
  )

  async function act(action: () => Promise<unknown>, message: string) {
    setBusy(true); setError(''); setNotice('')
    try {
      await action()
      reload()
      setNotice(message)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  function switchKind(next: Kind) { setKind(next); setOffset(0) }
  function switchSource(next: Source) { setSource(next); setOffset(0) }
  function search(next: string) { setQ(next); setOffset(0) }

  function startNew() {
    setError(''); setNotice('')
    setDraft({ content: TEMPLATES[kind], category: 'custom' })
  }
  function startEdit() {
    if (!current || !content.data) return
    setError(''); setNotice('')
    setDraft({ content: content.data.content, category: '', path: current.path, revision: current.revision })
  }
  function startCopy() {
    if (!content.data) return
    setError(''); setNotice('')
    setDraft({ content: content.data.content, category: 'custom' })
  }

  async function save() {
    if (!draft) return
    // "Saved" is all the console can say: whether the node runs it is the
    // node's word, and the row shows it.
    await act(async () => {
      await api.saveRule(
        draft.path
          ? { path: draft.path, content: draft.content, revision: draft.revision }
          : { category: draft.category, content: draft.content },
        Boolean(draft.path),
      )
    }, '已保存。')
    setDraft(null)
  }

  async function remove() {
    if (!current || current.origin !== 'instance' || !current.path || !current.revision) return
    const path = current.path
    const revision = current.revision
    // A fingerprint file can hold several fingerprints; they go together.
    const inFile = rules.filter(rule => rule.path === path).length
    if (!await confirm({
      title: '删除这条规则？',
      description: [
        inFile > 1 ? `这个文件里有 ${inFile} 条指纹，会一起删除。` : '文件从规则库移除。',
        current.covers_builtin ? '被它覆盖的内置规则会回来。' : '',
        '节点在下一次工具调用时按新的规则集运行。',
      ].filter(Boolean).join(''),
      confirmLabel: '删除',
      destructive: true,
    })) return
    setSelected('')
    await act(() => api.deleteRule(path, revision), '已删除。')
  }

  // One upload, planned on the server: every entry comes back with an
  // explicit verdict. A conflict keeps the file selected, because the
  // operator resolves it by re-sending the same file with overwrite.
  async function runUpload(overwrite = false) {
    if (!uploadFile) {
      setError('选择要上传的规则文件或压缩包')
      return
    }
    setBusy(true); setError(''); setNotice('')
    try {
      const res = await api.uploadRules(uploadFile, { category: uploadCategory.trim() || undefined, overwrite })
      setUploadReport(res)
      setOffset(0)
      reload()
      if (res.conflicts > 0) return
      setUploadFile(null)
      setUploadCategory('')
      setNotice(`导入 ${res.imported}，跳过 ${res.skipped}${res.errors?.length ? `：${res.errors.join('；')}` : ''}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function runImport() {
    if (!importPath.trim()) {
      setError('需要规则文件或目录的路径')
      return
    }
    setBusy(true); setError(''); setNotice('')
    try {
      const res = await api.importRules(importPath.trim())
      setImportPath('')
      setOffset(0)
      reload()
      setNotice(`导入 ${res.imported ?? 0}，跳过 ${res.skipped ?? 0}${res.errors?.length ? `：${res.errors.join('；')}` : ''}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const status = nodeStatus(node.data)
  const originBadge = current?.origin === 'builtin'
    ? <Badge size="sm" variant="muted">内置</Badge>
    : <Badge size="sm" variant="primary">本实例</Badge>

  return (
    <Page
      title="规则库"
      status={status && <StatusIndicator status={status.status} label={status.label} compact />}
      subtitle={`${matched} 条${searching ? ' · 搜索结果' : ''}`}
      actions={!draft && (
        <Button size="sm" disabled={busy} onClick={startNew}>
          <SquarePen className="h-3.5 w-3.5" />新增规则
        </Button>
      )}
    >
      {/* Split at lg, not xl: with a 100-row page the detail rail sat below
          the whole list until 1280px, so "select a row → read it" crossed
          thousands of pixels on every laptop-width viewport. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-3 lg:col-span-2">
          {/* One h-8 toolbar: kind, source, search. */}
          <div className="flex flex-wrap items-center gap-2">
            <Chip active={kind === 'poc'} onClick={() => switchKind('poc')}>POC</Chip>
            <Chip active={kind === 'finger'} onClick={() => switchKind('finger')}>指纹</Chip>
            <span className="mx-0.5 hidden h-4 w-px bg-hairline sm:block" />
            <Chip active={source === 'all'} onClick={() => switchSource('all')}>全部</Chip>
            <Chip active={source === 'builtin'} onClick={() => switchSource('builtin')}>内置</Chip>
            <Chip active={source === 'instance'} onClick={() => switchSource('instance')}>本实例</Chip>
            <div className="relative min-w-[160px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" aria-hidden="true" />
              <Input
                value={q}
                onChange={(e) => search(e.target.value)}
                placeholder="搜索名称 / id / 标签 / 文件"
                className="h-8 pl-8 text-[12px]"
                aria-label="搜索规则"
                type="search"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            {searching && (
              <Button size="xs" variant="ghost" onClick={() => search('')}>清空</Button>
            )}
          </div>

          {list.error && (
            <div role="alert">
              <Callout tone="destructive" icon={<TriangleAlert className="h-4 w-4" />}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="min-w-0 zrcin-break">{list.error}</span>
                  <Button size="xs" variant="outline" disabled={list.loading} onClick={reload}>重试</Button>
                </div>
              </Callout>
            </div>
          )}
          {error && (
            <div role="alert">
              <Callout tone="destructive" icon={<TriangleAlert className="h-4 w-4" />}>
                <span className="zrcin-break">{error}</span>
              </Callout>
            </div>
          )}
          {notice && (
            <div role="status">
              <Callout tone="success">
                <span className="zrcin-break">{notice}</span>
              </Callout>
            </div>
          )}

          <Panel title="规则" bodyClassName="p-0">
            {list.loading && rows.length === 0 && (
              <div className="p-4" aria-busy="true"><SkeletonList count={5} /></div>
            )}
            {!list.loading && !list.error && rows.length === 0 && (
              searching ? (
                <EmptyState
                  icon={Search}
                  title="没有匹配的规则"
                  description="换个关键词；匹配名称、id、标签和文件名。"
                  action={<Button size="sm" variant="outline" onClick={() => search('')}>清空搜索</Button>}
                />
              ) : (
                <EmptyState
                  icon={FileCode2}
                  title="没有规则"
                  description="内置规则随节点上报，本实例的规则由你添加。"
                  action={<Button size="sm" variant="outline" onClick={startNew}>新增规则</Button>}
                />
              )
            )}
            {rows.length > 0 && (
              <ul role="list" className="divide-y divide-hairline" aria-label="规则列表">
                {rows.map(({ rule, key }) => {
                  const state = nodeState(rule)
                  const active = currentKey === key
                  return (
                    <li key={key}>
                      <button
                        type="button"
                        onClick={() => { setSelected(key); setOpenDetail(key) }}
                        aria-pressed={active}
                        data-testid="rule-row"
                        data-rule-key={key}
                        className="flex min-h-[48px] w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-surface-2/60 aria-pressed:bg-surface-2"
                      >
                        {rule.kind === 'finger'
                          ? <Fingerprint className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
                          : <FileCode2 className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />}
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-[13px] font-medium leading-5 text-ink">{rule.name}</span>
                            {rule.kind === 'poc' && rule.severity && (
                              <Badge size="sm" variant={severityVariant(rule.severity)} className="shrink-0">{severityLabel(rule.severity)}</Badge>
                            )}
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[11px] leading-4 text-ink-3">
                            {rule.id ? `${rule.id} · ` : ''}{rule.path}
                          </div>
                        </div>
                        {state && <Badge size="sm" variant={RULE_BADGE[state.status]}>{state.label}</Badge>}
                        {rule.covers_builtin && <Badge size="sm" variant="warning">覆盖内置</Badge>}
                        <Badge size="sm" variant={rule.origin === 'builtin' ? 'muted' : 'primary'}>
                          {rule.origin === 'builtin' ? '内置' : '本实例'}
                        </Badge>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </Panel>

          {matched > PAGE_SIZE && (
            <div className="flex flex-wrap items-center justify-between gap-2" role="group" aria-label="规则分页">
              <span className="zrcin-nums font-mono text-[11px] text-ink-3">第 {page} / {pageCount} 页</span>
              <div className="flex items-center gap-1.5">
                <Button size="xs" variant="outline" disabled={!hasPrev} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
                  <ChevronLeft className="h-3.5 w-3.5" /> 上一页
                </Button>
                <Button size="xs" variant="outline" disabled={!hasNext} onClick={() => setOffset(offset + PAGE_SIZE)}>
                  下一页 <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Right rail: pinned beside the scrolling rule list on wide screens, a
            full-width stacked row below xl. The page body owns the scroll, so
            sticky alone is not enough — self-start stops the grid stretching
            the rail to the list's height (a stretched sticky box has nowhere
            to stick), and the height cap lets a long rule body scroll inside
            the rail instead of pushing the import form out of the viewport.
            top-0 is measured against the scroll container's content box, which
            already sits below pageBodyPad: the resting position is exactly the
            rail's initial line, so pinning never shifts it. max-w + auto
            margin keep it flush with the page's right edge. */}
        <div className="zrcin-scroll min-w-0 w-full space-y-3 lg:sticky lg:top-0 lg:ml-auto lg:max-w-[28rem] lg:self-start lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto">
          {draft ? (
            <Panel title={draft.path ? '编辑规则' : '新增规则'} bodyClassName="space-y-3">
              {kind === 'finger' && !draft.path && (
                <Field label="分类" hint="规则目录下 fingers/ 的一级目录，也就是这条指纹的 tag">
                  <Input
                    value={draft.category}
                    onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                    className="font-mono text-[12px]"
                    disabled={busy}
                    aria-label="指纹分类"
                  />
                </Field>
              )}
              <Field label="内容" hint={kind === 'poc' ? '带 id 的单个模板；finger 写 scan 该对哪些指纹跑它' : '指纹列表，每条有 name 和 rule'}>
                <Textarea
                  value={draft.content}
                  onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                  rows={18}
                  className="zrcin-break font-mono text-[12px] leading-5"
                  disabled={busy}
                  aria-label="规则内容"
                  spellCheck={false}
                />
              </Field>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button size="sm" onClick={save} disabled={busy || !draft.content.trim()} aria-busy={busy}>
                  {busy ? <Spinner size="sm" className="h-3.5 w-3.5" /> : <SquarePen className="h-3.5 w-3.5" />}
                  {busy ? '保存中…' : '保存'}
                </Button>
                <Button size="sm" variant="outline" onClick={() => setDraft(null)} disabled={busy}>取消</Button>
              </div>
            </Panel>
          ) : current ? (
            <Panel title={current.name} extra={originBadge} bodyClassName="space-y-3">
              {/* The whole detail body is a disclosure. First paint shows only
                  this labelled switch; picking a row opens it too. */}
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-full justify-start"
                onClick={() => setOpenDetail(detailOpen ? '' : currentKey)}
                aria-expanded={detailOpen}
                aria-controls={detailOpen ? 'rule-detail-content' : undefined}
                title={detailOpen ? '收起详情' : '展开详情'}
                data-testid="rule-detail-toggle"
              >
                <ChevronDown
                  className={'h-3.5 w-3.5 shrink-0 text-ink-3 transition-transform motion-reduce:transition-none' + (detailOpen ? '' : ' -rotate-90')}
                  aria-hidden="true"
                />
                {detailOpen ? '收起详情' : '展开详情'}
              </Button>
              {detailOpen && (
                <div id="rule-detail-content" data-testid="rule-detail-content" className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {verdict && <Badge size="sm" variant={RULE_BADGE[verdict.status]}>{verdict.label}</Badge>}
                    {current.covers_builtin && <Badge size="sm" variant="warning">覆盖内置</Badge>}
                    {current.kind === 'poc' && current.severity && (
                      <Badge size="sm" variant={severityVariant(current.severity)} className="shrink-0">{severityLabel(current.severity)}</Badge>
                    )}
                    {current.protocol && <span className="font-mono text-[11px] text-ink-3">{current.protocol}</span>}
                    {current.tags?.map(tag => <Badge key={tag} size="sm" variant="outline">{tag}</Badge>)}
                  </div>
                  <div className="zrcin-break font-mono text-[11px] leading-4 text-ink-3">
                    {current.id ? `${current.id} · ` : ''}{current.path}{current.size ? ` · ${fmtBytes(current.size)}` : ''}
                  </div>
                  {current.reason && <p className="zrcin-break text-[12px] leading-5 text-ink-2">{current.reason}</p>}
                  {current.cves && current.cves.length > 0 && (
                    <p className="zrcin-break font-mono text-[11px] leading-4 text-ink-3">
                      CVE：{current.cves.join('、')}
                    </p>
                  )}
                  {current.kind === 'poc' && (
                    // What the scan pipeline selects this POC by. No built-in POC
                    // names a fingerprint, so this line matters most for a rule
                    // the operator has just added.
                    <p className="text-[12px] leading-5 text-ink-2">
                      {current.fingers?.length
                        ? <>对命中这些指纹的目标运行：{current.fingers.join('、')}</>
                        : '未绑定指纹，scan 不会自动选它，只有直接调用 neutron 时才跑'}
                    </p>
                  )}
                  {content.error && (
                    <div role="alert">
                      <Callout tone="destructive" icon={<TriangleAlert className="h-4 w-4" />}>{content.error}</Callout>
                    </div>
                  )}
                  {content.loading && !content.data && (
                    <div className="flex items-center gap-2 text-[12px] text-ink-3">
                      <Spinner size="sm" className="h-3.5 w-3.5" />读取中
                    </div>
                  )}
                  {content.data && (
                    <pre className="zrcin-break max-h-[60vh] overflow-auto rounded-lg bg-muted px-3 py-2 font-mono text-[12px] leading-5 whitespace-pre-wrap text-ink">
                      {content.data.content}
                    </pre>
                  )}
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {/* Destructive leads the cluster: it must not sit beside the
                        primary action it can be mistaken for at speed. */}
                    {current.origin === 'instance' && (
                      <Button size="sm" variant="ghost" className="mr-2 text-ink-2 hover:text-destructive" disabled={busy} onClick={remove} aria-label="删除规则">
                        <Trash2 className="h-3.5 w-3.5" />删除
                      </Button>
                    )}
                    {current.origin === 'instance' && (
                      <Button size="sm" variant="outline" disabled={busy || !content.data} onClick={startEdit}>
                        <SquarePen className="h-3.5 w-3.5" />编辑
                      </Button>
                    )}
                    {current.origin === 'builtin' && (
                      <Button size="sm" variant="outline" disabled={busy || !content.data} onClick={startCopy}>
                        <FilePlus2 className="h-3.5 w-3.5" />另存为本实例规则
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </Panel>
          ) : null}

          <Panel title="上传规则" bodyClassName="space-y-3">
            <Field label="文件" hint="单个 .yaml / .yml 最大 2 MiB；.zip / .tar.gz 最大 64 MiB，解压后 256 MiB">
              <Input
                type="file"
                accept=".yaml,.yml,.zip,.tar.gz,.tgz"
                onChange={(e) => { setUploadFile(e.target.files?.[0] ?? null); setUploadReport(null) }}
                disabled={busy}
                aria-label="规则文件"
                className="text-[12px]"
              />
            </Field>
            <Field label="指纹分类" hint="指纹文件落 fingers/ 下的一层目录；留空用压缩包内目录，默认 custom">
              <Input
                value={uploadCategory}
                onChange={(e) => setUploadCategory(e.target.value)}
                placeholder="custom"
                className="font-mono text-[12px]"
                disabled={busy}
                aria-label="上传分类"
              />
            </Field>
            {uploadReport && uploadReport.files.length > 0 && (
              <ul role="list" data-testid="rule-upload-report" className="space-y-1.5" aria-label="上传结果">
                {uploadReport.files.map((f, i) => (
                  <li key={i} className="flex items-start gap-2 text-[12px] leading-5">
                    <Badge size="sm" variant={UPLOAD_BADGE[f.action]} className="shrink-0">{UPLOAD_LABEL[f.action]}</Badge>
                    <span className="min-w-0 zrcin-break">
                      <span className="font-mono text-ink-2">{f.source}</span>
                      {f.target && f.target !== f.source && <> → <span className="font-mono text-ink-3">{f.target}</span></>}
                      {f.reason && <span className="text-ink-3">（{f.reason}）</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex justify-end gap-2">
              {uploadReport && uploadReport.conflicts > 0 && uploadFile && (
                <Button size="sm" data-testid="rule-upload-overwrite" onClick={() => runUpload(true)} disabled={busy} aria-busy={busy}>
                  {busy ? '覆盖中…' : '覆盖冲突并重传'}
                </Button>
              )}
              <Button size="sm" variant="outline" data-testid="rule-upload" onClick={() => runUpload(false)} disabled={busy || !uploadFile} aria-busy={busy}>
                {busy ? <Spinner size="sm" className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />}
                {busy ? '上传中…' : '上传'}
              </Button>
            </div>
          </Panel>

          <Panel title="按路径导入" bodyClassName="space-y-3">
            <Field label="文件或目录" hint="相对 <data> 目录，或绝对路径；目录会递归导入">
              <Input
                id="rule-import-path"
                value={importPath}
                onChange={(e) => setImportPath(e.target.value)}
                placeholder="templates/neutron"
                className="font-mono text-[12px]"
                disabled={busy}
                aria-label="规则文件或目录"
              />
            </Field>
            <div className="flex justify-end">
              <Button size="sm" variant="outline" onClick={runImport} disabled={busy || !importPath.trim()} aria-busy={busy}>
                {busy ? <Spinner size="sm" className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />}
                {busy ? '导入中…' : '导入'}
              </Button>
            </div>
          </Panel>

          <RuleSourcePanel />
        </div>
      </div>
    </Page>
  )
}
