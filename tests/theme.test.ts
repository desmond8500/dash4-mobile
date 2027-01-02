import css from '../src/theme/tabler.css?raw'
import variables from '../src/theme/variables.css?raw'
import { describe, expect, it } from 'vitest'
import { applyLightStyle, resolveChoice, storedLightStyle, THEME_CHOICES, themeChoice } from '../src/utils/theme'

/** Rapport de contraste WCAG entre deux couleurs #rrggbb. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) =>
    [1, 3, 5].reduce((sum, i, n) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255
      return sum + [0.2126, 0.7152, 0.0722][n]! * (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    }, 0)
  const [x, y] = [lum(a), lum(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

describe('thème', () => {
  it('propose Tabler clair et sombre, sans changer le Sombre de TYTO', () => {
    expect(THEME_CHOICES.map((c) => c.value)).toEqual(['mineral', 'paper', 'tabler', 'dark', 'tabler-dark', 'system'])
    expect(resolveChoice('tabler', 'mineral')).toEqual({ theme: 'light', style: 'tabler' })
    expect(resolveChoice('tabler-dark', 'paper')).toEqual({ theme: 'dark', style: 'tabler' })
    expect(resolveChoice('dark', 'tabler')).toEqual({ theme: 'dark', style: 'mineral' })
    expect(resolveChoice('dark', 'paper')).toEqual({ theme: 'dark', style: 'paper' })
    expect(resolveChoice('system', 'tabler')).toEqual({ theme: 'system', style: 'tabler' })
    expect(themeChoice('light', 'tabler')).toBe('tabler')
    expect(themeChoice('dark', 'tabler')).toBe('tabler-dark')
    expect(themeChoice('dark', 'paper')).toBe('dark')
    expect(themeChoice('system', 'tabler')).toBe('system')
  })

  it('garde le style sur le téléphone, Mineral par défaut', () => {
    localStorage.setItem('dash4.lightStyle', 'inconnu')
    expect(storedLightStyle()).toBe('mineral')
    applyLightStyle('paper')
    applyLightStyle('tabler')
    expect(storedLightStyle()).toBe('tabler')
    expect([...document.documentElement.classList].filter((c) => c.startsWith('theme-'))).toEqual(['theme-tabler'])
  })

  it('garde les textes de Tabler lisibles en plein soleil', () => {
    const block = (selector: string) => css.slice(css.indexOf(`${selector} {`)).split('}')[0]!
    const color = (text: string, name: string) => new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(text)![1]!
    const light = block(':root.theme-tabler:not(.ion-palette-dark)')
    const dark = block(':root.theme-tabler.ion-palette-dark')
    const background = color(light, 'ion-background-color')
    expect(contrast('#ffffff', color(light, 'ion-color-primary'))).toBeGreaterThanOrEqual(6)
    expect(contrast(color(light, 'ion-text-color'), background)).toBeGreaterThanOrEqual(10)
    expect(contrast(color(light, 'ion-color-medium'), background)).toBeGreaterThanOrEqual(7)
    const card = color(dark, 'ion-card-background')
    expect(contrast(color(dark, 'ion-text-color'), card)).toBeGreaterThanOrEqual(10)
    expect(contrast(color(dark, 'ion-color-medium'), card)).toBeGreaterThanOrEqual(7)
    expect(contrast(color(dark, 'ion-color-primary'), card)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('thème sombre TYTO', () => {
  const block = variables.slice(variables.indexOf('--ion-color-step-50: #')).split('}')[0]!
  const step = (n: number) => new RegExp(`--ion-color-step-${n}: (#[0-9a-f]{6});`).exec(block)![1]!

  it('a des contours discrets, jamais la couleur de secours claire', () => {
    for (const n of [50, 100, 150, 200, 250]) expect(contrast(step(n), '#161e1b')).toBeLessThan(3)
  })

  it('garde le texte « succès » lisible en clair', () => {
    expect(contrast('#ffffff', /--tyto-success-text: (#[0-9a-f]{6});/.exec(variables)![1]!)).toBeGreaterThanOrEqual(7)
  })
})
