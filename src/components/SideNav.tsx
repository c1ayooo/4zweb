import type { LucideIcon } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@cyber/ui'
import { cn } from '@cyber/theme'
import { useRailCompact } from './ConsoleRail'

/** One rail item: icon + label, with the active row reading as "you are here".
 *
 *  In the collapsed rail (紧凑模式) the row is its icon alone: the accessible
 *  name moves to `aria-label`, the label and badge texts live in a tooltip
 *  shown on hover and keyboard focus, and a badge becomes a corner dot so the
 *  row keeps its "something needs attention" signal without the count. */
export function SideNav({
  active,
  icon: Icon,
  label,
  onClick,
  onIntent,
  badge,
  badgeTitle,
}: {
  active: boolean
  icon: LucideIcon
  label: string
  onClick: () => void
  /**
   * Fired when the row is reached for (hover, focus, pointer down), not only
   * when it activates. The shell uses it to start downloading the page's chunk,
   * so the click swaps content instead of showing the fallback. Must stay
   * side-effect-only: it never changes the row.
   */
  onIntent?: () => void
  /** A live count, or one of the unknown-state words (未查询 / 不可用). A count of
   *  0 is never passed: the badge renders nothing instead of a zero. */
  badge?: number | string
  /** Why the badge is not an exact number; read on hover and by screen readers. */
  badgeTitle?: string
}) {
  const compact = useRailCompact()
  const hasBadge = typeof badge === 'string' || (badge !== undefined && badge > 0)
  const badgeText = badgeTitle ? `${label}（${badgeTitle}）` : label

  const row = (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      // Expanded, the visible label carries the name. Compact, only the icon
      // renders, so the label becomes the accessible name and the tooltip
      // content — one source, so they cannot drift apart.
      aria-label={compact ? label : undefined}
      onClick={onClick}
      // "Reached for" covers hover, keyboard focus and a finger: a touch device
      // never fires mouseenter, and pointerdown lands before the click, so the
      // chunk is already on its way when the row activates.
      onMouseEnter={onIntent}
      onFocus={onIntent}
      onPointerDown={onIntent}
      className={cn(
        'zrcin-nav-item group relative flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-ui transition-colors 3xl:min-h-11',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
        active ? 'font-semibold text-ink' : 'font-normal text-ink-2 hover:bg-surface-2 hover:text-ink',
        compact && 'min-h-9 justify-center px-0 py-1.5',
      )}
    >
      <Icon aria-hidden="true" className={cn('h-4 w-4 shrink-0', active ? 'text-primary' : 'text-ink-3 group-hover:text-ink-2')} />
      {/* The label and badge share the expanded row only; in the compact rail
          they are read from the tooltip (below) so the row never reflows. */}
      {!compact && <span className="min-w-0 flex-1 truncate">{label}</span>}
      {!compact && (typeof badge === 'string' ? (
        <span
          className="shrink-0 rounded-full border border-hairline px-1.5 py-0.5 text-[11px] leading-none text-ink-3"
          title={badgeTitle}
        >
          {badge}
        </span>
      ) : hasBadge ? (
        <span
          title={badgeTitle}
          className="zrcin-nums rounded-full bg-warning/15 px-1.5 py-0.5 font-mono text-[11px] leading-none text-warning"
        >
          {badge}
        </span>
      ) : null)}
      {compact && hasBadge && (
        // The count itself is unreadable at rail width; the dot keeps the
        // signal and the tooltip reads out the reason (badgeTitle).
        <span aria-hidden="true" title={badgeTitle} className="absolute right-1 top-1 size-1.5 rounded-full bg-warning" />
      )}
    </button>
  )

  if (!compact) return row
  // A self-contained provider: the rail does not have to wrap its children, and
  // a row rendered outside the rail (tests) still mounts cleanly.
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>{row}</TooltipTrigger>
        <TooltipContent side="right" className="zrcin-nums">
          {typeof badge === 'string' ? badgeText : badge !== undefined && badge > 0 ? `${label} · ${badge}` : label}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
