// Remote-operation connections (4zops): grouping, labels, probe reading and the
// one form→API mapping. The view stays presentational; these helpers are the
// testable part.

import type {
  OpsAuth,
  OpsConnectionInput,
  OpsConnectionView,
  OpsCredentialFact,
  OpsKind,
  OpsProbeRecord,
  OpsSource,
  OpsTLS,
} from './types.ts'

export interface OpsKindMeta {
  value: OpsKind
  label: string
  group: 'ssh' | 'database'
  port: number
}

export const OPS_KINDS: readonly OpsKindMeta[] = [
  { value: 'ssh', label: 'SSH', group: 'ssh', port: 22 },
  { value: 'mysql', label: 'MySQL', group: 'database', port: 3306 },
  { value: 'postgres', label: 'PostgreSQL', group: 'database', port: 5432 },
  { value: 'mssql', label: 'SQL Server', group: 'database', port: 1433 },
  { value: 'redis', label: 'Redis', group: 'database', port: 6379 },
  { value: 'mongodb', label: 'MongoDB', group: 'database', port: 27017 },
]

export function opsKindMeta(kind: OpsKind): OpsKindMeta {
  return OPS_KINDS.find((meta) => meta.value === kind) ?? OPS_KINDS[0]
}

export function opsIsSSH(kind: OpsKind): boolean {
  return opsKindMeta(kind).group === 'ssh'
}

export function opsAuthLabel(auth: OpsAuth): string {
  return auth === 'key' ? '私钥' : '口令'
}

/** Only MongoDB's driver dials TLS; the other kinds have no transport choice to
 *  show, so the field stays off their forms and details. */
export function opsHasTLS(kind: OpsKind): boolean {
  return kind === 'mongodb'
}

export const OPS_TLS_MODES: readonly { value: OpsTLS; label: string }[] = [
  { value: 'off', label: '关闭（直连）' },
  { value: 'verify', label: '校验证书' },
  { value: 'skip-verify', label: '不校验证书（自签靶场）' },
]

export function opsTLSLabel(tls: OpsTLS): string {
  return OPS_TLS_MODES.find((mode) => mode.value === tls)?.label ?? OPS_TLS_MODES[0].label
}

/** The two groups the page always talks about; each group keeps the order the
 *  ledger returned (List is oldest first, so the API's order is authoritative). */
export function opsGroups(rows: OpsConnectionView[]): { ssh: OpsConnectionView[]; database: OpsConnectionView[] } {
  const ssh: OpsConnectionView[] = []
  const database: OpsConnectionView[] = []
  for (const row of rows) (opsIsSSH(row.kind) ? ssh : database).push(row)
  return { ssh, database }
}

export function opsAddress(row: Pick<OpsConnectionView, 'host' | 'port'>): string {
  return `${row.host}:${row.port}`
}

export function opsSourceLabel(source: OpsSource): string {
  if (source.kind === 'fact') return source.fact_id ? `事实 ${source.fact_id}` : '事实'
  return source.operator ? `手工 · ${source.operator}` : '手工'
}

export function opsSourceStateLabel(state?: string): string {
  switch (state) {
    case 'withdrawn':
      return '事实已撤回'
    case 'deleted':
      return '事实已删除'
    case 'rejected':
      return '事实已拒绝'
    default:
      return ''
  }
}

export interface OpsProbeReading {
  label: string
  detail: string
  tone: 'muted' | 'success' | 'destructive'
}

/** What the list and detail say about the last probe. An absent record is
 *  exactly "未探测", never a fabricated success. */
export function opsProbeReading(last?: OpsProbeRecord): OpsProbeReading {
  if (!last) return { label: '未探测', detail: '', tone: 'muted' }
  if (!last.ok) {
    return {
      label: last.error_code ? `失败 · ${last.error_code}` : '失败',
      detail: last.error_message ?? '',
      tone: 'destructive',
    }
  }
  return {
    label: '已探测',
    detail: last.fingerprint || last.version || '',
    tone: 'success',
  }
}

export interface OpsForm {
  kind: OpsKind
  host: string
  port: string
  username: string
  auth: OpsAuth
  database: string
  fingerprint: string
  allowWrite: boolean
  tls: OpsTLS
  password: string
  privateKey: string
  passphrase: string
  revision?: number
  factID?: string
}

export function emptyOpsForm(prefill?: Pick<OpsCredentialFact, 'id' | 'host' | 'username'>): OpsForm {
  return {
    kind: 'ssh',
    host: prefill?.host ?? '',
    port: '22',
    username: prefill?.username ?? '',
    auth: 'password',
    database: '',
    fingerprint: '',
    allowWrite: false,
    tls: 'off',
    password: '',
    privateKey: '',
    passphrase: '',
    factID: prefill?.id,
  }
}

export function formFromConnection(row: OpsConnectionView): OpsForm {
  return {
    kind: row.kind,
    host: row.host,
    port: String(row.port),
    username: row.username ?? '',
    auth: row.auth,
    database: row.database ?? '',
    fingerprint: row.fingerprint ?? '',
    allowWrite: row.allow_write,
    tls: row.tls ?? 'off',
    password: row.credential?.password ?? '',
    privateKey: row.credential?.private_key ?? '',
    passphrase: row.credential?.passphrase ?? '',
    revision: row.revision,
  }
}

/** The button's enabled state. Field-level prose is the server's: this only
 *  stops an empty submit, so no second wording can drift from the API. */
export function opsFormReady(form: OpsForm): boolean {
  const port = Number(form.port)
  return form.host.trim() !== '' && Number.isInteger(port) && port >= 1 && port <= 65535
}

/** Form → the one manual create/update shape. Credentials stay explicit;
 *  `auth` for a database kind is always password. */
export function opsFormInput(form: OpsForm, preserveEmptyCredential = false): OpsConnectionInput {
  const ssh = opsIsSSH(form.kind)
  const credential = {
    password: ssh && form.auth === 'key' ? '' : form.password,
    private_key: ssh && form.auth === 'key' ? form.privateKey : '',
    passphrase: ssh && form.auth === 'key' ? form.passphrase : '',
  }
  // On edit, an untouched empty secret block means "keep the sealed one"; the
  // API treats a missing credential object exactly that way.
  const sendCredential = !(preserveEmptyCredential && credential.password === '' && credential.private_key === '' && credential.passphrase === '')
  return {
    kind: form.kind,
    host: form.host.trim(),
    port: Number(form.port),
    username: form.username.trim() || undefined,
    auth: ssh ? form.auth : 'password',
    database: ssh ? '' : form.database.trim(),
    fingerprint: ssh ? form.fingerprint.trim() : '',
    allow_write: ssh ? false : form.allowWrite,
    tls: opsHasTLS(form.kind) ? form.tls : 'off',
    revision: form.revision,
    fact_id: form.factID,
    credential: sendCredential ? credential : undefined,
  }
}

/** Copy values are joined so one button copies the whole secret, including the
 *  key's line breaks, without the UI trimming it. */
export function opsPassword(row: OpsConnectionView): string {
  return row.credential?.password ?? ''
}

export function opsPrivateKey(row: OpsConnectionView): string {
  return row.credential?.private_key ?? ''
}

/** One confirmation copy for the only destructive ledger action: it states
 *  plainly that the target is untouched and that the sealed row is what goes. */
export function opsDeleteConfirm(): { title: string; description: string; confirmLabel: string; destructive: boolean } {
  return {
    title: '从台账删除这条连接？',
    description: '只删除台账中的这一行（含封存的凭据记录）；目标主机与数据库本身不受影响。',
    confirmLabel: '删除记录',
    destructive: true,
  }
}
