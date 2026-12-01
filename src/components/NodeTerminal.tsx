import { useEffect, useRef, useState } from 'react'
import { Terminal as XTerm } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { X } from 'lucide-react'
import { Button } from '@cyber/ui'
import { projectID } from '@/lib/api'

/**
 * A PTY on an AOP node, embedded in the nodes page (no dialog). The host is a
 * `cyber-scan` node the Hub discovered (or the local paired scan); the console
 * proxies its PTY bytes. The host's own web UI is not embedded (D11).
 */
export function NodeTerminal({
  node,
  mode = 'shell',
  onClose,
  resolveURL,
  chrome = true,
  subtitle,
  onExit,
  onDisconnect,
  onConnect,
}: {
  node: string
  mode?: 'shell' | 'repl'
  onClose?: () => void
  /** Overrides the default node endpoint. Called with the fitted terminal size. */
  resolveURL?: (cols: number, rows: number) => string
  /** False for a caller that already owns the frame and header. */
  chrome?: boolean
  subtitle?: string
  onExit?: (message: string, fatal: boolean) => void
  onDisconnect?: () => void
  onConnect?: () => void
}) {
  // A callback ref (not a ref object) so the effect runs after the pane has
  // attached: the panel mounts conditionally, and an effect keyed only on
  // `node` can run before the div exists.
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const [hint, setHint] = useState('连接中…')
  // Callbacks are refs so a parent render cannot tear down a live terminal.
  const exitRef = useRef(onExit)
  const disconnectRef = useRef(onDisconnect)
  const connectRef = useRef(onConnect)
  const resolveRef = useRef(resolveURL)
  useEffect(() => {
    exitRef.current = onExit
    disconnectRef.current = onDisconnect
    connectRef.current = onConnect
    resolveRef.current = resolveURL
  })

  useEffect(() => {
    if (!host) return
    let disposed = false
    setHint('连接中…')
    // The PTY is a themed console inside a themeable shell: read the live CSS
    // variables so the terminal canvas, the pane frame and the rest of the
    // console never disagree (light and dark both come from app.css tokens).
    const root = typeof document !== 'undefined' ? getComputedStyle(document.documentElement) : null
    const token = (name: string, fallback: string) => root?.getPropertyValue(name).trim() || fallback
    // Selection wash = the accent hue at 30%: derived from --primary instead of
    // a hardcoded dark-theme red, so it follows the theme like everything else.
    const hexToRgb = (value: string): [number, number, number] | null => {
      const hex = value.trim().replace('#', '')
      if (hex.length !== 6) return null
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
      ]
    }
    const rgb = hexToRgb(token('--primary', '#f28a7d'))
    const selectionBackground = rgb
      ? `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.30)`
      : 'rgba(242,138,125,0.30)'
    // A blinking caret is a persistent animation: honour the motion preference
    // at construction time (xterm has no CSS-only way to stop it).
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    const term = new XTerm({
      convertEol: true,
      cursorBlink: !reduceMotion,
      fontSize: 12,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      theme: {
        background: token('--background', '#121418'),
        foreground: token('--foreground', '#e6e8ec'),
        cursor: token('--ink-1', '#e6e8ec'),
        selectionBackground,
      },
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(host)
    fit.fit()

    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
    const project = projectID()
    const prefix = project ? `/p/${encodeURIComponent(project)}` : ''
    const url = resolveRef.current
      ? resolveRef.current(term.cols, term.rows)
      : `${proto}://${window.location.host}${prefix}/api/nodes/${encodeURIComponent(node)}/terminal?cols=${term.cols}&rows=${term.rows}&mode=${mode}`
    const socket = new WebSocket(url)
    socket.binaryType = 'arraybuffer'

    socket.onopen = () => {
      term.focus()
      fit.fit()
      connectRef.current?.()
    }
    socket.onmessage = (event) => {
      if (typeof event.data === 'string') {
        try {
          const msg = JSON.parse(event.data) as { type?: string; message?: string; fatal?: boolean }
          if (msg.type === 'status') {
            setHint(msg.message || '连接中…')
            return
          }
          if (msg.type === 'exit') {
            setHint('已断开')
            term.write(`\r\n\x1b[2m[${msg.message || '会话结束'}]\x1b[0m\r\n`)
            exitRef.current?.(msg.message || '', Boolean(msg.fatal))
          }
        } catch {
          /* a control frame we do not know: ignore it rather than corrupt the screen */
        }
        return
      }
      setHint('')
      term.write(new Uint8Array(event.data as ArrayBuffer))
    }
    socket.onclose = () => {
      setHint('已断开')
      if (!disposed) {
        term.write('\r\n\x1b[2m[连接已关闭]\x1b[0m\r\n')
        disconnectRef.current?.()
      }
    }

    const dataSub = term.onData((data) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(new TextEncoder().encode(data))
    })
    const resizeSub = term.onResize(({ cols, rows }) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'resize', cols, rows }))
    })
    // The pane is an embedded xterm, not a document: it has to re-fit whenever
    // the *pane* changes size (a graph dock resize, a split layout), not only
    // when the window does. ResizeObserver coalesces a burst of size changes
    // into one fit per frame, and xterm's own textarea keeps keyboard focus.
    const fitOnce = () => {
      try {
        fit.fit()
      } catch {
        /* the pane may already be unmounting */
      }
    }
    let frame = 0
    const scheduleFit = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        fitOnce()
      })
    }
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleFit) : null
    observer?.observe(host)

    return () => {
      disposed = true
      if (frame) cancelAnimationFrame(frame)
      observer?.disconnect()
      dataSub.dispose()
      resizeSub.dispose()
      socket.close()
      term.dispose()
    }
  }, [node, host, mode])

  const label = node
  const sub = subtitle ?? (mode === 'repl' ? 'scan REPL' : '节点 shell')
  if (!chrome) {
    return <div ref={setHost} role="region" aria-label={`${label} 终端`} className="min-h-0 flex-1 p-1.5" />
  }
  return (
    <div
      role="region"
      aria-label={`${label} ${sub} 终端`}
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-hairline bg-background"
    >
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-hairline bg-surface-1 px-4">
        <span className="truncate font-mono text-[12px] text-ink">{label}</span>
        <span className="text-[11px] text-ink-3">{sub}</span>
        {hint && <span className="zrcin-break truncate text-[11px] text-ink-3">· {hint}</span>}
        {onClose && (
          <Button size="icon-sm" variant="ghost" className="ml-auto shrink-0" onClick={onClose} title="关闭终端" aria-label="关闭终端">
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
      <div ref={setHost} className="min-h-0 flex-1 p-1.5" />
    </div>
  )
}
