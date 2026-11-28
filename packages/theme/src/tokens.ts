import { createContext, useContext } from 'react'

export type Theme = 'dark' | 'light'

export interface ThemeTokens {
  bgRoot: string
  bgSurface: string
  bgCard: string
  bgCardHover: string
  bgCardSelected: string
  bgInput: string
  bgOverlay: string
  bgElevated: string

  border: string
  borderActive: string
  borderSubtle: string

  text: string
  textMuted: string
  textDim: string

  accent: string
  accentHover: string
  accentSubtle: string

  green: string
  yellow: string
  red: string
  orange: string
  purple: string

  shadowPop: string
  shadowCard: string
  shadowElevated: string
  shadowGlow: string
  solidAccent: string
  fontSans: string
  fontMono: string
}

const FONT_SANS = "'Inter', 'Noto Sans SC', 'PingFang SC', system-ui, -apple-system, sans-serif"
const FONT_MONO = "'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, monospace"

// Dark theme is designed as a dark surface, not an inverted light one:
// near-black grey canvas (#121418), soft grey-white ink (#e6e8ec ≈15:1),
// a luminance ladder for elevation (#121418 → #1b1e24 → #252931) separated by
// 1px hairlines, and softened accent tints that clear WCAG AA (4.5:1) on the
// surfaces they land on.
const darkTokens: ThemeTokens = {
  bgRoot: '#121418',
  bgSurface: '#1b1e24',
  bgCard: '#1b1e24',
  bgCardHover: '#23272f',
  bgCardSelected: '#252931',
  bgInput: '#171a20',
  bgOverlay: 'rgba(6,8,12,0.6)',
  bgElevated: '#252931',

  border: 'rgba(255,255,255,0.10)',
  borderActive: '#f28a7d',
  borderSubtle: 'rgba(255,255,255,0.06)',

  text: '#e6e8ec',
  textMuted: '#9aa3b2',
  textDim: '#8a94a6',

  accent: '#8fb3e8',
  accentHover: '#a9c5f0',
  accentSubtle: 'rgba(143,179,232,0.14)',

  green: '#5ecf9c',
  yellow: '#e8c765',
  red: '#f28a7d',
  orange: '#efb27b',
  purple: '#b39ef0',

  shadowPop: 'rgba(0,0,0,0.40)',
  shadowCard: '0 1px 2px rgba(0,0,0,0.25)',
  shadowElevated: '0 12px 40px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,255,255,0.07)',
  shadowGlow: '0 0 20px rgba(143,179,232,0.15)',
  solidAccent: '#e06a5b',
  fontSans: FONT_SANS,
  fontMono: FONT_MONO,
}

const lightTokens: ThemeTokens = {
  bgRoot: '#f6f8fa',
  bgSurface: '#ffffff',
  bgCard: '#f0f2f5',
  bgCardHover: '#e8ebef',
  bgCardSelected: '#eaf0ff',
  bgInput: '#fafbfc',
  bgOverlay: 'rgba(12,15,20,0.35)',
  bgElevated: '#ffffff',

  border: 'rgba(12,15,20,0.10)',
  borderActive: '#3b6fce',
  borderSubtle: 'rgba(12,15,20,0.05)',

  text: '#111827',
  textMuted: '#4b5563',
  textDim: '#9ca3af',

  accent: '#3b6fce',
  accentHover: '#2d5ab5',
  accentSubtle: 'rgba(59,111,206,0.08)',

  green: '#0f8a6e',
  yellow: '#947614',
  red: '#c53554',
  orange: '#a66c12',
  purple: '#7c5cbf',

  shadowPop: 'rgba(12,15,20,0.10)',
  shadowCard: '0 1px 3px rgba(12,15,20,0.04)',
  shadowElevated: '0 12px 36px rgba(12,15,20,0.10), 0 0 0 1px rgba(59,111,206,0.06)',
  shadowGlow: '0 0 20px rgba(59,111,206,0.12)',
  solidAccent: '#111827',

  fontSans: FONT_SANS,
  fontMono: FONT_MONO,
}

export function getTokens(theme: Theme): ThemeTokens {
  return theme === 'dark' ? darkTokens : lightTokens
}

export function tokensToCSS(tokens: ThemeTokens): Record<string, string> {
  return {
    '--bg-root': tokens.bgRoot,
    '--bg-surface': tokens.bgSurface,
    '--bg-card': tokens.bgCard,
    '--bg-card-hover': tokens.bgCardHover,
    '--bg-card-selected': tokens.bgCardSelected,
    '--bg-input': tokens.bgInput,
    '--bg-overlay': tokens.bgOverlay,
    '--bg-elevated': tokens.bgElevated,
    '--border': tokens.border,
    '--border-active': tokens.borderActive,
    '--border-subtle': tokens.borderSubtle,
    '--text': tokens.text,
    '--text-muted': tokens.textMuted,
    '--text-dim': tokens.textDim,
    '--accent': tokens.accent,
    '--accent-hover': tokens.accentHover,
    '--accent-subtle': tokens.accentSubtle,
    '--green': tokens.green,
    '--yellow': tokens.yellow,
    '--red': tokens.red,
    '--orange': tokens.orange,
    '--purple': tokens.purple,
    '--shadow-pop': tokens.shadowPop,
    '--shadow-card': tokens.shadowCard,
    '--shadow-elevated': tokens.shadowElevated,
    '--shadow-glow': tokens.shadowGlow,
    '--solid-accent': tokens.solidAccent,
    '--font-sans': tokens.fontSans,
    '--font-mono': tokens.fontMono,
  }
}

export interface ThemeContextValue {
  theme: Theme
  tokens: ThemeTokens
  isDark: boolean
  setTheme: (theme: Theme) => void
  toggle: () => void
}

export const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  tokens: darkTokens,
  isDark: true,
  setTheme: () => {},
  toggle: () => {},
})

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext)
}
