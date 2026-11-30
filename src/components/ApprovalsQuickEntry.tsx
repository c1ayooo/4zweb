// 态势页页头的审批快捷入口：一个按钮 + 待批总数徽标，点开一层弹出面板。
// 面板是审批页三格的窄版（待批队列 ≤3 条、谁来判、JEV 接管），数据只走
// 现成的 api 封装；行内批准/拒绝沿用与审批页完全相同的二次确认组件
// （GuardrailResolveDialog / useFenceResolve），不产生第二套审批语义。
//
// 徽标计数是诚实的（lib/approvals-hub）：守门未启用只算资产那一项、不当 0；
// 任一队列读取失败退到「!」；没有待批就没有数字。
import { useState } from 'react'
import { ClipboardCheck } from 'lucide-react'
import {
  Badge, Button, Popover, PopoverContent, PopoverTrigger, SkeletonList, useConfirm,
} from '@cyber/ui'
import { cn } from '@cyber/theme'
import { api } from '@/lib/api'
import { approvalsBadge, queueSlice } from '@/lib/approvals-hub'
import { useLoad, usePoll } from '@/lib/hooks'
import {
  guardrailExpiry,
  guardrailItemKey,
  guardrailItemTitle,
  guardrailSessionShort,
  guardrailStateLabel,
  guardrailStateReason,
} from '@/lib/guardrail'
import { kindLabel } from '@/lib/assets'
import { GuardrailResolveDialog } from '@/components/GuardrailCard'
import { useFenceResolve } from '@/components/FencePendingCard'
import { GuardrailModeSwitch } from '@/components/GuardrailJudgeControls'
import { JEVSwitchControls } from '@/components/JEVSwitchControls'
import type { AsyncState } from '@/lib/hooks'
import type { FencePendingAsset, GuardrailPending, GuardrailPendingItem, SettingsView } from '@/lib/types'

/** 每个队列在面板里最多展示的行数；其余收敛成一条「还有 N 条」。 */
const MAX_ROWS = 3

export function ApprovalsQuickEntry({ onOpenPage }: { onOpenPage?: () => void }) {
  const guardrail = usePoll(() => api.guardrailPending(''), 8000)
  const fence = usePoll(() => api.fencePending(), 8000)
  const settings = useLoad(() => api.settings(), [])
  const badge = approvalsBadge({
    guardrail: guardrail.data,
    guardrailError: guardrail.error,
    fenceRows: fence.data?.pending,
    fenceError: fence.error,
  })
  // 徽标悬浮把三种非数字状态都说清：读取失败（!）、守门未启用（只算资产）、
  // 还在读（安静）。数字本身不重复说话。
  const title = badge.kind === 'failed'
    ? `审批队列读取失败：${guardrail.error || fence.error}`
    : badge.kind === 'loading'
      ? '审批队列读取中…'
      : badge.guardrailUnavailable
        ? '工具审批未启用，计数只含待审资产'
        : '待批队列与谁来判'
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          className="gap-1.5 px-3"
          aria-label="审批快捷入口"
          title={title}
        >
          <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
          <span className="whitespace-nowrap">审批</span>
          {badge.kind === 'count' && (
            <Badge size="sm" variant="warning" className="font-mono">
              {badge.total}
            </Badge>
          )}
          {badge.kind === 'failed' && (
            <Badge size="sm" variant="destructive">!</Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <ApprovalsQuickPanel
          guardrail={guardrail.data}
          guardrailError={guardrail.error || ''}
          fenceRows={fence.data?.pending}
          fenceError={fence.error || ''}
          settings={settings}
          onRetry={() => { guardrail.reload(); fence.reload(); settings.reload() }}
          onChanged={() => { guardrail.reload(); fence.reload() }}
          onOpenPage={onOpenPage}
        />
      </PopoverContent>
    </Popover>
  )
}

/**
 * The popover's one surface: 待批 → 谁来判 → JEV 接管 → 打开审批页, sections
 * separated by hairlines, no inner cards. Exported separately so tests can
 * render it with fed data instead of going through the Radix portal.
 */
export function ApprovalsQuickPanel({
  guardrail,
  guardrailError,
  fenceRows,
  fenceError,
  settings,
  onRetry,
  onChanged,
  onOpenPage,
}: {
  guardrail?: GuardrailPending | null
  guardrailError?: string
  fenceRows?: FencePendingAsset[]
  fenceError?: string
  settings: AsyncState<SettingsView>
  onRetry?: () => void
  onChanged?: () => void
  onOpenPage?: () => void
}) {
  const confirm = useConfirm()
  const [target, setTarget] = useState<{ item: GuardrailPendingItem; approve: boolean } | null>(null)
  const fenceResolve = useFenceResolve({ onChanged })
  const rows = fenceRows ?? []
  const state = guardrail?.state
  const count = guardrail?.count ?? 0
  const sliced = queueSlice(guardrail?.pending ?? [], MAX_ROWS)
  const fenceSliced = queueSlice(rows, MAX_ROWS)
  const guardrailRemaining = Math.max(count, guardrail?.pending.length ?? 0) - sliced.shown.length
  // 每个队列三态分开：还没读到（undefined 且无错）是 loading，不是失败也不是空。
  const guardrailFailed = Boolean(guardrailError)
  const guardrailLoading = !guardrailFailed && !guardrail
  const fenceFailed = Boolean(fenceError)
  const fenceLoading = !fenceFailed && fenceRows === undefined

  return (
    <div className="p-3" data-testid="approvals-quick-panel">
      {/* ---- 待批：两个队列 ---- */}
      <section aria-label="待批" className="space-y-1.5">
        <p className="text-[11px] font-medium tracking-[0.03em] text-ink-3">待批</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] font-medium text-ink">工具审批</span>
          <Badge size="sm" variant={guardrailFailed ? 'warning' : 'outline'}>
            {guardrailFailed ? '读取失败' : guardrailLoading ? '读取中…' : guardrailStateLabel(state, count)}
          </Badge>
        </div>
        {guardrailFailed ? (
          <p role="alert" className="flex flex-wrap items-center gap-2 text-[11px] leading-4 text-destructive">
            <span className="min-w-0 break-all">读取失败：{guardrailError}</span>
            {onRetry && <Button size="xs" variant="outline" onClick={onRetry}>重试</Button>}
          </p>
        ) : guardrailLoading ? (
          <SkeletonList count={1} />
        ) : state === 'available' ? (
          sliced.shown.length === 0 ? (
            <p className="text-[11px] leading-4 text-ink-3">这次查询未返回待审批项。</p>
          ) : (
            <ul role="list" aria-label="待审批工具调用" className="-mx-1 space-y-0.5">
              {sliced.shown.map((item) => (
                <li
                  key={guardrailItemKey(item)}
                  className="flex flex-wrap items-center gap-1.5 rounded-md px-1 py-1 transition-colors hover:bg-surface-2/60"
                >
                  <span className="min-w-0 flex-1 truncate text-[12px] text-ink" title={guardrailItemTitle(item)}>
                    {guardrailItemTitle(item)}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-ink-3" title={item.session_id}>
                    {guardrailSessionShort(item.session_id)}
                  </span>
                  <QuickExpiry item={item} />
                  <span className="flex shrink-0 gap-1">
                    <Button size="xs" variant="outline" onClick={() => setTarget({ item, approve: true })}>批准…</Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      className="text-warning hover:bg-warning/10 hover:text-warning"
                      onClick={() => setTarget({ item, approve: false })}
                      aria-label={`拒绝 ${guardrailItemTitle(item)}`}
                    >
                      拒绝…
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )
        ) : (
          <p className="zrcin-break text-[11px] leading-4 text-ink-3">{guardrailStateReason({ state, reason: guardrail?.reason })}</p>
        )}
        {guardrailRemaining > 0 && (
          <button
            type="button"
            className="text-left text-[11px] text-ink-3 underline-offset-2 hover:text-ink hover:underline"
            onClick={onOpenPage}
          >
            还有 {guardrailRemaining} 条…
          </button>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] font-medium text-ink">待审资产</span>
          <Badge size="sm" variant={fenceFailed ? 'warning' : rows.length > 0 ? 'warning' : 'outline'}>
            {fenceFailed ? '读取失败' : fenceLoading ? '读取中…' : rows.length > 0 ? `${rows.length} 台待审` : '暂无待审'}
          </Badge>
        </div>
        {fenceFailed ? (
          <p role="alert" className="flex flex-wrap items-center gap-2 text-[11px] leading-4 text-destructive">
            <span className="min-w-0 break-all">读取失败：{fenceError}</span>
            {onRetry && <Button size="xs" variant="outline" onClick={onRetry}>重试</Button>}
          </p>
        ) : fenceLoading ? (
          <SkeletonList count={1} />
        ) : fenceSliced.shown.length === 0 ? (
          <p className="text-[11px] leading-4 text-ink-3">没有范围外待审的资产。</p>
        ) : (
          <ul role="list" aria-label="待审资产" className="-mx-1 space-y-0.5">
            {fenceSliced.shown.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center gap-1.5 rounded-md px-1 py-1 transition-colors hover:bg-surface-2/60"
              >
                <Badge size="sm" variant="muted">{kindLabel(row.kind)}</Badge>
                <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink" title={row.key}>{row.key}</span>
                <span className="flex shrink-0 gap-1">
                  <Button size="xs" variant="outline" disabled={fenceResolve.busy === row.id} onClick={() => { void fenceResolve.resolve(row, true) }}>
                    批准
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    className="text-destructive"
                    disabled={fenceResolve.busy === row.id}
                    onClick={() => { void fenceResolve.resolve(row, false) }}
                  >
                    拒绝
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
        {fenceSliced.remaining > 0 && (
          <button
            type="button"
            className="text-left text-[11px] text-ink-3 underline-offset-2 hover:text-ink hover:underline"
            onClick={onOpenPage}
          >
            还有 {fenceSliced.remaining} 条…
          </button>
        )}
        {(fenceResolve.receipt || fenceResolve.failure) && (
          <p
            role={fenceResolve.failure ? 'alert' : undefined}
            className={cn('text-[11px] leading-4', fenceResolve.failure ? 'text-destructive' : 'text-ink-2')}
          >
            {fenceResolve.failure || fenceResolve.receipt}
          </p>
        )}
      </section>

      {/* ---- 谁来判：一行状态 + 在线切模式按钮（不放 provider 选择——它会
          重启宿主，不适合在仪表盘随手点） ---- */}
      <section aria-label="谁来判" data-testid="quick-who-judges" className="mt-2 border-t border-hairline pt-2">
        <p className="text-[11px] font-medium tracking-[0.03em] text-ink-3">谁来判</p>
        {settings.loading && !settings.data ? (
          <div className="pt-2"><SkeletonList count={1} /></div>
        ) : settings.data?.guardrail ? (
          <div className="pt-1">
            <GuardrailModeSwitch guardrail={settings.data.guardrail} />
          </div>
        ) : (
          <p role="alert" className="flex flex-wrap items-center gap-2 pt-1 text-[11px] leading-4 text-destructive">
            <span className="min-w-0 break-all">读取设置失败：{settings.error || '没有守门策略投影'}</span>
            {onRetry && <Button size="xs" variant="outline" onClick={onRetry}>重试</Button>}
          </p>
        )}
      </section>

      {/* ---- JEV 接管：两个开关（凭据仍在设置页） ---- */}
      <section aria-label="JEV 接管" data-testid="quick-jev" className="mt-2 border-t border-hairline pt-2">
        <p className="text-[11px] font-medium tracking-[0.03em] text-ink-3">JEV 接管</p>
        {settings.loading && !settings.data ? (
          <div className="pt-2"><SkeletonList count={1} /></div>
        ) : settings.error && !settings.data ? (
          <p role="alert" className="flex flex-wrap items-center gap-2 pt-1 text-[11px] leading-4 text-destructive">
            <span className="min-w-0 break-all">读取设置失败：{settings.error}</span>
            {onRetry && <Button size="xs" variant="outline" onClick={onRetry}>重试</Button>}
          </p>
        ) : (
          <div className="pt-1">
            <JEVSwitchControls jev={settings.data?.jev} />
          </div>
        )}
      </section>

      {/* ---- 打开审批页 ---- */}
      <div className="mt-2 border-t border-hairline pt-2">
        <Button size="sm" variant="ghost" className="w-full justify-start" onClick={onOpenPage}>
          <ClipboardCheck className="h-4 w-4" aria-hidden="true" /> 打开审批页
        </Button>
      </div>

      {target && (
        <GuardrailResolveDialog
          item={target.item}
          approve={target.approve}
          onClose={() => setTarget(null)}
          // The dialog keeps its own receipt open (提交中/已提交/失败原文);
          // finishing a decision — here or elsewhere — just refreshes both queues.
          onFinished={() => { onChanged?.() }}
        />
      )}
    </div>
  )
}

/** The expiry chip, kept tiny: a pending call that already expired reads in
 *  the destructive colour, a live one stays muted. */
function QuickExpiry({ item }: { item: GuardrailPendingItem }) {
  const expiry = guardrailExpiry(item.expires_at)
  return (
    <span className={cn('shrink-0 text-[11px]', expiry.expired ? 'font-medium text-destructive' : 'text-ink-3')}>
      {expiry.label}
    </span>
  )
}

