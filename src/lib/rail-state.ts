/**
 * The rail's collapsed/expanded choice outlives the session: the operator who
 * prefers the icon rail should not re-expand it on every reload. The key is a
 * preference, not state the server owns, so it lives in localStorage alone —
 * a second tab syncs on its next toggle, not reactively.
 *
 * Every read/write is guarded: tests and restricted embeds render the shell
 * without localStorage, and a private-mode quota error must never break the
 * rail.
 */
const RAIL_COLLAPSED_KEY = 'zrcin:rail-collapsed'

export function readRailCollapsed(): boolean {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return false
    return window.localStorage.getItem(RAIL_COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

export function writeRailCollapsed(collapsed: boolean): void {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return
    window.localStorage.setItem(RAIL_COLLAPSED_KEY, collapsed ? '1' : '0')
  } catch {
    // A failed write loses the preference for this visit only; the rail state
    // itself is already applied and must not be rolled back.
  }
}
