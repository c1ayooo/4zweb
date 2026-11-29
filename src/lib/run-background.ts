import type { RunBackgroundSession, RunBackgroundUnresolved } from './types.ts'

export type BackgroundStatusKind = 'running' | 'success' | 'error' | 'info'

/**
 * Maps the node registry's session state to a status kind. The engine's states
 * are its proc registry's (`running`, terminal states with a kill cause), so
 * the mapping is defensive: an unknown state is info, never invented into a
 * verdict.
 */
export function backgroundStatusKind(session: RunBackgroundSession): BackgroundStatusKind {
  const state = (session.state ?? '').toLowerCase()
  if (state === 'running') return 'running'
  if (state === 'exited' || state === 'completed' || session.kill_cause === 'completed') return 'success'
  if (state === 'killed' || state === 'failed' || state === 'error') return 'error'
  return 'info'
}

/** Exit code and why the session left, as one line; empty while running. */
export function backgroundExitText(session: RunBackgroundSession): string {
  const parts: string[] = []
  if (session.exit_code !== undefined) parts.push(`退出码 ${session.exit_code}`)
  if (session.kill_cause) parts.push(session.kill_cause)
  return parts.join(' · ')
}

/**
 * The unresolved line: journal-attributed sessions the node's registry no
 * longer holds. They exited and were dropped, or the host restarted — either
 * way the panel says so instead of showing a live row that does not exist.
 */
export function backgroundUnresolvedText(unresolved: RunBackgroundUnresolved[]): string {
  if (unresolved.length === 0) return ''
  return `另有 ${unresolved.length} 个已登记的后台会话不在节点注册表里（已退场被清走，或宿主重启过）：${unresolved
    .map((entry) => (entry.name ? `${entry.name} (${entry.id})` : entry.id))
    .join('、')}。`
}

/** Only a running session is killable; an exited one needs no termination. */
export function backgroundKillable(session: RunBackgroundSession): boolean {
  return backgroundStatusKind(session) === 'running'
}
