import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from '@cyber/ui'

// copyText is best effort: the value is visible either way, and a browser
// without the async clipboard API must not turn a copy into an error page.
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** One copy affordance for commands, secrets and generated files. Text mode
 *  labels the button; iconOnly is for dense rows and keeps the same live
 *  feedback and aria-label. */
export function CopyButton({
  text,
  label = '复制',
  disabled,
  title,
  iconOnly = false,
}: {
  text: string
  label?: string
  disabled?: boolean
  title?: string
  iconOnly?: boolean
}) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      size={iconOnly ? 'icon-xs' : 'xs'}
      variant="ghost"
      disabled={disabled}
      title={title}
      aria-label={label}
      onClick={async (event) => {
        event.stopPropagation()
        if (await copyText(text)) {
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1200)
        }
      }}
    >
      {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
      {!iconOnly && <span aria-live="polite">{copied ? '已复制' : label}</span>}
      {iconOnly && <span className="sr-only" aria-live="polite">{copied ? '已复制' : label}</span>}
    </Button>
  )
}
