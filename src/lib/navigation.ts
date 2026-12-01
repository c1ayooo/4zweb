const navigationEvent = 'zrcin:navigate'

export function locationPath(): string {
  return window.location.pathname + window.location.search + window.location.hash
}

/**
 * A dirty form can refuse a same-document navigation (project switch, rail
 * click, Back). The guards run synchronously inside the click handler and ask
 * the operator themselves (window.confirm); beforeunload still covers real
 * reloads. On a refused popstate the browser has already moved, so the guard
 * result pushes the URL back and re-notifies React.
 */
const navigationGuards = new Set<() => boolean>()

/** The path the popstate revert restores to; only tracked while guards exist. */
let wired = false
let currentPath = ''

function guardsAllow(): boolean {
  for (const allow of navigationGuards) if (!allow()) return false
  return true
}

/** Wired lazily on the first guard: no guard, no listener, no import-time
 *  side effect (tests stub `window` without addEventListener). */
function wirePopstateRevert(): void {
  if (wired) return
  wired = true
  currentPath = locationPath()
  window.addEventListener('popstate', () => {
    if (guardsAllow()) {
      currentPath = locationPath()
      return
    }
    window.history.pushState(null, '', currentPath)
    window.dispatchEvent(new Event(navigationEvent))
  })
}

/** Register a synchronous guard; returns the unregister function. */
export function guardNavigation(allow: () => boolean): () => void {
  wirePopstateRevert()
  navigationGuards.add(allow)
  return () => { navigationGuards.delete(allow) }
}

/**
 * Same-document navigation must notify React as well as the browser history.
 *
 * Both happen in the same task, synchronously, and nothing animates the swap:
 * the click, the URL and the React render land in one commit, so the new view is
 * painted on the very next frame. That is the whole contract — a rail click, a
 * tab click and a graph node selection all go through here.
 *
 * It used to be wrapped in `document.startViewTransition` so the old and new
 * views cross-faded. That is gone on purpose:
 *
 *   - the browser captures its "new" snapshot on the rendering opportunity that
 *     follows the callback, but React commits the state change later, so the
 *     cross-fade ran between two *identical* frames and the real change appeared
 *     after it — a page-wide flash on every switch, worst on a node click where
 *     only one dock panel changes;
 *   - the snapshot pass plus the 120–160ms fade is pure added latency on a
 *     data-dense page, and it blocks the paint the operator is waiting for;
 *   - the console's feel is "instant", not "animated": motion that does not
 *     report something is noise.
 */
export function navigate(url: string, replace = false): void {
  if (!guardsAllow()) return
  if (url === locationPath()) return
  if (replace) window.history.replaceState(null, '', url)
  else window.history.pushState(null, '', url)
  if (wired) currentPath = locationPath()
  window.dispatchEvent(new Event(navigationEvent))
}

export function subscribeLocation(changed: () => void): () => void {
  const events = ['popstate', 'hashchange', navigationEvent]
  for (const event of events) window.addEventListener(event, changed)
  return () => { for (const event of events) window.removeEventListener(event, changed) }
}

/** A damaged or hand-written escape must not prevent the workspace rendering. */
export function decodeLocationPart(value: string): string {
  try { return decodeURIComponent(value) }
  catch { return value }
}
