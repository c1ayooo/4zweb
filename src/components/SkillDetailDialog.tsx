import { useEffect, useState } from 'react'
import { Info, TriangleAlert } from 'lucide-react'
import {
  Badge,
  Button,
  Callout,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  SkeletonList,
} from '@cyber/ui'
import { api } from '@/lib/api'
import type { SkillDetail, SkillSource, SkillUsage } from '@/lib/types'

const SOURCE_LABEL: Record<SkillSource, string> = {
  embedded: '平台内嵌',
  operator: '操作员（--skills）',
  uploaded: '实例上传',
  project: '项目上传',
  builtin: '引擎内置',
}

const SOURCE_VARIANT: Record<SkillSource, 'muted' | 'outline' | 'info' | 'primary' | 'success'> = {
  embedded: 'muted',
  operator: 'info',
  uploaded: 'primary',
  project: 'outline',
  builtin: 'success',
}

const USAGE_LABEL: Record<SkillUsage, string> = {
  preloaded: '随 run 预载',
  'on-demand': '模型按需读取',
  slash: '会话内 /skill: 展开',
}

const USAGE_VARIANT: Record<SkillUsage, 'success' | 'info' | 'outline'> = {
  preloaded: 'success',
  'on-demand': 'info',
  slash: 'outline',
}

function usageOf(skill: { usage?: SkillUsage }): SkillUsage | undefined {
  return skill.usage && skill.usage in USAGE_LABEL ? skill.usage : undefined
}

function sourceOf(skill: { source?: SkillSource }): SkillSource {
  return skill.source && skill.source in SOURCE_LABEL ? skill.source : 'embedded'
}

/** 技能详情：列表行元信息 + SKILL.md 原文。正文缺失时展示后端给的
 *  reason（引擎内置编译在引擎里；超 256KiB 截断；文件读取失败）。 */
export function SkillDetailDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const [detail, setDetail] = useState<SkillDetail | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    setDetail(null); setError('')
    api.skillDetail(name)
      .then(d => { if (alive) setDetail(d) })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : String(e)) })
    return () => { alive = false }
  }, [name])

  const usage = detail ? usageOf(detail) : undefined
  const source = detail ? sourceOf(detail) : undefined
  const nodes = detail?.nodes ?? []
  const diagnostics = detail?.diagnostics ?? []

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent
        className="max-h-[90dvh] max-w-[calc(100%_-_2rem)] overflow-y-auto overscroll-contain rounded-xl sm:max-w-2xl"
        closeLabel="关闭"
        aria-busy={!detail && !error}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="font-mono">{name}</span>
            {source && <Badge size="sm" variant={SOURCE_VARIANT[source]}>{SOURCE_LABEL[source]}</Badge>}
            {usage && <Badge size="sm" variant={USAGE_VARIANT[usage]}>{USAGE_LABEL[usage]}</Badge>}
          </DialogTitle>
          <DialogDescription>SKILL.md 原文与可用性信息；正文就是注入给模型的材料。</DialogDescription>
        </DialogHeader>

        {error && (
          <div role="alert">
            <Callout tone="destructive" icon={<TriangleAlert className="h-4 w-4" />}>
              <span className="zrcin-break">读取技能详情失败：{error}</span>
            </Callout>
          </div>
        )}
        {!detail && !error && <SkeletonList count={3} />}

        {detail && (
          <div className="space-y-3">
            {detail.description && (
              <p className="zrcin-break text-[13px] leading-5 text-ink-2">{detail.description}</p>
            )}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-4 text-ink-3">
              {nodes.length > 0
                ? nodes.map(node => <Badge key={node} size="sm" variant="outline">{node}</Badge>)
                : <span>未在运行节点上发现</span>}
              {detail.location && <span className="zrcin-break font-mono">{detail.location}</span>}
            </div>
            {diagnostics.length > 0 && (
              <div role="alert">
                <Callout tone="warning" icon={<TriangleAlert className="h-4 w-4" />}>
                  <div className="space-y-0.5">
                    <div className="font-medium">解析问题</div>
                    {diagnostics.map((line, index) => (
                      <div key={index} className="zrcin-break text-[12px] leading-5">{line}</div>
                    ))}
                  </div>
                </Callout>
              </div>
            )}
            {detail.reason && !detail.content && (
              <div role="note">
                <Callout tone="info" icon={<Info className="h-4 w-4" />}>
                  <span className="zrcin-break">{detail.reason}</span>
                </Callout>
              </div>
            )}
            {detail.content && (
              <div className="space-y-1">
                <div className="text-[12px] font-medium leading-5 text-ink-2">SKILL.md 原文</div>
                {detail.reason && (
                  <p className="text-[11px] leading-4 text-ink-3">{detail.reason}</p>
                )}
                <pre className="zrcin-break max-h-[55dvh] overflow-auto rounded-md border border-hairline bg-muted p-3 font-mono text-[12px] leading-5 text-ink-2">{detail.content}</pre>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button size="sm" variant="outline" onClick={onClose}>关闭</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
