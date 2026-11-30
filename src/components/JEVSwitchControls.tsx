import { useEffect, useId, useRef, useState } from 'react'
import { Switch } from '@cyber/ui'
import { api } from '@/lib/api'
import { jevProjectionNotice, jevSwitchStatus } from '@/lib/settings'
import type { JEVSwitchResult, SettingsJEVSummary } from '@/lib/types'

/**
 * The JEV takeover / learning switches, shared by the settings policy card and
 * the approvals hub: same online endpoint (POST /api/jev/switch), same status
 * line, same disabled reasons. No credentials here — the keys stay on the
 * settings card; a deployment without them greys the switches out and says why
 * instead of inventing a toggle that could not load.
 *
 * The standing values come from the projection; the last switch's answer
 * updates them until the next settings refresh.
 */
export function JEVSwitchControls({
  jev,
  onLiveMode,
}: {
  jev?: SettingsJEVSummary
  /** Mirrors the live takeover value (projection at first, switch answers
   *  after) to owners that gate other actions on it — the settings card's
   *  清除密钥 refuses while takeover is on. */
  onLiveMode?: (mode: string) => void
}) {
  const id = useId()
  const takeoverID = `${id}-takeover`
  const learningID = `${id}-learning`
  const [live, setLive] = useState({ mode: jev?.mode || 'off', learning: jev?.learning || 'auto' })
  const [switchResult, setSwitchResult] = useState<JEVSwitchResult | null>(null)
  const [switchBusy, setSwitchBusy] = useState(false)
  const [switchError, setSwitchError] = useState('')
  const switchLock = useRef(false)
  useEffect(() => {
    setLive({ mode: jev?.mode || 'off', learning: jev?.learning || 'auto' })
  }, [jev?.mode, jev?.learning])
  useEffect(() => {
    onLiveMode?.(live.mode)
  }, [live.mode, onLiveMode])

  async function applySwitches(mode: string, learning: string) {
    if (switchLock.current) return
    switchLock.current = true; setSwitchBusy(true); setSwitchError(''); setSwitchResult(null)
    try {
      const result = await api.switchJEVSwitches(mode, learning)
      setSwitchResult(result)
      setLive({ mode: result.mode || mode, learning: result.learning || learning })
    } catch (e) { setSwitchError(e instanceof Error ? e.message : String(e)) } finally { switchLock.current = false; setSwitchBusy(false) }
  }
  const configured = jev?.configured ?? false
  // 空闲时不渲染「当前：…」——开关行已经把现状说过一遍（走查 #1）。
  const switchStatus = switchResult ? jevSwitchStatus(switchResult, live.mode, live.learning) : null
  const projectionNotice = jevProjectionNotice(jev?.projection_bytes, live.mode)
  const takeoverOn = live.mode === 'auto'

  // An older server has no jev projection: render nothing rather than switches
  // whose push would be rejected.
  if (!jev) return null
  return (
    <div className="space-y-2.5" data-testid="jev-switches">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border border-hairline bg-surface-2/40 px-3 py-2.5">
        <div className="flex items-center gap-3">
          <Switch
            id={takeoverID}
            checked={takeoverOn}
            disabled={switchBusy || (!configured && !takeoverOn)}
            onCheckedChange={next => { void applySwitches(next ? 'auto' : 'off', live.learning) }}
            aria-label="JEV 接管开关"
          />
          <label htmlFor={takeoverID} className="cursor-pointer text-[12px] font-medium text-ink">
            接管 · {takeoverOn ? '自动' : '关'}
          </label>
        </div>
        <div className="flex items-center gap-3">
          <Switch
            id={learningID}
            checked={live.learning === 'auto'}
            disabled={switchBusy || !configured}
            onCheckedChange={next => { void applySwitches(live.mode, next ? 'auto' : 'frozen') }}
            aria-label="JEV 学习开关"
          />
          <label htmlFor={learningID} className="cursor-pointer text-[12px] font-medium text-ink">
            学习 · {live.learning === 'frozen' ? '冻结' : '自动'}
          </label>
        </div>
      </div>
      <p className="text-[11px] leading-relaxed text-ink-3">热接管通过不等于省钱，冷学习一次可能上百万 token。</p>
      {projectionNotice && <p className="text-[11px] leading-relaxed text-warning">{projectionNotice}</p>}
      {!configured && (
        <p className="text-[11px] leading-relaxed text-ink-3">
          {takeoverOn
            ? '没有 JEV 凭据：可以切回关，不能开启或改学习。'
            : '没有 JEV 凭据，接管与学习开关不可用（先在设置页保存 api_key）。'}
        </p>
      )}
      {/* The switch rows already say the standing values, so the status slot
          stays empty until something happens: busy reads 「切换中…」 (the same
          form the 全部转人工 button uses), then the last answer. */}
      {switchBusy ? (
        <span className="text-[12px] text-ink-2" role="status">切换中…</span>
      ) : switchStatus ? (
        <span
          className={`text-[12px] ${switchStatus.tone === 'success' ? 'text-success' : switchStatus.tone === 'warning' ? 'text-warning' : 'text-ink-2'}`}
          role="status"
        >
          {switchStatus.text}
        </span>
      ) : null}
      {switchError && <p className="text-[12px] text-destructive" role="alert">{switchError}</p>}
    </div>
  )
}
