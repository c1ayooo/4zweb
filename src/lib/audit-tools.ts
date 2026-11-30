/**
 * Audit intents' tool readiness: the requirement face from the shell
 * (GET /api/audit/tools — which target kinds the project uses and what each
 * needs) paired with the console's own display parse of the engine's
 * catalogue (lib/arsenal.ts).
 *
 * The shell never judges readiness: the engine's arsenal has no
 * machine-readable install answer (only the display table), so readiness here
 * is advisory — it drives the toolbox block and a pre-dispatch hint, and a
 * dispatch is never refused on it. Installing stays the operator's explicit
 * action in the toolbox.
 */

import { arsenalView, type ArsenalView } from './arsenal.ts'
import { AUDIT_TARGET_LABELS, type AuditTargetKind } from './intent-form.ts'
import type { Intent, ToolCatalog } from './types.ts'

export interface AuditRequirement {
  kind: AuditTargetKind
  tools: string[]
  notes?: string[]
}

/** The shell's requirement face: presence + the static lists. */
export interface AuditToolNeeds {
  kinds: AuditTargetKind[]
  requirements: AuditRequirement[]
}

export interface AuditToolState {
  name: string
  installed: boolean
  version?: string
}

/** One present kind's readiness. `unknown` says why the catalogue could not
 *  answer; it never claims tools are fine. */
export type AuditKindReadiness =
  | { kind: AuditTargetKind; label: string; state: 'ready'; tools: AuditToolState[]; notes: string[] }
  | { kind: AuditTargetKind; label: string; state: 'missing'; tools: AuditToolState[]; missing: string[]; notes: string[] }
  | { kind: AuditTargetKind; label: string; state: 'unknown'; reason: string; notes: string[] }

/** Readiness rows for the kinds the project uses; nothing for a face without
 *  audit intents, so the toolbox renders no block at all. A required tool the
 *  catalogue does not list counts as not installed — an unlisted tool cannot
 *  be on PATH either. */
export function auditKindReadiness(needs: AuditToolNeeds | null | undefined, view: ArsenalView): AuditKindReadiness[] {
  if (!needs) return []
  const byKind = new Map(needs.requirements.map(req => [req.kind, req]))
  const out: AuditKindReadiness[] = []
  for (const kind of needs.kinds) {
    const req = byKind.get(kind)
    if (!req) continue
    const label = AUDIT_TARGET_LABELS[kind]
    const notes = req.notes ?? []
    if (view.kind !== 'live') {
      const reason = view.kind === 'loading' ? '正在读取工具目录…' : view.reason
      out.push({ kind, label, state: 'unknown', reason, notes })
      continue
    }
    const rows = view.catalog.rows
    const tools: AuditToolState[] = req.tools.map(name => {
      const row = rows.find(candidate => candidate.name === name)
      return row?.installed ? { name, installed: true, version: row.version } : { name, installed: false }
    })
    const missing = tools.filter(tool => !tool.installed).map(tool => tool.name)
    if (missing.length > 0) {
      out.push({ kind, label, state: 'missing', tools, missing, notes })
    } else {
      out.push({ kind, label, state: 'ready', tools, notes })
    }
  }
  return out
}

export type AuditDispatchDecision =
  | { action: 'dispatch' }
  | { action: 'confirm'; title: string; detail: string }

const CONFIRM_AGAIN = '仍要派发请再点一次。'

/** What the 派发 button does for one intent. Plain intents dispatch
 *  untouched. An audit intent aimed at another node confirms once with the
 *  limitation named — the catalogue read is the local node's channel, so its
 *  answer says nothing about that node. Ready dispatches at once; missing or
 *  unverifiable asks for one explicit confirmation naming the missing tools
 *  or the reason. */
export function auditDispatchDecision(
  needs: AuditToolNeeds | null | undefined,
  catalog: ToolCatalog | null | undefined,
  intent: Pick<Intent, 'kind' | 'audit_target' | 'node'>,
): AuditDispatchDecision {
  const target = intent.audit_target
  if (intent.kind !== 'audit' || !target) return { action: 'dispatch' }
  if (intent.node && intent.node !== 'local') {
    return {
      action: 'confirm',
      title: '无法核对审计工具',
      detail: `工具目录只读本机节点，无法核对该节点的工具。${CONFIRM_AGAIN}`,
    }
  }
  const rows = auditKindReadiness(needs, arsenalView(catalog))
  const row = rows.find(candidate => candidate.kind === target.kind)
  if (!row || row.state === 'ready') return { action: 'dispatch' }
  if (row.state === 'unknown') {
    return { action: 'confirm', title: '无法核对审计工具', detail: `工具目录：${row.reason}。${CONFIRM_AGAIN}` }
  }
  return {
    action: 'confirm',
    title: '审计工具未就绪',
    detail: `缺少 ${row.missing.join('、')}。可在执行环境页的工具包目录安装；${CONFIRM_AGAIN}`,
  }
}
