import { Loader2 } from 'lucide-react'
import { cn } from '@cyber/theme'

interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg'
  className?: string
  label?: string
}

const sizeMap = {
  sm: 'h-4 w-4',
  md: 'h-6 w-6',
  lg: 'h-8 w-8',
}

export function Spinner({ size = 'md', className, label }: SpinnerProps) {
  return (
    <div className="flex items-center justify-center gap-2" role="status">
      <Loader2 className={cn('animate-spin text-primary', sizeMap[size], className)} aria-hidden="true" />
      {/* The visible label and the sr-only fallback are exclusive: with both,
          screen readers announce the busy state twice. */}
      {label ? <span className="text-ui text-ink-2">{label}</span> : <span className="sr-only">加载中</span>}
    </div>
  )
}
