import { RefreshCw } from 'lucide-react'
import { Badge, Button, SkeletonList } from '@cyber/ui'
import { Panel } from '@/components/Page'
import { api } from '@/lib/api'
import { usePoll } from '@/lib/hooks'
import { fmtTime } from '@/lib/format'
import {
  inboxHostLabel,
  inboxHostVariant,
  inboxMessageStateLabel,
  inboxMessageStateVariant,
} from '@/lib/inbox'
import type { InboxMessage, InboxResponse } from '@/lib/types'

function rowLine(message: InboxMessage): string {
  const session = message.source_session ? ` · ${message.source_session}` : ''
  return `${message.sender}${session}`
}

function InboxRow({ message }: { message: InboxMessage }) {
  return (
    <li className="flex items-start gap-2 px-2 py-1.5">
      <Badge variant={inboxMessageStateVariant(message.state)}>{inboxMessageStateLabel(message.state)}</Badge>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12px] text-ink-1" title={message.text}>
          {message.text || '（无正文）'}
        </div>
        <div className="truncate text-[11px] text-ink-3" title={rowLine(message)}>
          {rowLine(message)}
          {message.targets && message.targets.length > 0 ? ` → ${message.targets.join(', ')}` : ''}
        </div>
        {message.error && (
          <div className="text-[11px] leading-4 text-danger" title={message.error}>
            {message.error}
          </div>
        )}
      </div>
      <time className="shrink-0 font-mono text-[10px] text-ink-3">
        {fmtTime(message.updated_at || message.created_at).slice(6)}
      </time>
    </li>
  )
}

/** The embedded inbox router's read face (38-01): host state and the two
 *  receipt words. Rows are envelopes, not conversation; they never enter the
 *  message timeline above. */
export function InboxRouterCard() {
  const inbox = usePoll<InboxResponse>(api.inbox, 4000)
  const view = inbox.data
  const rows = view?.messages?.slice(0, 6) ?? []
  return (
    <Panel
      title="路由（inbox）"
      extra={
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="刷新路由状态"
          title="刷新路由状态"
          onClick={() => inbox.reload()}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${inbox.loading ? 'motion-safe:animate-spin' : ''}`} />
        </Button>
      }
    >
      {inbox.loading && !view && <SkeletonList count={2} />}
      {inbox.error && <p className="px-2 py-1 text-[11px] text-ink-3">读取路由状态失败：{inbox.error}</p>}
      {view && (
        <>
          <div className="flex flex-wrap items-center gap-1.5 px-2 py-1 text-[11px]">
            <Badge variant={inboxHostVariant(view.host.state)}>{inboxHostLabel(view.host.state)}</Badge>
            <span className="zrcin-nums text-ink-3">已收下 {view.received} · 已路由 {view.routed}</span>
          </div>
          {view.host.reason && (
            <p className="px-2 pb-1 text-[11px] leading-4 text-ink-3" title={view.host.reason}>
              {view.host.reason}
            </p>
          )}
          {rows.length === 0 ? (
            <p className="px-2 py-1 text-[11px] text-ink-3">暂无路由消息。</p>
          ) : (
            <ul role="list" aria-label="路由回执" className="divide-y divide-hairline">
              {rows.map((message) => (
                <InboxRow key={message.id} message={message} />
              ))}
            </ul>
          )}
        </>
      )}
    </Panel>
  )
}
