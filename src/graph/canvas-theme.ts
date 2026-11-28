// The canvas palette, driven by the same design tokens the DOM uses.
//
// Historically this table was a copy of app.css's dark values, which made the
// graph a permanently dark island inside a themeable shell. The tables here are
// rebuilt from the CSS custom properties on `documentElement` whenever the theme
// changes (`zrcin:themechange`, dispatched by ThemeProvider): dark and light
// paint from one source of truth, and no colour is written twice.
//
// `nodeColor` / `edgeColor` in graph/render.ts remain the only places a colour
// is *chosen*; this module only owns what the colours *are*. The record objects
// are mutated in place, and the scalar colours are live `let` bindings reassigned
// on the same rebuild, so every importer — the minimap, the legend, the contract
// tests — sees the same palette update without re-subscribing.
//
// Node tests import render.ts without a DOM: `ensureCanvasTheme` is a no-op
// there and the tables keep the dark defaults below.

export const CANVAS = {
  background: '#121418',
  surface: '#1b1e24',
  hairline: '#23272e',
  ink: '#e6e8ec',
  ink2: '#a7b0bf',
  ink3: '#8a94a6',
  primary: '#f28a7d',
  success: '#5ecf9c',
  warning: '#e8c765',
  caution: '#efb27b',
  info: '#8fb3e8',
  review: '#6fd6be',
  ai: '#b39ef0',
  stopped: '#e0a3bc',
  // The asset graph's own kinds (spec #1 工单7/#8). A fence standing, when a
  // node has one, replaces the kind colour: on an asset map the red lines are
  // read before the taxonomy. Each kind keeps a hue of its own (the render
  // contract test forbids two fact kinds sharing one).
  domain: '#82c7e8',
  range: '#e0a96b',
  evidence: '#a5b1c5',
  intent: '#bfa6f2',
}

export const FACT_COLORS: Record<string, string> = {
  vuln: CANVAS.primary,
  cred: CANVAS.ai,
  host: CANVAS.info,
  service: CANVAS.success,
  loot: CANVAS.warning,
  artifact: CANVAS.caution,
  note: CANVAS.ink3,
  domain: CANVAS.domain,
  range: CANVAS.range,
  url: CANVAS.review,
  evidence: CANVAS.evidence,
  intent: CANVAS.intent,
}

/** Fence standing → fill. Mirrors FENCE_LABELS on the asset page. */
export const FENCE_COLORS: Record<string, string> = {
  in_fence: CANVAS.success,
  pending: CANVAS.warning,
  denied: CANVAS.primary,
  unregistered: CANVAS.ink3,
}

export const INTENT_COLORS: Record<string, string> = {
  running: CANVAS.primary,
  claimed: CANVAS.warning,
  pending: CANVAS.warning,
  waiting: CANVAS.warning,
  reviewing: CANVAS.review,
  done: CANVAS.success,
  failed: CANVAS.ai,
  review_failed: CANVAS.caution,
  parked: CANVAS.ink3,
  stopped: CANVAS.stopped,
}

// Green is the "reading choice" family: a reference is a dashed green line, a
// pin is the same hue as a solid double line, so the operator never has to guess
// whether a relation is a gate (blue premise) or context they asked to see.
export let PIN_COLOR = 'rgba(94,207,156,0.95)'
export let REFERENCE_COLOR = 'rgba(94,207,156,0.82)'

export let KEYBOARD_FOCUS_RING = 'rgba(143,179,232,0.95)'
export let REVIEW_RING = 'rgba(232,199,101,0.9)'
export let MATCH_RING = 'rgba(242,138,125,0.7)'
export let HOVER_RING = 'rgba(230,232,236,0.42)'
export let SELECTION_RING = 'rgba(230,232,236,0.95)'

/** The relation colours the legend has to explain, in one place. */
export const EDGE_COLORS: Record<string, string> = {
  produced: 'rgba(242,138,125,0.45)',
  brief: 'rgba(138,148,166,0.65)',
  host: 'rgba(138,148,166,0.5)',
  goal: 'rgba(232,199,101,0.62)',
  spawn: 'rgba(179,158,240,0.9)',
  premise: 'rgba(143,179,232,0.72)',
  premiseBlocked: 'rgba(242,138,125,0.85)',
  reference: REFERENCE_COLOR,
  pin: PIN_COLOR,
  supports: 'rgba(232,199,101,0.7)',
  origin: 'rgba(179,158,240,0.55)',
}

/** Boundary leaves keep a glyph per reason they are not on the map. */
export const BOUNDARY_COLORS: Record<string, string> = {
  not_loaded: CANVAS.ink3,
  missing: 'rgba(242,138,125,0.72)',
  rejected: 'rgba(179,158,240,0.72)',
  withdrawn: 'rgba(232,199,101,0.72)',
}

export let PROJECT_COLOR = CANVAS.ink3
export const GOAL_COLORS = { met: CANVAS.success, open: CANVAS.warning }

// 发起者 is the graph's *second* channel: status colour stays the first one, so
// these marks are shape-only and neutral — reading them never depends on hue.
export let ORIGIN_MARKER_COLOR = 'rgba(230,232,236,0.9)'
/** Native-subagent satellites: neutral by design (temporary helper, not work). */
export let HELPER_MARKER_COLOR = 'rgba(230,232,236,0.8)'

/**
 * Composite strokes and fills paint() writes literally (label pills, badge
 * rings, lane dividers…). Rebuilt with the palette so the canvas never mixes
 * token hues with hardcoded dark-theme washes.
 */
export const PAINT = {
  /** Background dot grid. */
  bgDot: 'rgba(167,176,191,0.10)',
  /** Layered depth-band divider. */
  laneLine: 'rgba(138,148,166,0.4)',
  /** Floating fact-label pill. */
  factLabelBg: 'rgba(18,20,24,0.75)',
  labelInk: 'rgba(230,232,236,0.92)',
  /** Floater/step pill bodies. */
  pillBg: 'rgba(27,30,36,0.92)',
  pillBgSolid: 'rgba(27,30,36,0.95)',
  pillBgSealed: 'rgba(47,83,72,0.94)',
  /** Model-name small print inside a pill. */
  modelSmall: 'rgba(167,176,191,0.7)',
  /** Badge outer ring (the "cut-out" stroke against the canvas). */
  badgeRing: 'rgba(18,20,24,0.9)',
  /** Unselected fact outline. */
  factStroke: 'rgba(18,20,24,0.6)',
  /** Dark separator under emphasised chain edges. */
  chainUnder: 'rgba(7,9,12,0.85)',
  /** Attempt-badge fill (hard-gate blue family). */
  attemptFill: 'rgba(143,179,232,0.92)',
  /** Depth-band caption ink. */
  depthLabel: 'rgba(167,176,191,0.6)',
  /** Running comet trail. */
  comet: 'rgba(230,232,236,0.92)',
  /** Strong hover / match rings (non-keyboard paths). */
  matchRingStrong: 'rgba(242,138,125,0.9)',
  hoverRingStrong: 'rgba(230,232,236,0.7)',
  /** Minimap viewport chrome. */
  viewportDim: 'rgba(8,10,13,0.42)',
  viewportFrame: 'rgba(230,232,236,0.95)',
  viewportHighlight: 'rgba(230,232,236,0.05)',
  viewportFrameUnder: 'rgba(8,10,13,0.8)',
}

/** Parse `#rgb`/`#rrggbb` into an `rgba()` string at `alpha`. */
export function withAlpha(color: string, alpha: number): string {
  const value = color.trim()
  const hex = value.startsWith('#') ? value.slice(1) : ''
  if (hex.length === 3) {
    const r = parseInt(hex[0] + hex[0], 16)
    const g = parseInt(hex[1] + hex[1], 16)
    const b = parseInt(hex[2] + hex[2], 16)
    return `rgba(${r},${g},${b},${alpha})`
  }
  if (hex.length === 6) {
    const r = parseInt(hex.slice(0, 2), 16)
    const g = parseInt(hex.slice(2, 4), 16)
    const b = parseInt(hex.slice(4, 6), 16)
    return `rgba(${r},${g},${b},${alpha})`
  }
  return value
}

/** Linear mix of two hex colours: `t = 0` is `a`, `t = 1` is `b`. */
export function mixHex(a: string, b: string, t: number): string {
  const parse = (value: string): [number, number, number] | null => {
    const hex = value.trim().replace('#', '')
    if (hex.length !== 6) return null
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ]
  }
  const pa = parse(a)
  const pb = parse(b)
  if (!pa || !pb) return a
  const c = pa.map((av, i) => Math.round(av + (pb[i] - av) * t))
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

function rebuildDerived(): void {
  const c = CANVAS
  for (const key of Object.keys(FACT_COLORS)) delete FACT_COLORS[key]
  Object.assign(FACT_COLORS, {
    vuln: c.primary,
    cred: c.ai,
    host: c.info,
    service: c.success,
    loot: c.warning,
    artifact: c.caution,
    note: c.ink3,
    domain: c.domain,
    range: c.range,
    url: c.review,
    evidence: c.evidence,
    intent: c.intent,
  })
  for (const key of Object.keys(FENCE_COLORS)) delete FENCE_COLORS[key]
  Object.assign(FENCE_COLORS, {
    in_fence: c.success,
    pending: c.warning,
    denied: c.primary,
    unregistered: c.ink3,
  })
  for (const key of Object.keys(INTENT_COLORS)) delete INTENT_COLORS[key]
  Object.assign(INTENT_COLORS, {
    running: c.primary,
    claimed: c.warning,
    pending: c.warning,
    waiting: c.warning,
    reviewing: c.review,
    done: c.success,
    failed: c.ai,
    review_failed: c.caution,
    parked: c.ink3,
    stopped: c.stopped,
  })
  PIN_COLOR = withAlpha(c.success, 0.95)
  REFERENCE_COLOR = withAlpha(c.success, 0.82)
  KEYBOARD_FOCUS_RING = withAlpha(c.info, 0.95)
  REVIEW_RING = withAlpha(c.warning, 0.9)
  MATCH_RING = withAlpha(c.primary, 0.7)
  HOVER_RING = withAlpha(c.ink, 0.42)
  SELECTION_RING = withAlpha(c.ink, 0.95)
  for (const key of Object.keys(EDGE_COLORS)) delete EDGE_COLORS[key]
  Object.assign(EDGE_COLORS, {
    produced: withAlpha(c.primary, 0.45),
    brief: withAlpha(c.ink3, 0.65),
    host: withAlpha(c.ink3, 0.5),
    goal: withAlpha(c.warning, 0.62),
    spawn: withAlpha(c.ai, 0.9),
    premise: withAlpha(c.info, 0.72),
    premiseBlocked: withAlpha(c.primary, 0.85),
    reference: REFERENCE_COLOR,
    pin: PIN_COLOR,
    supports: withAlpha(c.warning, 0.7),
    origin: withAlpha(c.ai, 0.55),
  })
  for (const key of Object.keys(BOUNDARY_COLORS)) delete BOUNDARY_COLORS[key]
  Object.assign(BOUNDARY_COLORS, {
    not_loaded: c.ink3,
    missing: withAlpha(c.primary, 0.72),
    rejected: withAlpha(c.ai, 0.72),
    withdrawn: withAlpha(c.warning, 0.72),
  })
  PROJECT_COLOR = c.ink3
  GOAL_COLORS.met = c.success
  GOAL_COLORS.open = c.warning
  ORIGIN_MARKER_COLOR = withAlpha(c.ink, 0.9)
  HELPER_MARKER_COLOR = withAlpha(c.ink, 0.8)
  Object.assign(PAINT, {
    bgDot: withAlpha(c.ink2, 0.1),
    laneLine: withAlpha(c.ink3, 0.4),
    factLabelBg: withAlpha(c.background, 0.75),
    labelInk: withAlpha(c.ink, 0.92),
    pillBg: withAlpha(c.surface, 0.92),
    pillBgSolid: withAlpha(c.surface, 0.95),
    pillBgSealed: withAlpha(mixHex(c.surface, c.success, 0.3), 0.94),
    modelSmall: withAlpha(c.ink2, 0.7),
    badgeRing: withAlpha(c.background, 0.9),
    factStroke: withAlpha(c.background, 0.6),
    chainUnder: withAlpha(c.background, 0.85),
    attemptFill: withAlpha(c.info, 0.92),
    depthLabel: withAlpha(c.ink2, 0.6),
    comet: withAlpha(c.ink, 0.92),
    matchRingStrong: withAlpha(c.primary, 0.9),
    hoverRingStrong: withAlpha(c.ink, 0.7),
    viewportDim: withAlpha(c.background, 0.42),
    viewportFrame: withAlpha(c.ink, 0.95),
    viewportHighlight: withAlpha(c.ink, 0.05),
    viewportFrameUnder: withAlpha(c.background, 0.8),
  })
}

let dirty = true

/** Mark the palette stale; the next paint re-reads the CSS tokens. */
export function invalidateCanvasTheme(): void {
  dirty = true
}

/** Re-read the theme tokens into the palette. Cheap after the first call. */
export function ensureCanvasTheme(): void {
  if (!dirty || typeof document === 'undefined') return
  dirty = false
  const styles = getComputedStyle(document.documentElement)
  const token = (name: string, fallback: string): string =>
    styles.getPropertyValue(name).trim() || fallback
  const c = CANVAS as unknown as Record<string, string>
  for (const [key, varName] of Object.entries(TOKEN_MAP)) {
    c[key] = token(varName, DARK_DEFAULTS[key])
  }
  rebuildDerived()
}

/** Token name per palette field. The field set is fixed; unknown keys fall back. */
const TOKEN_MAP: Record<string, string> = {
  background: '--background',
  surface: '--card',
  hairline: '--hairline',
  ink: '--ink-1',
  ink2: '--ink-2',
  ink3: '--ink-3',
  primary: '--primary',
  success: '--success',
  warning: '--warning',
  caution: '--caution',
  info: '--info',
  review: '--review',
  ai: '--ai',
  stopped: '--stopped',
  domain: '--chart-domain',
  range: '--chart-range',
  evidence: '--chart-evidence',
  intent: '--chart-intent',
}

const DARK_DEFAULTS: Record<string, string> = { ...CANVAS }

if (typeof window !== 'undefined') {
  window.addEventListener('zrcin:themechange', invalidateCanvasTheme)
}
