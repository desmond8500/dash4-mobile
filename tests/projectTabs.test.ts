import { describe, expect, it } from 'vitest'
import { projectTabFromSlug, projectTabs } from '../src/utils/projectTabs'

describe('onglets de la fiche projet', () => {
  it('garde infos, notes, documents et commentaires ; ajoute les modules autorisés', () => {
    const tabs = projectTabs({ journals: true, tasks: true }, { notes: 2, journals: 4, tasks: 0, documents: null })
    expect(tabs.map((t) => t.value)).toEqual(['info', 'notes', 'journals', 'tasks', 'documents', 'comments'])
    expect(tabs.find((t) => t.value === 'journals')?.count).toBe(4)
    expect(tabs.find((t) => t.value === 'documents')?.count).toBeNull()
  })

  it("rouvre l'onglet de l'adresse s'il existe pour le compte", () => {
    const tabs = projectTabs({ journals: true }, {})
    expect(projectTabFromSlug('rapports', tabs)).toBe('journals')
    expect(projectTabFromSlug('devis', tabs)).toBe('info')
  })
})
