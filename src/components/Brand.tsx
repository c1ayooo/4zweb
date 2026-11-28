import type { ReactNode } from 'react'
import { cn, useTheme } from '@cyber/theme'

/**
 * 左上角品牌锁排: 单个字标，随主题切换 (`wordmark-white.svg` / `wordmark-black.svg`)。
 *
 * 图标包里的 mark 与 wordmark 都以「4」为主形，并排会重复，所以侧栏只用
 * 字标；方形 mark 留给浏览器标签（`public/favicon.svg`）和需要方标的场景。
 *
 * `compact` 是紧凑侧栏里的同一个字标：宽度 63.5px ↔ 48px 由 CSS 过渡，高度
 * 按固有比例（443×265）自动跟随。折叠前后渲染的是同一个 img 元素，所以
 * 收缩是一段连续的等比缩小——不换图、不重挂载、不出现先放大再缩小的中间态。
 */
export function Brand({ badge, className, compact }: { badge?: ReactNode; className?: string; compact?: boolean }) {
  const { isDark } = useTheme()
  return (
    <div className={cn('flex min-w-0 items-center gap-2.5', className)}>
      <img
        src={isDark ? '/static/logo/wordmark-white.svg' : '/static/logo/wordmark-black.svg'}
        alt="4zrcin"
        draggable={false}
        className={cn(
          'shrink-0 select-none transition-[width] duration-200 ease-in-out',
          // 63.5px = 38px 高时的固有宽度；两个状态都给显式宽度，width 才可插值。
          compact ? 'h-auto w-12' : 'h-auto w-[63.5px]',
        )}
      />
      {badge ? <div className="ml-auto shrink-0">{badge}</div> : null}
    </div>
  )
}
