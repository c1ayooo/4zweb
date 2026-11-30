import { Badge } from '@cyber/ui'
import { HONEYPOT_LABEL, honeypotBadge, honeypotMatchLabel, honeypotScore } from '@/lib/assets'
import { fmtTime } from '@/lib/format'
import type { AssetHoneypot } from '@/lib/types'

/**
 * The static honeypot hint as the asset surfaces show it. It is a display
 * projection of the engine's sidecar: the badge says a target looked like a
 * honeypot, the section says which signature matched on which observed field
 * and which run observed it. It is never a fact and never a verdict, so the
 * badge uses a neutral variant rather than a semantic verdict colour.
 */
export function HoneypotBadge({ hint, className }: { hint?: AssetHoneypot; className?: string }) {
  const badge = honeypotBadge(hint)
  if (!badge) return null
  return (
    <Badge size="sm" variant="secondary" title={badge.title} className={className}>
      {badge.label}
    </Badge>
  )
}

/** One target's observation source: tool, navigable run, time. */
function Source({ tool, runID, at, className }: { tool?: string; runID?: string; at?: string; className?: string }) {
  return (
    <span className={`zrcin-nums font-mono text-[11px] text-ink-3 ${className ?? ''}`}>
      {tool && <span>{tool} · </span>}
      {runID && (
        <a
          href={`?view=runs&run=${encodeURIComponent(runID)}`}
          className="underline-offset-2 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          {runID}
        </a>
      )}
      {at && <span>{runID ? ' · ' : ''}{fmtTime(at)}</span>}
    </span>
  )
}

/** One block: per target its score, source (tool · run · time), and every
 *  matching signature with its evidence. No explanatory paragraph. */
export function HoneypotSection({ hint }: { hint: AssetHoneypot }) {
  if (hint.targets.length === 0) return null
  return (
    <section aria-label={HONEYPOT_LABEL}>
      <div className="zrcin-eyebrow mb-1">
        {HONEYPOT_LABEL} <span className="zrcin-nums font-mono text-ink-3">最高 {honeypotScore(hint.score)}</span>
      </div>
      <ul role="list" className="zrcin-inset divide-y divide-hairline rounded-lg">
        {hint.targets.map((target) => (
          <li key={target.target} className="space-y-1 px-2.5 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="zrcin-break font-mono text-[11px] text-ink">{target.target}</span>
              <Badge size="sm" variant="secondary">{honeypotScore(target.score)}</Badge>
              <Source tool={target.tool} runID={target.run_id} at={target.at} className="ml-auto" />
            </div>
            {target.hits.map((hit) => (
              <div key={hit.id} className="text-[11px] leading-5 text-ink-2">
                <span className="font-mono text-ink">{hit.name || hit.id}</span>
                {hit.name && <span className="ml-1 font-mono text-ink-3">{hit.id}</span>}
                <span className="zrcin-nums ml-1 font-mono text-ink-3">{honeypotScore(hit.confidence)}</span>
                {hit.run_id && hit.run_id !== target.run_id && (
                  <Source tool={hit.tool} runID={hit.run_id} at={hit.at} className="ml-2" />
                )}
                <ul role="list" className="mt-0.5">
                  {hit.matches.map((match, index) => (
                    <li key={`${match.field}-${index}`} className="zrcin-break text-[12px] leading-5 text-ink-2">
                      {honeypotMatchLabel(match)}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </li>
        ))}
      </ul>
    </section>
  )
}
