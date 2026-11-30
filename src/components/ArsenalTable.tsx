import { Download } from 'lucide-react'
import { Badge, Button, Callout, EmptyState, SkeletonList } from '@cyber/ui'
import { Panel } from '@/components/Page'
import type { ArsenalView } from '@/lib/arsenal'

/**
 * The package manager's catalogue, parsed from the engine's own table. A
 * drifted line is counted and shown — never dropped silently.
 */
export function ArsenalTable({
  view,
  refreshing,
  onRefresh,
}: {
  view: ArsenalView
  refreshing: boolean
  onRefresh: () => void
}) {
  return (
    <Panel
      title="工具包目录"
      extra={
        <div className="flex items-center gap-2">
          {view.kind === 'live' && (
            <Badge size="sm" variant="muted">
              <span className="zrcin-nums font-mono">{view.catalog.installed}</span>/
              <span className="zrcin-nums font-mono">{view.catalog.total}</span> 已装
            </Badge>
          )}
          <Button size="xs" variant="outline" disabled={refreshing} onClick={onRefresh}>
            {refreshing ? '读取中…' : '刷新'}
          </Button>
        </div>
      }
    >
      {view.kind === 'loading' && <SkeletonList count={4} />}
      {view.kind === 'unavailable' && (
        <Callout tone="warning">
          <div className="font-medium">读不到工具包目录</div>
          <p className="mt-1 text-[12px] leading-relaxed">{view.reason}</p>
        </Callout>
      )}
      {view.kind === 'live' && (view.catalog.rows.length === 0 ? (
        <EmptyState icon={Download} title="目录为空" description="引擎的 arsenal 没有返回任何条目。" />
      ) : (
        <>
          <table className="w-full text-left text-[12px]">
            <thead>
              <tr className="text-[11px] text-ink-3">
                <th scope="col" className="py-1.5 pr-2 font-medium">状态</th>
                <th scope="col" className="py-1.5 pr-2 font-medium">名称</th>
                <th scope="col" className="py-1.5 pr-2 font-medium">版本</th>
                <th scope="col" className="py-1.5 pr-2 font-medium">来源</th>
                <th scope="col" className="py-1.5 font-medium">说明</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {view.catalog.rows.map(row => (
                <tr key={row.name}>
                  <td className="py-1.5 pr-2">
                    {row.installed ? (
                      <Badge size="sm" variant="secondary">{row.version ? `v${row.version}` : '已装'}</Badge>
                    ) : (
                      <span className="text-[11px] text-ink-3">未装</span>
                    )}
                  </td>
                  <td className="py-1.5 pr-2 font-mono font-medium text-ink">{row.name}</td>
                  <td className="zrcin-nums py-1.5 pr-2 font-mono text-ink-2">{row.version ?? ''}</td>
                  <td className="py-1.5 pr-2 text-ink-3">{row.org ?? ''}</td>
                  <td className="zrcin-break py-1.5 text-ink-2">{row.description ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {view.catalog.unparsed.length > 0 && (
            <p className="mt-2 text-[11px] leading-relaxed text-warning">
              另有 {view.catalog.unparsed.length} 行没有按已知格式解析（引擎输出格式可能变化），原样如下：
              {view.catalog.unparsed.map((line, i) => (
                <span key={i} className="zrcin-break mt-0.5 block font-mono text-ink-3">{line}</span>
              ))}
            </p>
          )}
        </>
      ))}
    </Panel>
  )
}
