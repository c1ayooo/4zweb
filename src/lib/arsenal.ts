import type { ToolCatalog } from './types.ts'

/**
 * The engine's `arsenal list` output, parsed for display. The contract is the
 * engine's own table (`status name [org] description`, a trailing
 * `n/m installed` line): rows the parser cannot read are counted and shown,
 * never dropped silently — a format drift must be visible, not quiet.
 */
export interface ArsenalRow {
  name: string
  installed: boolean
  version?: string
  org?: string
  description?: string
}

export interface ArsenalCatalog {
  rows: ArsenalRow[]
  installed: number
  total: number
  /** Non-empty non-totals lines the parser could not read (format drift). */
  unparsed: string[]
}

const LINE = /^\s*(\*)?\s*(v[0-9][\w.\-]*)?\s*([A-Za-z0-9][\w.\-]*)\s+\[([^\]]*)\]\s*(.*)$/
const TOTALS = /^(\d+)\/(\d+)\s+installed$/

export function parseArsenalList(text: string): ArsenalCatalog {
  const out: ArsenalCatalog = { rows: [], installed: 0, total: 0, unparsed: [] }
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    const totals = TOTALS.exec(line)
    if (totals) {
      out.installed = Number(totals[1])
      out.total = Number(totals[2])
      continue
    }
    const m = LINE.exec(line)
    if (!m) {
      out.unparsed.push(line)
      continue
    }
    const version = m[2] ? m[2].replace(/^v/, '') : undefined
    const org = m[4].trim()
    out.rows.push({
      name: m[3],
      installed: m[1] === '*',
      version: m[1] === '*' ? version : undefined,
      org: org || undefined,
      description: m[5].trim() || undefined,
    })
  }
  return out
}

/** What the toolbox panel renders for one catalog read. */
export type ArsenalView =
  | { kind: 'loading' }
  | { kind: 'live'; catalog: ArsenalCatalog }
  | { kind: 'unavailable'; reason: string }

export function arsenalView(view: ToolCatalog | null | undefined, readError?: string): ArsenalView {
  if (readError) return { kind: 'unavailable', reason: `读取失败：${readError}` }
  if (!view) return { kind: 'loading' }
  if (view.state === 'unavailable') return { kind: 'unavailable', reason: view.error || '原因未记录' }
  return { kind: 'live', catalog: parseArsenalList(view.output ?? '') }
}

/** One operator-initiated install/update and its verbatim engine answer. */
export interface ArsenalActionState {
  /** The tool an action is running for, if any. */
  busy: string | null
  /** The last finished action, shown until the next one starts. */
  result: {
    verb: 'install' | 'update'
    tool: string
    state: 'connected' | 'unavailable'
    output?: string
    error?: string
  } | null
}
