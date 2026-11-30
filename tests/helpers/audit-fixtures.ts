// Shared fixtures for the audit tool readiness tests: the requirement face
// the shell answers with, and catalogue text in the engine's own table format
// (`arsenal_tool.go formatEntryList`), so both test files speak one shape.

import type { AuditToolNeeds } from '../../src/lib/audit-tools.ts'
import type { ToolCatalog } from '../../src/lib/types.ts'

export const auditNeeds: AuditToolNeeds = {
  kinds: ['node_path', 'binary_path'],
  requirements: [
    { kind: 'node_path', tools: ['rg', 'ast-grep', 'osv-scanner'] },
    { kind: 'git_url', tools: ['rg', 'ast-grep', 'osv-scanner'] },
    {
      kind: 'binary_path',
      tools: ['rg', 'ast-grep', 'osv-scanner', 'capa', 'floss'],
      notes: ['radare2 在 Arsenal 目录只有 Windows 版本，Linux 节点不支持'],
    },
  ],
}

export const RADARE2_NOTE = 'radare2 在 Arsenal 目录只有 Windows 版本，Linux 节点不支持'

export function catalogText(rows: { name: string; installed?: boolean; version?: string }[]): ToolCatalog {
  const lines = rows.map(row => {
    const status = row.installed ? (row.version ? `* v${row.version}` : '*') : ''
    return `${status.padEnd(10)} ${row.name.padEnd(18)} [chainreactors] ${row.name} 的说明`
  })
  const installed = rows.filter(row => row.installed).length
  return {
    state: 'connected',
    output: `${lines.join('\n')}\n\n${installed}/${rows.length} installed`,
    checked_at: '2026-11-30T00:00:00Z',
  }
}

export const allInstalled = catalogText([
  { name: 'rg', installed: true, version: '15.2.0' },
  { name: 'ast-grep', installed: true, version: '0.45.3' },
  { name: 'osv-scanner', installed: true, version: '2.6.0' },
  { name: 'capa', installed: true, version: '9.4.0' },
  { name: 'floss', installed: true, version: '3.1.1' },
])

export const sourceToolsOnly = catalogText([
  { name: 'rg', installed: true, version: '15.2.0' },
  { name: 'ast-grep', installed: true, version: '0.45.3' },
  { name: 'osv-scanner', installed: true, version: '2.6.0' },
])
