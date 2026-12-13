import { describe, expect, it } from 'vitest'
import type { NearbyPlace } from '@dash4/shared'
import { noticeFor, noticeId, placeRoute } from '../src/utils/proximity'
import { visibleTabs } from '../src/tabs'

const project = (items: NearbyPlace['items']): NearbyPlace => ({
  key: 'project-7', type: 'project', id: 7, name: 'Siège Soleya', address: null, latitude: 14.69, longitude: -17.44, count: items.length, items,
})
const task = (id: number) => ({ kind: 'task' as const, id, title: `Tâche ${id}`, detail: 'En cours' })
const manager = { accountType: 'manager' as const, canAny: (p: string[]) => p.includes('projects.view') }
const technician = { accountType: 'technician' as const, canAny: () => false }

describe('rappels de proximité (mobile)', () => {
  it('ouvre la tâche, le projet, la liste des tâches ou le fournisseur', () => {
    expect(placeRoute(project([task(3)]), technician)).toBe('/taches/3')
    expect(placeRoute(project([task(3), task(4)]), manager)).toBe('/projets/7')
    expect(placeRoute(project([task(3), task(4)]), technician)).toBe('/taches')
    expect(placeRoute({ type: 'provider', id: 5, items: [] }, technician)).toBe('/fournisseurs/5')
  })

  it('donne un numéro de notification stable par lieu, distinct entre chantier et fournisseur', () => {
    expect(noticeId({ type: 'project', id: 7 })).not.toBe(noticeId({ type: 'provider', id: 7 }))
    const n = noticeFor(project([task(3)]), 80, technician)
    expect(n).toMatchObject({ id: noticeId({ type: 'project', id: 7 }), title: 'Chantier à proximité (80 m) : Siège Soleya', route: '/taches/3' })
  })

  it('montre les fournisseurs aux seuls gestionnaires qui voient le stock ou les achats', () => {
    expect(visibleTabs('manager', (p) => p.includes('purchases.view')).map((t) => t.name)).toContain('providers')
    expect(visibleTabs('technician', (p) => p.includes('stock.view')).map((t) => t.name)).not.toContain('providers')
  })
})
