// The project-level settings page (moved from the global console's 项目设置
// tab): one project's dispatch defaults, scope rules and egress proxy, edited
// where they apply — inside the project itself.
//
// Entry: the project rail's 指挥与运行 group. Address: /p/<id>/?view=settings.
// The instance-level defaults these cards inherit stay on the global console's
// 设置 page (复核与护栏 tab).
import { useCallback, useEffect, useState } from 'react'
import { Badge, Callout, Skeleton } from '@cyber/ui'
import { Page } from '@/components/Page'
import { ProjectSettingsCard } from '@/components/ProjectSettingsCard'
import { ScopeRulesCard } from '@/components/ScopeRulesCard'
import { ProxyCard } from '@/components/ProxyCard'
import { api } from '@/lib/api'
import { useLoad } from '@/lib/hooks'
import type { ProjectInfo } from '@/lib/types'

export function ProjectSettings({ projectID, onChanged }: {
  projectID: string
  /** The shell's projects/board reload: a saved setting must re-read into
   *  the header badges and any other panel that shows the effective value. */
  onChanged: () => void
}) {
  const index = useLoad(api.projectIndex, [])
  const [dirty, setDirty] = useState(false)
  const onDirty = useCallback((_: string, next: boolean) => setDirty(next), [])

  // A half-written form must not be lost silently.
  useEffect(() => {
    if (!dirty) return
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', prevent)
    return () => window.removeEventListener('beforeunload', prevent)
  }, [dirty])

  const project: ProjectInfo | undefined = index.data?.projects.find((p) => p.id === projectID)

  return (
    <Page
      title="项目设置"
      subtitle="本项目的派发参数、测试范围规则与出网代理；留空的字段跟随实例默认。"
      contentWidth="max-w-[1180px]"
      className="@container"
      actions={dirty ? <Badge variant="warning" size="sm">未保存</Badge> : undefined}
    >
      <div className="space-y-4">
        {index.error && <Callout tone="destructive">{index.error}</Callout>}
        {index.loading && !index.data && <Skeleton className="h-36 w-full rounded-xl" />}
        {index.data && !project && (
          <Callout tone="warning">项目列表里没有这个项目（可能已被删除）。</Callout>
        )}
        {project && index.data && (
          <>
            <ProjectSettingsCard
              project={project}
              defaults={{
                max_runs: index.data.max_runs,
                round_timeout_seconds: index.data.round_timeout_seconds,
                reviews_disabled_default: index.data.reviews_disabled_default,
              }}
              onSaved={onChanged}
              onDirty={onDirty}
            />
            <ScopeRulesCard project={project} onSaved={onChanged} onDirty={onDirty} />
            <ProxyCard project={project} onSaved={onChanged} onDirty={onDirty} />
          </>
        )}
      </div>
    </Page>
  )
}
