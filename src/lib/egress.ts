import type { EgressCurrent } from './types.ts'

/**
 * How the proxy tab renders the node's current egress. The engine's output is
 * shown verbatim — the revision says the console must not rewrite it — and a
 * failed read stays a failed read with its reason, never dressed up as a
 * direct connection.
 */
export type EgressDisplay =
  | { kind: 'loading' }
  | { kind: 'live'; text: string }
  | { kind: 'unavailable'; reason: string }

export function egressDisplay(view: EgressCurrent | null | undefined, readError?: string): EgressDisplay {
  if (readError) return { kind: 'unavailable', reason: `读取失败：${readError}` }
  if (!view) return { kind: 'loading' }
  if (view.state === 'unavailable') return { kind: 'unavailable', reason: view.error || '原因未记录' }
  return { kind: 'live', text: view.output ?? '' }
}
