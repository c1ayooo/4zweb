import type { AccessEntry } from './types.ts'

/** 登录材料大小上限，与服务端 internal/access 的 MaxMaterial（2 << 20）一致；
 *  改动时两边要一起改。 */
export const MATERIAL_MAX_BYTES = 2 * 1024 * 1024

export function canOperateBrowser(entry: AccessEntry): boolean {
  return entry.kind === 'browser' && entry.lease?.state === 'held' && entry.lease.owner === 'operator' && !entry.lease.run_id && !entry.lease.busy
}

export function browserOccupancyLabel(entry: AccessEntry): string {
  if (!entry.lease) return '空闲'
  if (entry.lease.busy) return '操作进行中'
  if (entry.lease.state === 'recovery') return '待确认恢复'
  return entry.lease.owner === 'operator' ? '操作员占用' : '执行者占用'
}
