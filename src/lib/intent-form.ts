/**
 * The create-intent form's audit fields: the option list, the request shape
 * and the pre-submit validation.
 *
 * The validation messages are the create API's rejection reasons verbatim
 * (internal/api createIntent), so the dialog and the server refuse an illegal
 * target with the same sentence and the operator never learns two wordings.
 * The accepted Git shapes mirror the Go rule (model.AuditTarget.Validate):
 * http(s)://, ssh:// or the scp-like [user@]host:path.
 */

export type AuditTargetKind = 'node_path' | 'git_url' | 'binary_path'

/** One control decides both the type and, for audit, the target form. */
export const INTENT_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: 'plain', label: '普通' },
  { value: 'audit_node_path', label: '审计 · 节点上的路径' },
  { value: 'audit_git_url', label: '审计 · Git 地址' },
  { value: 'audit_binary_path', label: '审计 · 二进制样本路径' },
]

export const AUDIT_TARGET_LABELS: Record<AuditTargetKind, string> = {
  node_path: '节点上的路径',
  git_url: 'Git 地址',
  binary_path: '二进制样本路径',
}

export const AUDIT_TARGET_PLACEHOLDERS: Record<AuditTargetKind, string> = {
  node_path: '/srv/app-src',
  git_url: 'https://example.com/org/app.git',
  binary_path: '/samples/app.exe',
}

/** The type picker value split into the request's kind and target kind. A
 *  plain choice has no target; the dialog only reads the target kind when
 *  audit is true, so the plain split names the first form as a neutral value. */
export function intentTypeFromPicker(value: string): { audit: boolean; targetKind: AuditTargetKind } {
  if (value === 'plain') return { audit: false, targetKind: 'node_path' }
  return { audit: true, targetKind: value.replace(/^audit_/, '') as AuditTargetKind }
}

/** The create-request body for one target: the field name is the kind, so
 *  exactly one of the three optional fields is set. */
export function auditTargetRequest(kind: AuditTargetKind, value: string): Partial<Record<AuditTargetKind, string>> {
  return { [kind]: value.trim() }
}

/** null means the target is acceptable; otherwise it is the reason text. */
export function validateAuditTarget(kind: AuditTargetKind, value: string): string | null {
  const v = value.trim()
  if (v === '') {
    return '审计目标三选一：node_path / git_url / binary_path 必须恰好填一个'
  }
  if (kind === 'git_url' && !isGitURL(v)) {
    return `git_url 只接受 http(s):// 或 ssh 形态的 Git 地址：${v}`
  }
  return null
}

function isGitURL(s: string): boolean {
  if (s.startsWith('https://') || s.startsWith('http://') || s.startsWith('ssh://')) return true
  if (s.includes('://')) return false
  const i = s.indexOf(':')
  if (i <= 0 || i === s.length - 1) return false
  const host = s.slice(0, i)
  if (host.includes('/')) return false
  const at = host.indexOf('@')
  if (at >= 0) return at > 0 && at < host.length - 1
  return true
}
