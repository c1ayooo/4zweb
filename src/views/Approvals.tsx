// 审批中心：项目内所有"等操作员点头"的事项的集中地。上面一行三格是「谁来判」：
//   - 工具与命令：provider 与模式——这条命令由谁判、判了直接生效还是转人工；
//   - 待审资产：只有操作员能批（范围只来自操作员的声明，模型不参与）；
//   - JEV 接管：工具调用由谁来发的开关。
// 下面是两个队列：被拦的工具与命令、范围外待审的资产。设置页保留完整的
// 守门策略卡；本页与它共用同一套控件（GuardrailJudgeControls/JEVSwitchControls），
// 不产生新的审批语义，也不改变授权边界——批准只解除被拦的那一次调用或那一台主机。
import type { ReactNode } from 'react'
import { CheckCheck } from 'lucide-react'
import { Badge, Button, SkeletonList, useConfirm } from '@cyber/ui'
import { Page, Panel } from '@/components/Page'
import { GuardrailCard } from '@/components/GuardrailCard'
import { GuardrailJudgeEditor, GuardrailModeSwitch } from '@/components/GuardrailJudgeControls'
import { JEVSwitchControls } from '@/components/JEVSwitchControls'
import { FencePendingList } from '@/components/FencePendingCard'
import { api } from '@/lib/api'
import { useLoad, usePoll, type AsyncState } from '@/lib/hooks'
import { guardrailProviderLabel } from '@/lib/settings'
import type { SettingsView } from '@/lib/types'

export function Approvals() {
  // Two queues, one screen. The fence queue is polled once here and feeds both
  // the status cell and the queue; the tool queue keeps the card's own explicit
  // read (a pending read dials the host, so it stays on-demand with refresh).
  const settings = useLoad(() => api.settings(), [])
  const fence = usePoll(() => api.fencePending(), 8000)
  const rows = fence.data?.pending ?? []
  const fenceState = {
    rows,
    loading: fence.loading && !fence.data,
    error: fence.error || '',
    onRetry: fence.reload,
  }
  return (
    <Page
      title="审批"
      subtitle="集中处理本项目的待审批事项：被拦的工具与命令、范围外待审的资产。批准只解除被拦的那一次调用或那一台主机，不改变授权边界。"
      actions={<CheckCheck className="h-4 w-4 text-ink-3" aria-hidden="true" />}
      // 两个审批队列都是窄列表；超宽屏上拉满整幅只会把行拉长，加阅读上限居中。
      // contentWidth 让页头与内容列同宽：标题左缘与列表左缘保持同一条线。
      contentWidth="max-w-[72rem]"
    >
      <div className="space-y-3 pb-4">
        {/* 「谁来判」一行三格：等高、同一行（lg 起），窄屏按序堆叠。 */}
        <div className="grid items-stretch gap-3 lg:grid-cols-3" data-testid="approvals-hub">
          <HubCell title="工具与命令" testid="approvals-hub-judge">
            <JudgeCellControls settings={settings} />
          </HubCell>
          <HubCell title="待审资产" testid="approvals-hub-assets">
            <AssetPendingStatus {...fenceState} />
          </HubCell>
          <HubCell title="JEV 接管" testid="approvals-hub-jev">
            <JEVCellControls settings={settings} />
          </HubCell>
        </div>
        <Panel title="工具与命令" bodyClassName="p-3">
          <GuardrailCard autoLoad />
        </Panel>
        {/* 资产待审队列：FencePendingList 自带卡框与标题「待审资产（N）」，
            不再套外层 Panel——双标题双圆角违反单层卡片约定。 */}
        <FencePendingList {...fenceState} onChanged={fence.reload} />
      </div>
    </Page>
  )
}

/** One cell of the 谁来判 row. A single surface, same height as its neighbours
 *  (grid stretch + flex column), so the row reads as one band, not three cards
 *  competing for attention. */
function HubCell({ title, testid, children }: { title: string; testid: string; children: ReactNode }) {
  return (
    <Panel title={title} className="flex flex-col" bodyClassName="flex-1 p-3" data-testid={testid}>
      {children}
    </Panel>
  )
}

/**
 * 格一「工具与命令」：现在谁在判 + provider 选择（重启类保存，确认后发）+
 * 在线切模式的按钮。与设置页守门策略卡共用同一套编辑控件。
 */
function JudgeCellControls({ settings }: { settings: AsyncState<SettingsView> }) {
  const confirm = useConfirm()
  const guardrail = settings.data?.guardrail
  if (settings.loading && !settings.data) {
    return <SkeletonList count={2} />
  }
  if (settings.error && !guardrail) {
    return (
      <p role="alert" className="flex flex-wrap items-center gap-2 text-[12px] text-destructive">
        <span className="min-w-0 break-all">读取设置失败：{settings.error}</span>
        <Button size="xs" variant="outline" onClick={settings.reload}>重试</Button>
      </p>
    )
  }
  if (!guardrail) {
    // An older server without the projection: say so instead of inventing a state.
    return <p className="text-[12px] leading-relaxed text-ink-3">这个控制面没有守门策略投影，无法在这里显示与修改。</p>
  }
  return (
    <div className="space-y-2.5">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <span className="shrink-0 text-[12px] text-ink-3">谁在判</span>
        <span className="zrcin-break min-w-0 text-[12px] font-medium text-ink">{guardrailProviderLabel(guardrail.provider)}</span>
      </div>
      <GuardrailJudgeEditor guardrail={guardrail} settings={settings} compact confirmRestart={confirm} />
      <GuardrailModeSwitch guardrail={guardrail} />
    </div>
  )
}

/**
 * 格二「待审资产」：一个状态格，没有控件。范围只来自操作员的声明，模型不
 * 参与——这层意思由状态词本身表达（人工审批），不加解释段落。
 */
function AssetPendingStatus({
  rows,
  loading,
  error,
  onRetry,
}: {
  rows: { length: number }
  loading: boolean
  error: string
  onRetry: () => void
}) {
  if (loading) return <SkeletonList count={1} />
  if (error) {
    return (
      <p role="alert" className="flex flex-wrap items-center gap-2 text-[12px] text-destructive">
        <span className="min-w-0 break-all">读取待审队列失败：{error}</span>
        <Button size="xs" variant="outline" onClick={onRetry}>重试</Button>
      </p>
    )
  }
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Badge size="sm" variant={rows.length > 0 ? 'warning' : 'muted'}>
        {rows.length > 0 ? `人工审批 · ${rows.length} 台待审` : '人工审批 · 暂无待审'}
      </Badge>
    </div>
  )
}

/** 格三「JEV 接管」：两个开关，凭据缺失时置灰并说明原因。密钥仍在设置页。 */
function JEVCellControls({ settings }: { settings: AsyncState<SettingsView> }) {
  if (settings.loading && !settings.data) return <SkeletonList count={1} />
  // 旧服务端没有 jev 投影时共享开关本来就渲染空；读取失败不能也跟着空白。
  if (settings.error && !settings.data) {
    return (
      <p role="alert" className="flex flex-wrap items-center gap-2 text-[12px] text-destructive">
        <span className="min-w-0 break-all">读取设置失败：{settings.error}</span>
        <Button size="xs" variant="outline" onClick={settings.reload}>重试</Button>
      </p>
    )
  }
  return <JEVSwitchControls jev={settings.data?.jev} />
}
