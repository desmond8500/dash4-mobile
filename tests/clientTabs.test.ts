import { describe, expect, it } from 'vitest'
import { clientTabs, tabFromSlug } from '../src/utils/clientTabs'

describe('onglets de la fiche client', () => {
  it('montre infos et contacts, puis les modules autorisés avec leur nombre', () => {
    const tabs = clientTabs({ projects: true, quotes: true, invoices: false, requests: true }, { projects: 3, quotes: 5, contacts: 2 })
    expect(tabs.map((t) => t.value)).toEqual(['info', 'contacts', 'projects', 'quotes', 'requests'])
    expect(tabs.map((t) => t.count)).toEqual([null, 2, 3, 5, 0])
  })

  it("reprend l'onglet de l'adresse s'il existe pour le compte", () => {
    const tabs = clientTabs({ quotes: true }, {})
    expect(tabFromSlug('devis', tabs)).toBe('quotes')
    expect(tabFromSlug('factures', tabs)).toBe('info')
    expect(tabFromSlug(undefined, tabs)).toBe('info')
  })
})
