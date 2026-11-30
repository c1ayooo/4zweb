import { Badge } from '@cyber/ui'
import { Panel } from '@/components/Page'
import { auditKindReadiness, type AuditToolNeeds } from '@/lib/audit-tools'
import type { ArsenalView } from '@/lib/arsenal'

/**
 * The toolbox's audit block: for every audit target kind the project actually
 * uses, the required arsenal tools with their install state and the missing
 * ones by name. Advisory only — the engine exposes install state as display
 * text, so this never refuses anything; installs happen in the toolbox table
 * below, and dispatch only asks for one confirmation when tools look missing.
 * A project without audit intents renders nothing at all.
 */
export function AuditToolReadiness({ needs, catalogView }: { needs: AuditToolNeeds | null | undefined; catalogView: ArsenalView }) {
  const rows = auditKindReadiness(needs, catalogView)
  if (rows.length === 0) return null
  return (
    <Panel title="审计工具就绪">
      <div className="space-y-2.5">
        {rows.map(row => (
          <div key={row.kind} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] leading-5">
            <span className="min-w-0 text-ink-2">{row.label}</span>
            {row.state === 'unknown' ? (
              <span className="text-ink-3">{row.reason}</span>
            ) : (
              row.tools.map(tool =>
                tool.installed ? (
                  <Badge key={tool.name} size="sm" variant="success">
                    {tool.name}
                    {tool.version && <span className="zrcin-nums font-mono"> {tool.version}</span>}
                  </Badge>
                ) : (
                  <Badge key={tool.name} size="sm" variant="warning">
                    {tool.name} · 缺
                  </Badge>
                ),
              )
            )}
          </div>
        ))}
        {rows.some(row => row.notes.length > 0) && (
          <p className="zrcin-break text-[11px] leading-4 text-ink-3">{rows.flatMap(row => row.notes).join('；')}</p>
        )}
        <p className="text-[11px] leading-4 text-ink-3">缺项可在下方工具包目录安装。</p>
      </div>
    </Panel>
  )
}
