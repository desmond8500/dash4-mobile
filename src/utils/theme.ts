import { isDarkTheme, type Theme } from '@dash4/shared'

const media = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-color-scheme: dark)') : null
let current: Theme = 'system'

const STYLE_KEY = 'dash4.lightStyle'

/** Style du thème : Mineral (blancs, gris verts), Paper (blancs cassés, gris chauds) ou Tabler (bleu, clair et sombre). */
const LIGHT_STYLES = ['mineral', 'paper', 'tabler'] as const
export type LightStyle = (typeof LIGHT_STYLES)[number]

const isLightStyle = (value: unknown): value is LightStyle => (LIGHT_STYLES as readonly unknown[]).includes(value)

/**
 * Choix proposé dans le profil : les thèmes clairs, Sombre (TYTO), Tabler sombre, ou comme l'appareil.
 * Tabler sombre = thème `dark` du compte avec le style `tabler` (comme sur le web).
 */
export type ThemeChoice = LightStyle | 'dark' | 'tabler-dark' | 'system'

export const THEME_CHOICES: { value: ThemeChoice; label: string }[] = [
  { value: 'mineral', label: 'Mineral' },
  { value: 'paper', label: 'Paper' },
  { value: 'tabler', label: 'Tabler' },
  { value: 'dark', label: 'Sombre' },
  { value: 'tabler-dark', label: 'Tabler sombre' },
  { value: 'system', label: "Comme l'appareil" },
]

/** Applique le thème du compte (palette sombre d'Ionic par la classe `ion-palette-dark`). */
export function applyTheme(theme: Theme | undefined): void {
  current = theme ?? 'system'
  document.documentElement.classList.toggle('ion-palette-dark', isDarkTheme(current, media?.matches ?? false))
}

/** Style clair gardé sur le téléphone (Mineral par défaut). */
export function storedLightStyle(): LightStyle {
  try {
    const v = localStorage.getItem(STYLE_KEY)
    return isLightStyle(v) ? v : 'mineral'
  } catch {
    return 'mineral'
  }
}

/** Applique le style clair (classe `theme-paper` ou `theme-tabler`) et le garde sur le téléphone. */
export function applyLightStyle(style: LightStyle, persist = true): void {
  for (const name of LIGHT_STYLES) document.documentElement.classList.toggle(`theme-${name}`, name === style)
  if (!persist) return
  try {
    localStorage.setItem(STYLE_KEY, style)
  } catch {
    // stockage indisponible : Mineral au prochain lancement
  }
}

/** Choix affiché pour un thème de compte et un style clair. */
export function themeChoice(theme: Theme, style: LightStyle): ThemeChoice {
  if (theme === 'dark') return style === 'tabler' ? 'tabler-dark' : 'dark'
  return theme === 'system' ? theme : style
}

/** Thème du compte et style clair correspondant à un choix. */
export function resolveChoice(choice: ThemeChoice, currentStyle: LightStyle): { theme: Theme; style: LightStyle } {
  if (isLightStyle(choice)) return { theme: 'light', style: choice }
  if (choice === 'tabler-dark') return { theme: 'dark', style: 'tabler' }
  // « Sombre » est celui de TYTO : on quitte Tabler ; « Comme l'appareil » garde le style, clair et sombre
  if (choice === 'dark') return { theme: 'dark', style: currentStyle === 'tabler' ? 'mineral' : currentStyle }
  return { theme: choice, style: currentStyle }
}

// « Comme l'appareil » : suit le changement de thème du téléphone
media?.addEventListener?.('change', () => applyTheme(current))
