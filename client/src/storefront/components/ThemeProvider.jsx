import { useEffect } from 'react'
import { storefrontTheme } from '../data/theme'

const colorVariableMap = {
  primary: '--brand-primary',
  secondary: '--brand-ink',
  background: '--brand-canvas',
  surface: '--brand-surface',
  accent: '--brand-accent',
  sand: '--brand-sand',
  line: '--brand-line',
  muted: '--brand-muted',
}

export function ThemeProvider({ children }) {
  useEffect(() => {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    const { colors, typography } = storefrontTheme

    Object.entries(colors).forEach(([key, value]) => {
      const variable = colorVariableMap[key]
      if (variable) root.style.setProperty(variable, value)
    })

    root.style.setProperty('--brand-font-display', typography.displayStack)
    root.style.setProperty('--brand-font-sans', typography.bodyStack)
    root.style.setProperty('--brand-font-editorial', typography.editorialStack)

    const themeColor = document.querySelector('meta[name="theme-color"]')
    if (themeColor) themeColor.setAttribute('content', colors.background)
  }, [])

  return children
}
