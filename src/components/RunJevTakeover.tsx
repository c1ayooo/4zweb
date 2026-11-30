import { useMemo } from 'react'
import { Workflow } from 'lucide-react'
import { Badge, Callout } from '@cyber/ui'
import { parseJevRows } from '@/lib/run-jev'
import { libraryStateLabel } from '@/lib/run-jev-background'
import type { Event } from '@/lib/types'

/**
 * 一次 run 里的 JEV 接管段：哪里发生了接管（哪个
 * Reflex）、交回主模型的原因与代码、库变更的学习与编译状态。
 *
 * 由 Reflex 执行的工具调用不在这里——它们是事件流里带 Reflex 徽章的标准
 * 工具行。没有 JEV 行的 run 渲染 null：普通 run 的事件流与运行页不变。
 */
export function RunJevTakeover({ events }: { events: Event[] }) {
  const view = useMemo(() => parseJevRows(events), [events])
  if (!view) return null
  return (
    <Callout tone="info" icon={<Workflow className="h-3.5 w-3.5" aria-hidden="true" />}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Badge size="sm" variant="info">JEV 接管</Badge>
        <span className="text-[11px] text-ink-3">由 JEV 的 Reflex 执行{view.takeovers.length > 0 ? ` · ${view.takeovers.length} 次接管` : ''}</span>
      </div>
      <ul className="mt-1 space-y-0.5 text-[12px] leading-relaxed text-ink-2">
        {view.takeovers.map((row) => (
          <li key={`t${row.index}`}>
            接管 <span className="font-mono text-[11px]">{row.reflexID || '（未报告 reflex id）'}</span>
          </li>
        ))}
        {view.handoffs.map((row) => (
          <li key={`h${row.index}`}>
            交回主模型：{row.reason || '（未报告原因）'}
            {row.code && <>（<span className="font-mono text-[11px]">{row.code}</span>）</>}
          </li>
        ))}
        {view.library.map((row) => {
          // 与后台学习面板同一套 zh-CN 状态标签；原文留在 title 里，
          // 未知值仍原样显示。
          const stateLabel = libraryStateLabel(row.state)
          return (
            <li key={`l${row.index}`}>
              库变更 <span title={row.state !== stateLabel ? row.state : undefined}>
                {stateLabel || '（未报告状态）'}
              </span>
              {row.reason && <>：{row.reason}</>}
              {row.background && <span className="text-ink-3">（后台学习）</span>}
            </li>
          )
        })}
      </ul>
    </Callout>
  )
}
