import type { Event } from './types.ts'

/**
 * JEV 接管段的数据面。
 *
 * 后端 internal/aopexec/jev.go 把引擎的 cyber.jev.RuntimeEvent 解码成 journal
 * 行：接管（jev_takeover）、交回（jev_handoff，带原因与代码）、库变更
 * （jev_library_change，学习与编译的状态）。这里把三类行收拢成一段视图；
 * 由 Reflex 执行的工具调用不在其中——它们已经是标准 tool_call/tool_result
 * 行（emitter=jev），走事件流里既有的工具行渲染。
 */

export interface JevTakeoverRow {
  index: number
  reflexID: string
}

export interface JevHandoffRow {
  index: number
  reason: string
  code: string
}

export interface JevLibraryRow {
  index: number
  state: string
  reason: string
  /** 变更来自回合结束后的后台学习管线，而不是这一轮的接管。 */
  background: boolean
}

export interface JevRunView {
  takeovers: JevTakeoverRow[]
  handoffs: JevHandoffRow[]
  library: JevLibraryRow[]
}

function clean(value: string | undefined): string {
  return (value ?? '').trim()
}

/** 收拢一次 run 的 JEV 行；没有任何接管/交回/库变更时为 null（普通 run 不渲染这一段）。 */
export function parseJevRows(events: Event[]): JevRunView | null {
  const takeovers: JevTakeoverRow[] = []
  const handoffs: JevHandoffRow[] = []
  const library: JevLibraryRow[] = []
  events.forEach((event, index) => {
    if (event.kind === 'jev_takeover') {
      takeovers.push({ index, reflexID: clean(event.jev_reflex_id) })
    } else if (event.kind === 'jev_handoff') {
      handoffs.push({ index, reason: clean(event.jev_reason), code: clean(event.jev_code) })
    } else if (event.kind === 'jev_library_change') {
      library.push({
        index,
        state: clean(event.jev_state),
        reason: clean(event.jev_reason),
        background: !!event.jev_background,
      })
    }
  })
  if (takeovers.length === 0 && handoffs.length === 0 && library.length === 0) return null
  return { takeovers, handoffs, library }
}
