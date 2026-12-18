import { describe, expect, it } from 'vitest'
import type { Purchase, PurchaseLine } from '@dash4/shared'
import { visibleTabs } from '../src/tabs'
import { applyReception, buildDraftPayload, filterPurchases, paymentColor, purchaseColor, receptionDraft, receptionLines } from '../src/utils/purchases'

const line = (id: number, quantity: number, received = 0, articleId: number | null = id): PurchaseLine => ({
  id,
  position: id,
  article_id: articleId,
  quote_line_id: null,
  article: null,
  designation: `Article ${id}`,
  reference: null,
  unit: null,
  quantity,
  received_quantity: received,
  remaining_quantity: quantity - received,
})

const purchase = (id: number, status: Purchase['status']['value'], extra: Partial<Purchase> = {}): Purchase =>
  ({
    id,
    client_uuid: null,
    number: `BC-2026-000${id}`,
    price_request_number: null,
    price_requested_at: null,
    title: null,
    status: { value: status, label: status },
    provider_id: 1,
    provider: { id: 1, name: 'Fournisseur Alpha' },
    project_id: null,
    ordered_at: null,
    expected_at: null,
    is_late: false,
    received_at: null,
    tax_mode: { value: 'none', label: 'Sans taxe' },
    vat_rate: 18,
    notes: null,
    can: { update: true, edit: false, order: false, price_request: false, pay: false, receive: true, delete: false },
    created_at: null,
    updated_at: null,
    deleted_at: null,
    ...extra,
  }) as Purchase

describe('achats sur le téléphone', () => {
  it('montre l\'onglet Achats aux gestionnaires qui voient les achats, jamais aux techniciens', () => {
    expect(visibleTabs('manager', (p) => p.includes('purchases.view.own')).map((t) => t.name)).toContain('purchases')
    expect(visibleTabs('technician', (p) => p.includes('purchases.view')).map((t) => t.name)).not.toContain('purchases')
  })

  it('filtre : à recevoir (retards d\'abord), brouillons et demandes de prix, recherche', () => {
    const items = [
      purchase(1, 'ordered'),
      purchase(2, 'partially_received', { is_late: true }),
      purchase(3, 'draft'),
      purchase(4, 'price_request', { price_request_number: 'DP-2026-0001' }),
      purchase(5, 'received'),
    ]
    expect(filterPurchases(items, 'open').map((p) => p.id)).toEqual([2, 1])
    expect(filterPurchases(items, 'draft').map((p) => p.id)).toEqual([4, 3])
    expect(filterPurchases(items, 'all', 'dp-2026').map((p) => p.id)).toEqual([4])
    expect(purchaseColor('received')).toBe('success')
    expect(paymentColor('partial')).toBe('warning')
  })

  it('propose tout le reste à recevoir et refuse plus que le reste', () => {
    const lines = [line(1, 10, 4), line(2, 3, 3)]
    expect(receptionDraft(lines)).toEqual({ 1: 6 })
    expect(receptionLines(lines, { 1: 2.5 })).toEqual({ lines: [{ id: 1, quantity: 2.5 }], error: null })
    expect(receptionLines(lines, { 1: 7 }).error).toContain('6 restant')
    expect(receptionLines(lines, { 1: 0 }).error).toBe('Indiquez au moins une quantité reçue.')
  })

  it('met la fiche à jour tout de suite après une réception', () => {
    const p = purchase(1, 'ordered', { lines: [line(1, 10), line(2, 2)] })
    const partial = applyReception(p, [{ id: 1, quantity: 10 }], '2026-12-18T10:00:00Z', 'Awa')
    expect(partial.status.value).toBe('partially_received')
    expect(partial.lines?.[0]?.remaining_quantity).toBe(0)
    expect(partial.receptions?.[0]?.lines).toEqual([{ purchase_line_id: 1, article_id: 1, designation: 'Article 1', quantity: 10 }])

    const complete = applyReception(partial, [{ id: 2, quantity: 2 }], '2026-12-18T11:00:00Z', null)
    expect(complete.status.value).toBe('received')
    expect(complete.can.receive).toBe(false)
    expect(complete.receptions).toHaveLength(2)
  })

  it('prépare un brouillon sans prix : fournisseur et lignes obligatoires', () => {
    expect(buildDraftPayload({ providerId: null, projectId: null, title: '', lines: [] }).error).toBe('Choisissez le fournisseur.')
    expect(buildDraftPayload({ providerId: 1, projectId: null, title: '', lines: [{ articleId: null, designation: ' ', quantity: 1 }] }).error).toBe(
      'Ajoutez au moins une ligne avec une quantité.',
    )
    const { payload } = buildDraftPayload({
      providerId: 4,
      projectId: 7,
      title: ' Chantier ',
      lines: [
        { articleId: 9, designation: '', quantity: 3 },
        { articleId: null, designation: 'Transport', quantity: 1 },
        { articleId: 2, designation: '', quantity: 0 },
      ],
    })
    expect(payload).toEqual({
      provider_id: 4,
      project_id: 7,
      title: 'Chantier',
      lines: [{ article_id: 9, quantity: 3 }, { designation: 'Transport', quantity: 1 }],
    })
  })
})
