// LLM 账号链的纯函数：分组、状态判定、写体构造。组件（LlmRouteSwitcher、
// AccountManagerDialog）只做渲染与请求，全部决策在这里——可独立测试。
//
// 链的一条不变量由服务端校验：同一连接的号在 keys 数组里必须连续。这里的
// 移动/增删只产出保持连续性的写体；服务端仍是唯一裁判（400 原样上屏）。
import type { LlmRouteConnection, LlmRouteKey, LlmRouteView, LlmRouteWrite } from './types.ts'

export interface RouteKeyRow {
  key: LlmRouteKey
  /** current | standby | cooldown | disabled；pinned 但冷却按 cooldown 显示 */
  state: 'current' | 'standby' | 'cooldown' | 'disabled'
  /** 冷却截止的展示文案（HH:MM）；非冷却为空 */
  cooldownLabel: string
  /** 该号的最近错误（tracker），列表行 title 用 */
  lastError: string
}

export interface RouteGroup {
  connection: LlmRouteConnection
  rows: RouteKeyRow[]
  /** 该组内可用号数（未停用且连接未停用） */
  usable: number
}

/** 连接是否可用：自身未停用。号可用的另一半天在 keyUsable。 */
export function connectionUsable(c: LlmRouteConnection): boolean {
  return !c.disabled
}

function keyUsable(view: LlmRouteView, k: LlmRouteKey): boolean {
  if (k.disabled) return false
  const c = view.connections.find((item) => item.id === k.connection_id)
  return Boolean(c && !c.disabled)
}

function cooldownUntil(view: LlmRouteView, id: string): Date | null {
  const st = view.run.tracker?.[id]
  if (!st?.cooldown_until) return null
  const t = new Date(st.cooldown_until)
  return Number.isNaN(t.getTime()) || t.getTime() <= Date.now() ? null : t
}

function hhmm(t: Date): string {
  return `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`
}

/** 一个号在链上的角色。手动指定（pinned）优先于冷却显示：它仍然是操作员的意图。 */
export function keyRow(view: LlmRouteView, k: LlmRouteKey): RouteKeyRow {
  const current = view.current.key_id === k.id
  const cooling = cooldownUntil(view, k.id)
  let state: RouteKeyRow['state'] = 'standby'
  if (k.disabled || !connectionUsable(view.connections.find((c) => c.id === k.connection_id) ?? { id: '', label: '', base_url: '', model: '' } as LlmRouteConnection)) {
    state = 'disabled'
  } else if (current) {
    state = 'current'
  } else if (cooling) {
    state = 'cooldown'
  }
  return {
    key: k,
    state,
    cooldownLabel: cooling ? hhmm(cooling) : '',
    lastError: view.run.tracker?.[k.id]?.last_error ?? '',
  }
}

/** 按连接分组、保持链序。同一连接的号在链上连续（服务端校验），组内即链内顺序。 */
export function routeGroups(view: LlmRouteView): RouteGroup[] {
  const out: RouteGroup[] = []
  for (const k of view.keys) {
    const last = out[out.length - 1]
    if (last && last.connection.id === k.connection_id) {
      last.rows.push(keyRow(view, k))
    } else {
      const connection = view.connections.find((c) => c.id === k.connection_id) ?? {
        id: k.connection_id, label: k.connection_id, base_url: '', model: '',
      }
      out.push({ connection, rows: [keyRow(view, k)], usable: 0 })
    }
  }
  for (const g of out) {
    g.usable = g.rows.filter((r) => r.state !== 'disabled').length
  }
  return out
}

/** 可用号总数（页头 +N 与「是否渲染入口」都读它）。 */
export function usableCount(view: LlmRouteView): number {
  return view.keys.filter((k) => keyRow(view, k).state !== 'disabled').length
}

/** 写体基座：读面整体回传，secret 一律留空（保留已存值）。 */
export function writeBody(view: LlmRouteView, patch: { pinned?: string; strict_pin?: boolean }): LlmRouteWrite {
  return {
    connections: view.connections.map((c) => ({ ...c })),
    keys: view.keys.map((k) => ({
      id: k.id, connection_id: k.connection_id, label: k.label, disabled: k.disabled,
    })),
    pinned: patch.pinned ?? view.pinned ?? '',
    strict_pin: patch.strict_pin ?? view.strict_pin ?? false,
  }
}

export function pinBody(view: LlmRouteView, keyID: string): LlmRouteWrite {
  return writeBody(view, { pinned: keyID })
}

/** 恢复自动：清掉手动指定（严格钉住随之失效）。 */
export function autoBody(view: LlmRouteView): LlmRouteWrite {
  return writeBody(view, { pinned: '', strict_pin: false })
}

/** 开/关严格钉住：只在手动指定时有意义（服务端校验 pinned 非空）。 */
export function strictBody(view: LlmRouteView, on: boolean): LlmRouteWrite {
  return writeBody(view, { pinned: view.pinned ?? '', strict_pin: on })
}

/** 组内上移/下移：交换 keys 数组里的相邻两项（同连接连续性天然保持）。 */
export function moveKey(view: LlmRouteView, keyID: string, dir: -1 | 1): LlmRouteWrite {
  const keys = view.keys.map((k) => ({ ...k }))
  const i = keys.findIndex((k) => k.id === keyID)
  const j = i + dir
  if (i >= 0 && j >= 0 && j < keys.length && keys[i].connection_id === keys[j].connection_id) {
    ;[keys[i], keys[j]] = [keys[j], keys[i]]
  }
  return { connections: view.connections.map((c) => ({ ...c })), keys, pinned: view.pinned ?? '' }
}

/** 停用/恢复：只翻转该号，其余原样。 */
export function toggleKey(view: LlmRouteView, keyID: string, disabled: boolean): LlmRouteWrite {
  const keys = view.keys.map((k) => (k.id === keyID ? { ...k, disabled } : { ...k }))
  // 停用被指定的号时服务端会清 pinned；写体同步带上，避免一次多余的往返。
  const pinned = view.pinned === keyID && disabled ? '' : view.pinned ?? ''
  return { connections: view.connections.map((c) => ({ ...c })), keys, pinned }
}

/** 追加一个号：挂在它所属连接的块尾（连续性）；新号必须带 secret。 */
export function appendKey(
  view: LlmRouteView,
  entry: { connectionId: string; label: string; apiKey: string },
): LlmRouteWrite {
  const id = nextKeyID(view)
  const keys: LlmRouteWrite['keys'] = view.keys.map((k) => ({
    id: k.id, connection_id: k.connection_id, label: k.label, disabled: k.disabled,
  }))
  let at = keys.length
  for (let i = keys.length - 1; i >= 0; i--) {
    if (keys[i].connection_id === entry.connectionId) {
      at = i + 1
      break
    }
  }
  keys.splice(at, 0, { id, connection_id: entry.connectionId, label: entry.label, api_key: entry.apiKey })
  return { connections: view.connections.map((c) => ({ ...c })), keys, pinned: view.pinned ?? '' }
}

/** 新号 id：k + 十进制序号，避开已占用的。 */
export function nextKeyID(view: LlmRouteView): string {
  let n = view.keys.length + 1
  const taken = new Set(view.keys.map((k) => k.id))
  while (taken.has(`k${n}`)) n++
  return `k${n}`
}

/** 删除一个号（管理弹窗用）：新连接在弹窗草稿里，这里只处理已保存的文档。 */
export function removeKey(view: LlmRouteView, keyID: string): LlmRouteWrite {
  const keys = view.keys.filter((k) => k.id !== keyID)
  const pinned = view.pinned === keyID ? '' : view.pinned ?? ''
  return { connections: view.connections.map((c) => ({ ...c })), keys, pinned }
}

/** 追加一条连接 + 它的第一个号（管理弹窗用）。 */
export function appendConnection(
  view: LlmRouteView,
  entry: {
    label: string
    baseURL: string
    provider: string
    model: string
    keyLabel: string
    apiKey: string
  },
): LlmRouteWrite {
  const id = nextConnectionID(view)
  const keyID = nextKeyID(view)
  return {
    connections: [
      ...view.connections.map((c) => ({ ...c })),
      {
        id,
        label: entry.label,
        base_url: entry.baseURL,
        provider: entry.provider,
        model: entry.model,
      },
    ],
    keys: [
      ...view.keys.map((k) => ({ ...k })),
      { id: keyID, connection_id: id, label: entry.keyLabel, api_key: entry.apiKey },
    ],
    pinned: view.pinned ?? '',
  }
}

function nextConnectionID(view: LlmRouteView): string {
  let n = view.connections.length + 1
  const taken = new Set(view.connections.map((c) => c.id))
  while (taken.has(`conn-${n}`)) n++
  return `conn-${n}`
}

/** 页头触发器的文案：当前号名 + 备用数。 */
export function triggerLabel(view: LlmRouteView): string {
  const label = view.current.label || view.current.key_id || ''
  const spare = usableCount(view) - 1
  return spare > 0 ? `${label} +${spare}` : label
}
