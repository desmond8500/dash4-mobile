import { describe, expect, it } from 'vitest'
import { CHECK_INTERVAL_MS, isNewer, shouldCheck, showUpdateBanner } from '../src/utils/appUpdate'

const latest = { version: '0.35.143', build: 143, url: 'https://example.test/dash4-0.35.143.apk', published_at: null }

describe('nouvelle version de l\'application', () => {
  it('compare le numéro de build publié à celui installé', () => {
    expect(isNewer(latest, 142)).toBe(true)
    expect(isNewer(latest, 143)).toBe(false)
    expect(isNewer(latest, 150)).toBe(false)
    expect(isNewer(null, 142)).toBe(false)
    expect(isNewer(latest, null)).toBe(false)
    expect(isNewer(latest, Number.NaN)).toBe(false)
  })

  it('vérifie au plus une fois par heure, sauf à la demande', () => {
    expect(shouldCheck(null, 1000)).toBe(true)
    expect(shouldCheck(1000, 1000 + CHECK_INTERVAL_MS - 1)).toBe(false)
    expect(shouldCheck(1000, 1000 + CHECK_INTERVAL_MS)).toBe(true)
    expect(shouldCheck(1000, 1001, true)).toBe(true)
  })

  it('cache le bandeau après « Plus tard » jusqu\'à la version suivante', () => {
    expect(showUpdateBanner(latest, 142, null)).toBe(true)
    expect(showUpdateBanner(latest, 142, 143)).toBe(false)
    expect(showUpdateBanner({ ...latest, build: 144 }, 142, 143)).toBe(true)
    expect(showUpdateBanner(latest, 143, null)).toBe(false)
  })
})
