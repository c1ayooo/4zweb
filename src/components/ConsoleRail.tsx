import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { Button, Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger, ThemeToggle } from '@cyber/ui'
import { cn, useTheme } from '@cyber/theme'
import { readRailCollapsed, writeRailCollapsed } from '@/lib/rail-state'
import { pageGutter } from './Page'
import { Brand } from './Brand'

/**
 * Whether the desktop rail is in its icon-only compact mode. The rail owns the
 * state and publishes it so the pieces it renders (SideNav rows, nav group
 * titles, the project picker) can restyle themselves without the shell views
 * threading a prop through.
 */
const RailCompactContext = createContext(false)

/** True inside the icon-only rail; nav rows collapse to their icon there. */
export function useRailCompact(): boolean {
  return useContext(RailCompactContext)
}

/** Appearance switch for the rail's bottom row: labelled when expanded, icon
 *  only and centred when the rail is collapsed. */
function ThemeRailToggle({ compact }: { compact?: boolean }) {
  const { isDark, toggle } = useTheme()
  const toggleNode = (
    <ThemeToggle isDark={isDark} onToggle={toggle} size="sm" toLightLabel="切换到亮色主题" toDarkLabel="切换到暗色主题" />
  )
  if (compact) {
    return <div className="mt-2 flex shrink-0 justify-center pb-1">{toggleNode}</div>
  }
  return (
    <div className="mx-3 mt-2 flex shrink-0 items-center justify-between px-2.5">
      <span className="text-caption font-medium text-ink-3">外观</span>
      {toggleNode}
    </div>
  )
}

/** The shell's first tab stop: jump past the rail and its repeated navigation
 *  into the page's <main> landmark (Page renders it with `tabIndex={-1}`). */
function SkipLink() {
  return (
    <a href="#zrcin-main" className="zrcin-skip-link">
      跳到主要内容
    </a>
  )
}

/** Both workspaces share the same rail; on small screens it becomes a modal
 *  drawer so the operator can still use the page at its full width.
 *
 *  On desktop the rail can collapse to a 64px icon strip (紧凑模式). The width
 *  animates, the choice persists in localStorage, and the drawer is unaffected —
 *  a small screen has no width to save, so the collapse toggle only exists on
 *  the aside. The brand row is one persistent element across both states: its
 *  wordmark is sized in px (63.5px ↔ 48px) with a CSS width transition, so the
 *  logo shrinks monotonically with the folding rail — no remount, no icon swap,
 *  no grow-then-shrink midpoint. Compact mode additionally trades the section
 *  title, the project picker and the footer for one more column of page width;
 *  every remaining control keeps an accessible name, and SideNav rows expose
 *  their label through a tooltip on hover and focus.
 *
 * The drawer is a Radix dialog, which already supplies the platform modal
 * semantics (focus containment, inert background, Esc/dismiss, focus return to
 * the trigger). What this shell adds is the landmark structure — skip link,
 * header for the compact bar, labelled aside for the rail — and scroll
 * containment so a gesture inside the open drawer cannot chain to the page. */
export function ConsoleRail({ title, active, context, children, footer }: {
  title: string
  active: string
  context?: ReactNode
  children: ReactNode
  footer: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(readRailCollapsed)
  useEffect(() => { setOpen(false) }, [active])
  useEffect(() => {
    // Guarded: tests and restricted embeds can render the shell without
    // matchMedia, and the drawer must not fail just because the breakpoint is
    // unavailable.
    if (typeof window.matchMedia !== 'function') return
    const wide = window.matchMedia('(min-width: 1024px)')
    const resize = () => { if (wide.matches) setOpen(false) }
    wide.addEventListener('change', resize)
    return () => wide.removeEventListener('change', resize)
  }, [])
  function toggleCollapsed() {
    const next = !collapsed
    setCollapsed(next)
    writeRailCollapsed(next)
  }

  const collapseToggle = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={collapsed ? '展开导航栏' : '收起导航栏'}
      aria-expanded={!collapsed}
      aria-controls="zrcin-rail"
      title={collapsed ? '展开导航栏' : '收起导航栏'}
      className="h-7 w-7 shrink-0 text-ink-3 hover:text-ink"
      onClick={toggleCollapsed}
    >
      {collapsed ? <PanelLeftOpen className="h-4 w-4" aria-hidden="true" /> : <PanelLeftClose className="h-4 w-4" aria-hidden="true" />}
    </Button>
  )

  // The drawer always renders the expanded layout and never the collapse
  // toggle: it has no narrow state to toggle into.
  const drawerContents = <>
    <div className="zrcin-rail-brand flex shrink-0 items-center px-5 pb-4 pt-6">
      <Brand />
    </div>
    <div className="mx-3 mb-2 border-t border-hairline px-2.5 pt-3 text-caption font-medium text-ink-3">{title}</div>
    {context && <div className="mx-3 mb-3 shrink-0">{context}</div>}
    {children}
    <ThemeRailToggle />
    <div className="m-3 mt-auto shrink-0 border-t border-hairline pt-3">{footer}</div>
  </>

  // The desktop brand row is rendered once for both states: only its classes
  // change, so the wordmark img survives the fold and its width transition
  // runs. Expanded, the toggle rides the row end; compact, it sits under the
  // scaled-down wordmark.
  const brandRow = (
    <div className={cn(
      'zrcin-rail-brand flex shrink-0 items-center gap-2 pb-4 pt-6',
      collapsed ? 'flex-col items-center gap-2.5 px-2' : 'px-5',
    )}>
      <Brand compact={collapsed} />
      <div className={collapsed ? 'shrink-0' : 'ml-auto shrink-0'}>{collapseToggle}</div>
    </div>
  )

  const expandedRest = <>
    <div className="mx-3 mb-2 border-t border-hairline px-2.5 pt-3 text-caption font-medium text-ink-3">{title}</div>
    {context && <div className="mx-3 mb-3 shrink-0">{context}</div>}
    {children}
    <ThemeRailToggle />
    <div className="m-3 mt-auto shrink-0 border-t border-hairline pt-3">{footer}</div>
  </>

  // Compact rail: the arbitrary context/footer blocks are dropped rather than
  // squeezed — the toggle and the labelled nav icons keep the rail usable at
  // 64px.
  const compactRest = <>
    {children}
    <ThemeRailToggle compact />
  </>

  const rail = (
    <RailCompactContext.Provider value={collapsed}>
      <aside
        id="zrcin-rail"
        aria-label={`${title}导航`}
        data-collapsed={collapsed || undefined}
        className={cn(
          'zrcin-rail hidden shrink-0 flex-col overflow-hidden border-r border-hairline lg:flex',
          // Width is the one animated property: content re-centres inside a
          // moving edge, so the collapse reads as a fold, not a swap.
          'transition-[width] duration-200 ease-in-out',
          collapsed ? 'w-16' : 'w-[216px] xl:w-[228px]',
        )}
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        {brandRow}
        {collapsed ? compactRest : expandedRest}
      </aside>
    </RailCompactContext.Provider>
  )

  return <>
    <SkipLink />
    <header className={cn('zrcin-rail flex h-[52px] shrink-0 items-center justify-between border-b border-hairline lg:hidden', pageGutter)}>
      <Brand />
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild><Button size="sm" variant="outline" className="gap-1.5" aria-label="打开导航"><Menu className="h-4 w-4" />导航</Button></SheetTrigger>
        <SheetContent side="left" closeLabel="关闭导航" className="zrcin-rail flex w-[280px] max-w-[85vw] flex-col gap-0 overscroll-contain p-0" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }} onClick={event => {
          if (event.target instanceof Element && event.target.closest('nav button')) setOpen(false)
        }}>
          <SheetTitle className="sr-only">{title}导航</SheetTitle>
          <SheetDescription className="sr-only">选择页面；按 Escape 或关闭按钮返回工作区。</SheetDescription>
          {drawerContents}
        </SheetContent>
      </Sheet>
    </header>
    {rail}
  </>
}
