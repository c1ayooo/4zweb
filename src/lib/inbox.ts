// Router receipt words (38-01). The backend exposes exactly two transport
// states; "completed" is not one of them and never appears in this module —
// it comes from task.result and the ledger.

export function inboxHostLabel(state: string): string {
  switch (state) {
    case 'running':
      return '运行中'
    case 'degraded':
      return '降级'
    case 'unavailable':
      return '不可用'
    case 'stopped':
      return '已停止'
    default:
      return state || '未知'
  }
}

export function inboxHostVariant(state: string): 'success' | 'warning' | 'muted' {
  switch (state) {
    case 'running':
      return 'success'
    case 'degraded':
      return 'warning'
    default:
      return 'muted'
  }
}

/** Unknown values fall back to "received": nothing may look routed just
 *  because a newer backend added a word. */
export function inboxMessageStateLabel(state: string): string {
  return state === 'routed' ? '已路由' : '已收下'
}

export function inboxMessageStateVariant(state: string): 'info' | 'warning' {
  return state === 'routed' ? 'info' : 'warning'
}
