import { createContext, useContext } from 'react'

export type Theme = 'dark' | 'light'

/**
 * The only theme state surface. The palette itself lives in `src/app.css`
 * (root-level CSS variables + `@theme inline` mapping): utilities like
 * `text-ink-2` resolve through CSS variables and need no JS token object.
 * Canvas consumers (`src/graph/canvas-theme.ts`) read the CSS variables
 * directly and repaint on the `zrcin:themechange` event ThemeProvider
 * dispatches, so there is no `useTheme().tokens` surface either.
 */
export interface ThemeContextValue {
  theme: Theme
  isDark: boolean
  setTheme: (theme: Theme) => void
  toggle: () => void
}

export const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  isDark: true,
  setTheme: () => {},
  toggle: () => {},
})

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext)
}
