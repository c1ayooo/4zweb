import type { ProjectDeleteReceipt } from './types'

/**
 * 删除回执的呈现层：每个数据类别一行，只说实际发生的事。导出包保留是
 * 默认且安静（不出「保留了 0 个」的行）；漏洞库两种结果都点名——它决定
 * 操作员之后在漏洞库页还能不能看到这些记录。errors 原样透传：项目树已删
 * 是事实，列表里每一项都是没发生的清理。
 */
export function deleteReceipt(receipt: ProjectDeleteReceipt): { lines: string[]; errors: string[] } {
  const lines: string[] = []
  if (typeof receipt.vulns_purged === 'number') lines.push(`漏洞库已删除 ${receipt.vulns_purged} 条记录`)
  if (typeof receipt.vulns_kept === 'number') lines.push(`漏洞库保留 ${receipt.vulns_kept} 条，已标为「项目已删除」`)
  if ((receipt.exports_deleted ?? 0) > 0) lines.push(`已删除 ${receipt.exports_deleted} 个导出包`)
  return { lines, errors: receipt.errors ?? [] }
}
