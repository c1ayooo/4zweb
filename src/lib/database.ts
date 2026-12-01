// The database client's testable reading: what each connection kind really
// supports, how a paged result is read, and the one write-switch request shape.
// The server owns validation and error prose; these helpers never invent a
// level or rewrite a reason the API already named.

import type {
  OpsBrowseResult,
  OpsConnectionInput,
  OpsConnectionView,
  OpsKind,
  OpsQueryRecord,
} from './types.ts'

export type DbLevel = 'databases' | 'tables' | 'columns'

export interface DbCapabilities {
  /** True only for kinds whose module driver executes statements. */
  query: boolean
  /** The catalog levels this kind can answer, in tree order. */
  levels: readonly DbLevel[]
  /** The tree's object noun: a table, a collection, or a Redis key. */
  objectLabel: string
  /** Redis browses by key pattern instead of a table name. */
  pattern: boolean
}

/** What the module's drivers actually implement. Redis stops at the database
 *  level (keys are reached by pattern browse); MongoDB has collections and
 *  sampled fields but no SQL executor. No kind gets a level it lacks. */
export function dbCapabilities(kind: OpsKind): DbCapabilities {
  switch (kind) {
    case 'mysql':
    case 'postgres':
    case 'mssql':
      return { query: true, levels: ['databases', 'tables', 'columns'], objectLabel: '表', pattern: false }
    case 'mongodb':
      return { query: false, levels: ['databases', 'tables', 'columns'], objectLabel: '集合', pattern: false }
    case 'redis':
      return { query: false, levels: ['databases'], objectLabel: '键', pattern: true }
    default:
      // An SSH row never opens this client; claiming any level would be a lie.
      return { query: false, levels: [], objectLabel: '—', pattern: false }
  }
}

/** The module's default browse page (`DefaultBrowseLimit`). */
export const DB_PAGE_SIZE = 50

/** The module cuts a cell at `BrowseCellCap` bytes and appends the ellipsis;
 *  seeing it is how a cell says it was cut without inspecting the raw row. */
export function dbCellView(value: string): { text: string; truncated: boolean } {
  return { text: value, truncated: value.length > 0 && value.endsWith('…') }
}

/** One local page of an already-returned row set (queries return at most
 *  `BrowseRowCap` rows and have no server-side offset). */
export function dbPageSlice<T>(rows: readonly T[], page: number, size = DB_PAGE_SIZE): T[] {
  const start = Math.max(0, page) * size
  return rows.slice(start, start + size)
}

export function dbPageCount(total: number, size = DB_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / size))
}

export function dbClampPage(page: number, pages: number): number {
  return Math.min(Math.max(0, page), Math.max(0, pages - 1))
}

/** Browse pages on the server, so the next offset is the current one plus one
 *  page and the previous one never goes negative. */
export function dbBrowseOffset(direction: 'prev' | 'next', offset: number, size = DB_PAGE_SIZE): number {
  return direction === 'next' ? offset + size : Math.max(0, offset - size)
}

/** The server sets `rows_truncated` when it held back a further row, which is
 *  exactly the question "is there a next page". */
export function dbCanBrowseNext(result?: OpsBrowseResult): boolean {
  return Boolean(result?.rows_truncated)
}

export interface DbConfirmCopy {
  title: string
  description: string
  confirmLabel: string
  destructive: boolean
}

/** Both directions of the connection's write switch are explicit decisions:
 *  each names the consequence and the audit line. */
export function dbWriteSwitchConfirm(enabled: boolean): DbConfirmCopy {
  if (enabled) {
    return {
      title: '允许这条连接写目标？',
      description: '开启后，写语句会真正执行并改动目标数据；每次开关都会记账。',
      confirmLabel: '允许写操作',
      destructive: true,
    }
  }
  return {
    title: '关闭这条连接的写操作？',
    description: '关闭后，写语句会被拒绝并回执 write_disabled，直到你再次打开；关闭本身也会记账。',
    confirmLabel: '关闭写操作',
    destructive: false,
  }
}

/** Toggling the switch reuses the normal connection update: the row's revision
 *  goes along for optimistic concurrency, and the sealed credential block is
 *  omitted so it is never re-sent or overwritten. */
export function dbWriteSwitchInput(row: OpsConnectionView, enabled: boolean): OpsConnectionInput {
  return {
    kind: row.kind,
    host: row.host,
    port: row.port,
    username: row.username,
    auth: row.auth,
    database: row.database,
    fingerprint: row.fingerprint,
    allow_write: enabled,
    // The update replaces the whole row, so the transport choice must ride
    // along; omitting it would silently put a TLS MongoDB back on plaintext.
    tls: row.tls,
    revision: row.revision,
  }
}

/** The history line's verdict: a refused or failed statement keeps its code,
 *  a read says so, and a write names the affected rows. */
export function dbHistoryVerdict(record: OpsQueryRecord): {
  label: string
  tone: 'success' | 'destructive'
} {
  if (record.error_code) return { label: `失败 · ${record.error_code}`, tone: 'destructive' }
  if (record.read_only) return { label: '只读', tone: 'success' }
  return { label: `写 · 影响 ${record.affected} 行`, tone: 'success' }
}

/** One history row, collapsed to a single readable line; the full statement
 *  stays available as the row's title. */
export function dbStatementPreview(statement: string, max = 160): string {
  const line = statement.replace(/\s+/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max)}…` : line
}
