// 执行环境 · 远程操作 · 数据库客户端 (ticket 35-12). One connection's tree,
// its query editor (SQL kinds only), the paged result and the rerunnable
// history. Every reason shown here comes from the module's receipt verbatim;
// this file never invents a level, an error or a write permission.

import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  Database,
  History,
  KeyRound,
  Play,
  RefreshCw,
  Table2,
} from 'lucide-react'
import {
  Badge,
  Button,
  Callout,
  EmptyState,
  Input,
  Skeleton,
  SkeletonList,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  useConfirm,
} from '@cyber/ui'
import { cn } from '@cyber/theme'
import { Panel } from '@/components/Page'
import { api } from '@/lib/api'
import { fmtInt, fmtTime } from '@/lib/format'
import {
  DB_PAGE_SIZE,
  dbBrowseOffset,
  dbCanBrowseNext,
  dbCapabilities,
  dbCellView,
  dbClampPage,
  dbHistoryVerdict,
  dbPageCount,
  dbPageSlice,
  dbStatementPreview,
  dbWriteSwitchConfirm,
  dbWriteSwitchInput,
  type DbCapabilities,
} from '@/lib/database'
import { opsAddress, opsKindMeta } from '@/lib/ops'
import type {
  OpsBrowseResult,
  OpsCatalog,
  OpsCatalogItem,
  OpsConnectionView,
  OpsQueryRecord,
  OpsQueryResult,
  OpsReceipt,
} from '@/lib/types'

interface Reason {
  code?: string
  message: string
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function receiptReason(receipt: OpsReceipt, fallback: string): Reason {
  if (receipt.error) return { code: receipt.error.code, message: receipt.error.message }
  return { message: fallback }
}

function databaseKey(name: string): string {
  return `db:${name}`
}

function tableKey(database: string, schema: string, name: string): string {
  return `table:${database}|${schema}|${name}`
}

export function DatabaseClient({
  row,
  onClose,
  onChanged,
}: {
  row: OpsConnectionView
  onClose: () => void
  onChanged?: (row: OpsConnectionView) => void
}) {
  const caps = dbCapabilities(row.kind)
  const confirm = useConfirm()
  // The parent polls the ledger; keep the revision the writes are based on in
  // step with it so a toggle never sends a stale revision after a refresh.
  const [conn, setConn] = useState(row)
  useEffect(() => {
    setConn(row)
  }, [row.id, row.revision, row.allow_write])

  const [writeBusy, setWriteBusy] = useState(false)
  const [writeError, setWriteError] = useState('')

  const [root, setRoot] = useState<{ data?: OpsCatalog; loading: boolean; error?: string }>({ loading: true })
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [tableCatalogs, setTableCatalogs] = useState<Record<string, OpsCatalog>>({})
  const [columnCatalogs, setColumnCatalogs] = useState<Record<string, OpsCatalog>>({})
  const [treeLoading, setTreeLoading] = useState<Record<string, boolean>>({})
  const [treeErrors, setTreeErrors] = useState<Record<string, string>>({})

  const [pattern, setPattern] = useState('*')
  const [active, setActive] = useState('')
  const [result, setResult] = useState<{ source: 'browse' | 'query'; browse?: OpsBrowseResult; query?: OpsQueryResult } | null>(null)
  const [resultLoading, setResultLoading] = useState(false)
  const [resultError, setResultError] = useState<Reason | null>(null)
  const [browseOffset, setBrowseOffset] = useState(0)
  const [browseTarget, setBrowseTarget] = useState<{ database?: string; schema?: string; table?: string } | null>(null)
  const [queryPage, setQueryPage] = useState(0)
  const [statement, setStatement] = useState('')
  const [tab, setTab] = useState('result')

  const [history, setHistory] = useState<{ records: OpsQueryRecord[]; loading: boolean; error?: string }>({ records: [], loading: true })
  const [rerunning, setRerunning] = useState('')

  const loadRoot = useCallback(async () => {
    setRoot((prev) => ({ ...prev, loading: true, error: undefined }))
    try {
      const out = await api.opsCatalog(conn.id, { level: 'databases' })
      if (out.receipt.ok && out.receipt.catalog) {
        setRoot({ data: out.receipt.catalog, loading: false })
      } else {
        const reason = receiptReason(out.receipt, '目录回执没有内容')
        setRoot({ loading: false, error: reason.message })
      }
    } catch (err) {
      setRoot({ loading: false, error: errorText(err) })
    }
  }, [conn.id])

  const loadHistory = useCallback(async () => {
    if (!caps.query) return
    setHistory((prev) => ({ ...prev, loading: true, error: undefined }))
    try {
      const out = await api.opsQueryHistory(conn.id)
      setHistory({ records: out.queries, loading: false })
    } catch (err) {
      setHistory((prev) => ({ ...prev, loading: false, error: errorText(err) }))
    }
  }, [caps.query, conn.id])

  useEffect(() => {
    void loadRoot()
  }, [loadRoot])

  useEffect(() => {
    void loadHistory()
  }, [loadHistory])

  async function loadTables(database: string) {
    const key = databaseKey(database)
    setTreeLoading((prev) => ({ ...prev, [key]: true }))
    setTreeErrors((prev) => ({ ...prev, [key]: '' }))
    try {
      const out = await api.opsCatalog(conn.id, { level: 'tables', database })
      if (out.receipt.ok && out.receipt.catalog) {
        setTableCatalogs((prev) => ({ ...prev, [key]: out.receipt.catalog as OpsCatalog }))
      } else {
        const reason = receiptReason(out.receipt, '表目录回执没有内容')
        setTreeErrors((prev) => ({ ...prev, [key]: reason.message }))
      }
    } catch (err) {
      setTreeErrors((prev) => ({ ...prev, [key]: errorText(err) }))
    } finally {
      setTreeLoading((prev) => ({ ...prev, [key]: false }))
    }
  }

  async function loadColumns(database: string, schema: string, name: string) {
    const key = tableKey(database, schema, name)
    setTreeLoading((prev) => ({ ...prev, [key]: true }))
    setTreeErrors((prev) => ({ ...prev, [key]: '' }))
    try {
      const out = await api.opsCatalog(conn.id, { level: 'columns', database, schema, table: name })
      if (out.receipt.ok && out.receipt.catalog) {
        setColumnCatalogs((prev) => ({ ...prev, [key]: out.receipt.catalog as OpsCatalog }))
      } else {
        const reason = receiptReason(out.receipt, '列目录回执没有内容')
        setTreeErrors((prev) => ({ ...prev, [key]: reason.message }))
      }
    } catch (err) {
      setTreeErrors((prev) => ({ ...prev, [key]: errorText(err) }))
    } finally {
      setTreeLoading((prev) => ({ ...prev, [key]: false }))
    }
  }

  function toggleDatabase(name: string) {
    if (caps.pattern) {
      void showBrowse({ database: name, table: pattern || '*' })
      return
    }
    const key = databaseKey(name)
    const open = !expanded[key]
    setExpanded((prev) => ({ ...prev, [key]: open }))
    if (open && !tableCatalogs[key] && !treeLoading[key]) void loadTables(name)
  }

  function toggleTable(database: string, schema: string, name: string) {
    const key = tableKey(database, schema, name)
    const open = !expanded[key]
    setExpanded((prev) => ({ ...prev, [key]: open }))
    if (open && !columnCatalogs[key] && !treeLoading[key]) void loadColumns(database, schema, name)
  }

  async function showBrowse(target: { database?: string; schema?: string; table?: string }) {
    setActive(target.table ? tableKey(target.database ?? '', target.schema ?? '', target.table) : target.database ?? '')
    setBrowseTarget(target)
    setBrowseOffset(0)
    await fetchBrowse(target, 0)
  }

  async function fetchBrowse(target: { database?: string; schema?: string; table?: string }, offset: number) {
    setResultLoading(true)
    setResultError(null)
    setTab('result')
    try {
      const out = await api.opsBrowse(conn.id, {
        database: target.database,
        schema: target.schema,
        table: target.table,
        limit: DB_PAGE_SIZE,
        offset,
      })
      if (out.receipt.ok && out.receipt.rows) {
        setResult({ source: 'browse', browse: out.receipt.rows })
        setBrowseOffset(offset)
      } else {
        setResult(null)
        setResultError(receiptReason(out.receipt, '浏览回执没有内容'))
      }
    } catch (err) {
      setResult(null)
      setResultError({ message: errorText(err) })
    } finally {
      setResultLoading(false)
    }
  }

  async function runQuery() {
    const text = statement.trim()
    if (!text || resultLoading) return
    setResultLoading(true)
    setResultError(null)
    setQueryPage(0)
    setTab('result')
    try {
      const out = await api.opsQuery(conn.id, { statement: text })
      if (out.receipt.ok && out.receipt.query) {
        setResult({ source: 'query', query: out.receipt.query })
      } else {
        setResult(null)
        setResultError(receiptReason(out.receipt, '查询回执没有内容'))
      }
    } catch (err) {
      setResult(null)
      setResultError({ message: errorText(err) })
    } finally {
      setResultLoading(false)
      void loadHistory()
    }
  }

  async function rerun(record: OpsQueryRecord) {
    setRerunning(record.id)
    setResultLoading(true)
    setResultError(null)
    setQueryPage(0)
    setTab('result')
    try {
      const out = await api.opsRerunQuery(conn.id, record.id)
      if (out.receipt.ok && out.receipt.query) {
        setResult({ source: 'query', query: out.receipt.query })
      } else {
        setResult(null)
        setResultError(receiptReason(out.receipt, '重跑回执没有内容'))
      }
    } catch (err) {
      setResult(null)
      setResultError({ message: errorText(err) })
    } finally {
      setResultLoading(false)
      setRerunning('')
      void loadHistory()
    }
  }

  async function toggleWrite(next: boolean) {
    const ok = await confirm(dbWriteSwitchConfirm(next))
    if (!ok) return
    setWriteBusy(true)
    setWriteError('')
    try {
      const saved = await api.updateOpsConnection(conn.id, dbWriteSwitchInput(conn, next))
      setConn(saved.connection)
      onChanged?.(saved.connection)
    } catch (err) {
      setWriteError(errorText(err))
    } finally {
      setWriteBusy(false)
    }
  }

  const databaseItems = root.data?.items ?? []
  const browse = result?.source === 'browse' ? result.browse : undefined
  const queryRows = result?.source === 'query' ? result.query?.rows?.rows ?? [] : []
  const queryPages = dbPageCount(queryRows.length)
  const page = dbClampPage(queryPage, queryPages)
  const shownQuery: OpsBrowseResult | undefined =
    result?.source === 'query' && result.query?.rows
      ? { ...result.query.rows, rows: dbPageSlice(result.query.rows.rows, page) }
      : undefined
  const browsePage = Math.floor(browseOffset / DB_PAGE_SIZE)
  const browsePages = browsePage + (dbCanBrowseNext(browse) ? 2 : 1)
  const shownPage = result?.source === 'browse' ? browsePage : page
  const shownPages = result?.source === 'browse' ? browsePages : queryPages
  const shownRows = result?.source === 'browse' ? browse : shownQuery

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={onClose}>
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          返回
        </Button>
        <Badge size="sm" variant="outline">{opsKindMeta(conn.kind).label}</Badge>
        <span className="zrcin-break font-mono text-[13px] font-medium text-ink">{opsAddress(conn)}</span>
        {conn.database && <span className="font-mono text-[11px] text-ink-3">{conn.database}</span>}
        <div className="ml-auto flex items-center gap-2">
          <label className="flex items-center gap-2 text-[12px] text-ink-2">
            <Switch
              checked={conn.allow_write}
              disabled={writeBusy}
              onCheckedChange={(next) => void toggleWrite(next)}
              aria-label="允许写操作"
            />
            允许写操作
          </label>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="刷新库表"
            disabled={root.loading}
            onClick={() => { void loadRoot(); void loadHistory() }}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', root.loading && 'motion-safe:animate-spin')} aria-hidden="true" />
          </Button>
        </div>
      </div>
      {writeError && <Callout tone="destructive">{writeError}</Callout>}

      <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto overscroll-contain lg:grid-cols-[17rem_minmax(0,1fr)] lg:overflow-hidden">
        <Panel
          title={<span className="inline-flex items-center gap-1.5"><Database className="h-3.5 w-3.5" />库表</span>}
          extra={root.data ? <span className="zrcin-nums font-mono text-[11px] text-ink-3">{databaseItems.length} 库</span> : undefined}
          bodyClassName="p-0"
          className="min-h-[14rem] lg:min-h-0 lg:overflow-y-auto"
        >
          {root.loading && <div className="p-3"><SkeletonList count={4} /></div>}
          {root.error && (
            <div className="p-3">
              <Callout tone="destructive">
                {root.error}
                <Button size="xs" variant="outline" className="ml-2" onClick={() => void loadRoot()}>重试</Button>
              </Callout>
            </div>
          )}
          {!root.loading && !root.error && databaseItems.length === 0 && (
            <EmptyState compact icon={Database} title="没有可浏览的库" />
          )}
          {databaseItems.length > 0 && (
            <ul role="list" aria-label="库表" className="divide-y divide-hairline">
              {databaseItems.map((item) => (
                <DatabaseTreeNode
                  key={item.name}
                  caps={caps}
                  database={item}
                  expanded={expanded}
                  tableCatalog={tableCatalogs[databaseKey(item.name)]}
                  columnCatalogs={columnCatalogs}
                  treeLoading={treeLoading}
                  treeErrors={treeErrors}
                  active={active}
                  onToggleDatabase={() => toggleDatabase(item.name)}
                  onToggleTable={(schema, name) => toggleTable(item.name, schema, name)}
                  onBrowse={(schema, name) => void showBrowse({ database: item.name, schema, table: name })}
                />
              ))}
            </ul>
          )}
          {root.data?.note && <p className="border-t border-hairline px-3 py-2 text-[11px] text-ink-3">{root.data.note}</p>}
        </Panel>

        <div className="flex min-h-0 min-w-0 flex-col gap-3">
          {caps.query && (
            <Panel
              title="查询"
              extra={<span className="font-mono text-[11px] text-ink-3">{conn.database || '默认库'}</span>}
              bodyClassName="space-y-2"
            >
              <Textarea
                value={statement}
                onChange={(event) => setStatement(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault()
                    void runQuery()
                  }
                }}
                aria-label="查询语句"
                spellCheck={false}
                placeholder="SELECT 1"
                className="min-h-[84px] font-mono text-[12px]"
                disabled={resultLoading}
              />
              <div className="flex items-center gap-2">
                <Button size="sm" disabled={resultLoading || statement.trim() === ''} onClick={() => void runQuery()}>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  执行
                </Button>
                <span className="text-[11px] text-ink-3">Ctrl/⌘ + Enter</span>
              </div>
            </Panel>
          )}

          {caps.pattern && (
            <Panel title="浏览键" bodyClassName="flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1 space-y-1">
                <span className="block text-[11px] text-ink-3">键模式</span>
                <Input
                  value={pattern}
                  onChange={(event) => setPattern(event.target.value)}
                  aria-label="键模式"
                  spellCheck={false}
                  className="font-mono text-[12px]"
                />
              </label>
              <Button
                size="sm"
                disabled={resultLoading || !browseTarget?.database}
                onClick={() => browseTarget?.database && void showBrowse({ ...browseTarget, table: pattern || '*' })}
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                浏览
              </Button>
            </Panel>
          )}

          {caps.query ? (
            <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
              <div className="flex flex-wrap items-center gap-2">
                <TabsList>
                  <TabsTrigger value="result">结果</TabsTrigger>
                  <TabsTrigger value="history">历史</TabsTrigger>
                </TabsList>
              </div>
              <TabsContent value="result" className="mt-2 flex min-h-0 flex-1 flex-col">
                <DatabaseResultPanel
                  result={result}
                  loading={resultLoading}
                  error={resultError}
                  page={shownPage}
                  pages={shownPages}
                  onPrev={() => {
                    if (result?.source === 'browse' && browseTarget) {
                      void fetchBrowse(browseTarget, dbBrowseOffset('prev', browseOffset))
                    } else {
                      setQueryPage(dbClampPage(page - 1, queryPages))
                    }
                  }}
                  onNext={() => {
                    if (result?.source === 'browse' && browseTarget) {
                      void fetchBrowse(browseTarget, dbBrowseOffset('next', browseOffset))
                    } else {
                      setQueryPage(dbClampPage(page + 1, queryPages))
                    }
                  }}
                  canPrev={result?.source === 'browse' ? browseOffset > 0 : page > 0}
                  canNext={result?.source === 'browse' ? dbCanBrowseNext(result.browse) : page + 1 < queryPages}
                  emptyHint="执行一条查询，或在左侧点一张表浏览数据。"
                  rows={shownRows}
                />
              </TabsContent>
              <TabsContent value="history" className="mt-2 flex min-h-0 flex-1 flex-col">
                <Panel bodyClassName="p-0" className="flex min-h-0 flex-1 flex-col">
                  <div className="min-h-0 flex-1 overflow-y-auto px-3">
                    <DatabaseHistory
                      records={history.records}
                      loading={history.loading}
                      error={history.error}
                      rerunning={rerunning}
                      onRerun={(record) => void rerun(record)}
                      onRetry={() => void loadHistory()}
                    />
                  </div>
                </Panel>
              </TabsContent>
            </Tabs>
          ) : (
            <DatabaseResultPanel
              result={result}
              loading={resultLoading}
              error={resultError}
              page={shownPage}
              pages={shownPages}
              onPrev={() => browseTarget && void fetchBrowse(browseTarget, dbBrowseOffset('prev', browseOffset))}
              onNext={() => browseTarget && void fetchBrowse(browseTarget, dbBrowseOffset('next', browseOffset))}
              canPrev={browseOffset > 0}
              canNext={dbCanBrowseNext(result?.browse)}
              emptyHint={caps.pattern ? '在左侧选一个库，填写键模式后浏览。' : '在左侧点一个集合浏览数据。'}
              rows={result?.source === 'browse' ? result.browse : undefined}
            />
          )}
        </div>
      </div>
    </div>
  )
}

function DatabaseTreeNode({
  caps,
  database,
  expanded,
  tableCatalog,
  columnCatalogs,
  treeLoading,
  treeErrors,
  active,
  onToggleDatabase,
  onToggleTable,
  onBrowse,
}: {
  caps: DbCapabilities
  database: OpsCatalogItem
  expanded: Record<string, boolean>
  tableCatalog?: OpsCatalog
  columnCatalogs: Record<string, OpsCatalog>
  treeLoading: Record<string, boolean>
  treeErrors: Record<string, string>
  active: string
  onToggleDatabase: () => void
  onToggleTable: (schema: string, name: string) => void
  onBrowse: (schema: string, name: string) => void
}) {
  const key = databaseKey(database.name)
  const open = Boolean(expanded[key])
  const hasTables = caps.levels.includes('tables')
  return (
    <li>
      <div className="flex items-center gap-1 px-2 py-1.5">
        {hasTables ? (
          <button
            type="button"
            aria-label={`${open ? '收起' : '展开'} ${database.name}`}
            aria-expanded={open}
            onClick={onToggleDatabase}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-ink-3 hover:bg-surface-2 hover:text-ink"
          >
            <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-90')} aria-hidden="true" />
          </button>
        ) : (
          <KeyRound className="ml-0.5 h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden="true" />
        )}
        <button
          type="button"
          onClick={onToggleDatabase}
          aria-current={!hasTables && active === database.name ? 'true' : undefined}
          aria-label={caps.pattern ? `浏览 ${database.name} 的${caps.objectLabel}` : undefined}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span className="zrcin-break min-w-0 font-mono text-[12px] text-ink">{database.name}</span>
          {database.rows !== undefined && database.rows > 0 && (
            <span className="zrcin-nums ml-auto font-mono text-[10px] text-ink-3">{fmtInt(database.rows)}</span>
          )}
        </button>
      </div>
      {open && hasTables && (
        <>
          {treeLoading[key] && <div className="px-6 py-1"><Skeleton className="h-3 w-32" /></div>}
          {treeErrors[key] && <p className="px-6 py-1 text-[11px] text-destructive">{treeErrors[key]}</p>}
          {tableCatalog && tableCatalog.items.length === 0 && (
            <p className="px-6 py-1 text-[11px] text-ink-3">没有{caps.objectLabel}</p>
          )}
          {tableCatalog && tableCatalog.items.length > 0 && (
            <ul role="list" aria-label={`${database.name} 的${caps.objectLabel}`} className="pb-1">
              {tableCatalog.items.map((item) => (
                <DatabaseTableNode
                  key={tableKey(database.name, item.schema ?? '', item.name)}
                  caps={caps}
                  database={database.name}
                  item={item}
                  expanded={expanded}
                  columnCatalog={columnCatalogs[tableKey(database.name, item.schema ?? '', item.name)]}
                  treeLoading={treeLoading}
                  treeErrors={treeErrors}
                  active={active}
                  onToggle={() => onToggleTable(item.schema ?? '', item.name)}
                  onBrowse={() => onBrowse(item.schema ?? '', item.name)}
                />
              ))}
            </ul>
          )}
          {tableCatalog?.note && <p className="px-6 pb-2 text-[10px] text-ink-3">{tableCatalog.note}</p>}
        </>
      )}
    </li>
  )
}

function DatabaseTableNode({
  caps,
  database,
  item,
  expanded,
  columnCatalog,
  treeLoading,
  treeErrors,
  active,
  onToggle,
  onBrowse,
}: {
  caps: DbCapabilities
  database: string
  item: OpsCatalogItem
  expanded: Record<string, boolean>
  columnCatalog?: OpsCatalog
  treeLoading: Record<string, boolean>
  treeErrors: Record<string, string>
  active: string
  onToggle: () => void
  onBrowse: () => void
}) {
  const key = tableKey(database, item.schema ?? '', item.name)
  const open = Boolean(expanded[key])
  const hasColumns = caps.levels.includes('columns')
  return (
    <li>
      <div className={cn('flex items-center gap-1 py-1 pr-2 pl-6', active === key ? 'bg-primary/[0.09]' : 'hover:bg-surface-2')}>
        {hasColumns ? (
          <button
            type="button"
            aria-label={`${open ? '收起' : '展开'} ${item.name} 的列`}
            aria-expanded={open}
            onClick={onToggle}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-ink-3 hover:text-ink"
          >
            <ChevronRight className={cn('h-3 w-3 transition-transform', open && 'rotate-90')} aria-hidden="true" />
          </button>
        ) : (
          <span className="w-5 shrink-0" />
        )}
        <button type="button" onClick={onBrowse} className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-label={`浏览 ${item.name}`}>
          <Table2 className="h-3 w-3 shrink-0 text-ink-3" aria-hidden="true" />
          <span className="zrcin-break min-w-0 font-mono text-[11px] text-ink">
            {item.schema ? `${item.schema}.${item.name}` : item.name}
          </span>
          {item.rows !== undefined && item.rows > 0 && (
            <span className="zrcin-nums ml-auto font-mono text-[10px] text-ink-3">{fmtInt(item.rows)}</span>
          )}
        </button>
      </div>
      {open && hasColumns && (
        <>
          {treeLoading[key] && <div className="px-9 py-1"><Skeleton className="h-3 w-28" /></div>}
          {treeErrors[key] && <p className="px-9 py-1 text-[11px] text-destructive">{treeErrors[key]}</p>}
          {columnCatalog && columnCatalog.items.length === 0 && <p className="px-9 py-1 text-[11px] text-ink-3">没有列</p>}
          {columnCatalog && columnCatalog.items.length > 0 && (
            <ul role="list" aria-label={`${item.name} 的列`} className="pb-1">
              {columnCatalog.items.map((column) => (
                <li key={column.name} className="flex items-center gap-2 py-0.5 pr-2 pl-9">
                  <span className="zrcin-break min-w-0 font-mono text-[10px] text-ink-2">{column.name}</span>
                  {column.type && <span className="font-mono text-[10px] text-ink-3">{column.type}</span>}
                  {column.nullable && <Badge size="sm" variant="muted">可空</Badge>}
                </li>
              ))}
            </ul>
          )}
          {columnCatalog?.note && <p className="px-9 pb-2 text-[10px] text-ink-3">{columnCatalog.note}</p>}
        </>
      )}
    </li>
  )
}

export function DatabaseResultTable({ result }: { result: OpsBrowseResult }) {
  if (result.rows.length === 0) {
    return <EmptyState compact icon={Table2} title="没有返回行" />
  }
  return (
    <div className="min-h-0 overflow-auto">
      <table className="w-full border-separate border-spacing-0 text-[12px]">
        <thead className="sticky top-0 z-10 bg-surface-2 text-left text-[11px] font-medium text-ink-3">
          <tr>
            {result.columns.map((column, columnIndex) => (
              <th key={`${column}:${columnIndex}`} scope="col" className="border-b border-hairline px-2.5 py-2 font-medium whitespace-nowrap">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.rows.map((cells, rowIndex) => (
            <tr key={rowIndex} className="hover:bg-surface-2/60">
              {result.columns.map((column, cellIndex) => {
                const cell = dbCellView(cells[cellIndex] ?? '')
                return (
                  <td
                    key={`${column}:${cellIndex}`}
                    title={cell.text}
                    aria-label={cell.truncated ? '单元格已截断' : undefined}
                    className="max-w-[24rem] border-b border-hairline px-2.5 py-1.5 align-top"
                  >
                    <span className="zrcin-break block font-mono text-[11px] text-ink">{cell.text}</span>
                    {cell.truncated && <span className="mt-0.5 block font-mono text-[10px] text-warning">截断</span>}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {result.note && <p className="border-t border-hairline px-3 py-2 text-[11px] text-ink-3">{result.note}</p>}
    </div>
  )
}

function DatabaseResultPanel({
  result,
  loading,
  error,
  rows,
  page,
  pages,
  canPrev,
  canNext,
  emptyHint,
  onPrev,
  onNext,
}: {
  result: { source: 'browse' | 'query'; browse?: OpsBrowseResult; query?: OpsQueryResult } | null
  loading: boolean
  error: Reason | null
  rows?: OpsBrowseResult
  page: number
  pages: number
  canPrev: boolean
  canNext: boolean
  emptyHint: string
  onPrev: () => void
  onNext: () => void
}) {
  return (
    <Panel bodyClassName="p-0" className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {loading && <SkeletonList count={5} />}
        {!loading && error && (
          <Callout tone="destructive">
            {error.code && <code className="mr-2 font-mono text-[11px] text-destructive">{error.code}</code>}
            {error.message}
          </Callout>
        )}
        {!loading && !error && !result && (
          <EmptyState icon={Table2} title="还没有结果" description={emptyHint} />
        )}
        {!loading && !error && result?.source === 'query' && result.query && !result.query.read_only && (
          <Callout tone="success">{result.query.note || `影响 ${result.query.affected} 行`}</Callout>
        )}
        {!loading && !error && rows && <DatabaseResultTable result={rows} />}
      </div>
      {!loading && !error && result && rows && (
        <footer className="flex items-center justify-between gap-2 border-t border-hairline px-3 py-2 text-[11px] text-ink-3">
          <span className="zrcin-nums font-mono">第 {page + 1} / {pages} 页</span>
          <div className="flex items-center gap-1.5">
            <Button size="xs" variant="outline" disabled={!canPrev} onClick={onPrev}>上一页</Button>
            <Button size="xs" variant="outline" disabled={!canNext} onClick={onNext}>下一页</Button>
          </div>
        </footer>
      )}
    </Panel>
  )
}

export function DatabaseHistory({
  records,
  loading,
  error,
  rerunning,
  onRerun,
  onRetry,
}: {
  records: OpsQueryRecord[]
  loading: boolean
  error?: string
  rerunning: string
  onRerun: (record: OpsQueryRecord) => void
  onRetry: () => void
}) {
  if (loading) return <div className="p-3"><SkeletonList count={4} /></div>
  if (error) {
    return (
      <div className="p-3">
        <Callout tone="destructive">
          {error}
          <Button size="xs" variant="outline" className="ml-2" onClick={onRetry}>重试</Button>
        </Callout>
      </div>
    )
  }
  if (records.length === 0) {
    return <EmptyState compact icon={History} title="还没有查询" description="执行一次查询后，语句、结果与时间会留在这里，可以重跑。" />
  }
  return (
    <ul role="list" aria-label="查询历史" className="divide-y divide-hairline">
      {records.map((record) => {
        const verdict = dbHistoryVerdict(record)
        return (
          <li key={record.id} className="flex items-start gap-2 py-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge size="sm" variant={verdict.tone === 'destructive' ? 'destructive' : 'outline'}>{verdict.label}</Badge>
                <span className="zrcin-nums font-mono text-[11px] text-ink-3">{fmtTime(record.at)}</span>
                {record.rerun_of && <span className="font-mono text-[10px] text-ink-3">重跑自 {record.rerun_of}</span>}
              </div>
              <p title={record.statement} className="zrcin-break mt-1 font-mono text-[11px] text-ink">
                {dbStatementPreview(record.statement)}
              </p>
              {record.error_message && <p className="mt-0.5 text-[11px] text-destructive">{record.error_message}</p>}
            </div>
            <Button size="xs" variant="outline" disabled={Boolean(rerunning)} onClick={() => onRerun(record)}>
              {rerunning === record.id ? '重跑中…' : '重跑'}
            </Button>
          </li>
        )
      })}
    </ul>
  )
}
