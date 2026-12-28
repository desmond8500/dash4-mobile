import { describe, expect, it } from 'vitest'
import { cadBaseRevision, cadToOpen, pendingCadKey, type PendingCad } from '../src/utils/planCad'

const pending: PendingCad = { doc: '{"data":[1]}', name: 'RDC', base_revision: 3, outboxId: 'a', savedAt: 1 }

describe('plans DashCAD sur le téléphone', () => {
  it('ouvre la version du téléphone tant que son envoi attend', () => {
    expect(cadToOpen(pending, true, '{"data":[]}')).toEqual({ doc: pending.doc, local: true })
    expect(cadToOpen(pending, false, '{"data":[]}')).toEqual({ doc: '{"data":[]}', local: false })
    expect(cadToOpen(null, false, null)).toEqual({ doc: null, local: false })
  })

  it('garde la révision de départ quand un enregistrement en attente est remplacé', () => {
    expect(cadBaseRevision(pending, true, 5)).toBe(3)
    expect(cadBaseRevision(pending, false, 5)).toBe(5)
    expect(cadBaseRevision(null, true, 5)).toBe(5)
    expect(pendingCadKey(7)).toBe('sites.plancad.pending.7')
  })
})
