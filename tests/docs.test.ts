import { describe, expect, it } from 'vitest'
import type { RouteLocationNormalized } from 'vue-router'
import { loadDocs, searchDocs } from '../src/utils/docs'
import { splitTabs, visibleTabs } from '../src/tabs'
import { resolveNavigation } from '../src/router/guard'

const files = import.meta.glob('../src/docs/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const DOCS = loadDocs(files)

describe('documentation', () => {
  it('pages titrées, dans l\'ordre, ancres uniques, sans tableau Markdown', () => {
    expect(DOCS.length).toBeGreaterThan(8)
    for (const p of DOCS) expect(p.title).not.toBe(p.slug)
    const ids = DOCS.flatMap((p) => p.sections.map((s) => s.id))
    expect(new Set(ids).size).toBe(ids.length)
    for (const [name, raw] of Object.entries(files)) expect(raw, name).not.toMatch(/^\|.*\|\s*$/m)
  })

  it('recherche sans accents, tous les mots exigés', () => {
    expect(searchDocs(DOCS, 'synchronisation')[0]?.page.slug).toBe('hors-ligne')
    expect(searchDocs(DOCS, 'depense justificatif').length).toBeGreaterThan(0)
    expect(searchDocs(DOCS, 'depense zzzintrouvable')).toEqual([])
  })

  it('onglet Documentation réservé aux administrateurs', () => {
    expect(visibleTabs('manager', () => true).map((t) => t.name)).not.toContain('documentation')
    expect(visibleTabs('technician', () => false, true).map((t) => t.name)).toContain('documentation')
    const { bar, more } = splitTabs('manager', () => true, true)
    expect([...bar, ...more].map((t) => t.name)).toContain('documentation')
  })

  it('écran interdit sans le rôle administrateur', () => {
    const to = { name: 'documentation', meta: { adminOnly: true }, fullPath: '/documentation' } as unknown as RouteLocationNormalized
    const state = { isAuthenticated: true, accountType: 'manager' as const, canAny: () => true }
    expect(resolveNavigation(to, state)).toEqual({ name: 'home' })
    expect(resolveNavigation(to, { ...state, isAdmin: true })).toBe(true)
  })
})
