import { isDarkTheme, type Theme } from '@dash4/shared'

const media = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-color-scheme: dark)') : null
let current: Theme = 'system'

const STYLE_KEY = 'dash4.lightStyle'

/** Style du thème clair TYTO : Mineral (blancs, gris verts) ou Paper (blancs cassés, gris chauds). */
export type LightStyle = 'mineral' | 'paper'

/** Choix proposé dans le profil : les deux thèmes clairs, le sombre, ou comme l'appareil. */
export type ThemeChoice = LightStyle | 'dark' | 'system'

export const THEME_CHOICES: { value: ThemeChoice; label: string }[] = [
  { value: 'mineral', label: 'Mineral' },
  { value: 'paper', label: 'Paper' },
  { value: 'dark', label: 'Sombre' },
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
    return localStorage.getItem(STYLE_KEY) === 'paper' ? 'paper' : 'mineral'
  } catch {
    return 'mineral'
  }
}

/** Applique le style clair (classe `theme-paper`) et le garde sur le téléphone. */
export function applyLightStyle(style: LightStyle, persist = true): void {
  document.documentElement.classList.toggle('theme-paper', style === 'paper')
  if (!persist) return
  try {
    localStorage.setItem(STYLE_KEY, style)
  } catch {
    // stockage indisponible : Mineral au prochain lancement
  }
}

/** Choix affiché pour un thème de compte et un style clair. */
export function themeChoice(theme: Theme, style: LightStyle): ThemeChoice {
  return theme === 'dark' || theme === 'system' ? theme : style
}

/** Thème du compte et style clair correspondant à un choix. */
export function resolveChoice(choice: ThemeChoice, currentStyle: LightStyle): { theme: Theme; style: LightStyle } {
  if (choice === 'mineral' || choice === 'paper') return { theme: 'light', style: choice }
  return { theme: choice, style: currentStyle }
}

// « Comme l'appareil » : suit le changement de thème du téléphone
media?.addEventListener?.('change', () => applyTheme(current))
