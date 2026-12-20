import { describe, expect, it } from 'vitest'
import type { Article } from '@dash4/shared'
import { TABS, visibleTabs } from '../src/tabs'
import { findByCode, formatQty, isPendingImagePadding, inLocation, locationsOf, projectedQuantity, scannerSupported, stockBadge } from '../src/utils/stock'

const item = (type: string, quantity: number) => ({ payload: { type, quantity } })

describe('stock sur le téléphone', () => {
  it('ajoute au stock les mouvements pas encore envoyés, dans l\'ordre', () => {
    expect(projectedQuantity(10, [item('out', 3), item('in', 2)])).toBe(9)
    expect(projectedQuantity(10, [item('out', 3), item('inventory', 7), item('out', 1)])).toBe(6)
    expect(projectedQuantity(4, [])).toBe(4)
  })

  it('retrouve un article scanné par code-barres, puis par référence', () => {
    const articles = [
      { id: 1, barcode: null, reference: 'DS-2CD', deleted_at: null },
      { id: 2, barcode: '6941264012345', reference: 'X', deleted_at: null },
      { id: 3, barcode: '111', reference: null, deleted_at: '2026-11-01' },
    ] as Array<Pick<Article, 'barcode' | 'reference' | 'deleted_at'> & { id: number }>
    expect(findByCode(articles, ' 6941264012345 ')?.id).toBe(2)
    expect(findByCode(articles, 'ds-2cd')?.id).toBe(1)
    expect(findByCode(articles, '111')).toBeUndefined()
    expect(findByCode(articles, '')).toBeUndefined()
  })

  it('remplace seulement les marges de photo en attente du même article', () => {
    const patch = (path: string, payload: Record<string, unknown>, lastError: string | null = null) => ({ method: 'PATCH', path, payload, lastError })
    expect(isPendingImagePadding(patch('articles/4', { image_padding: 10 }), 4)).toBe(true)
    expect(isPendingImagePadding(patch('articles/5', { image_padding: 10 }), 4)).toBe(false)
    expect(isPendingImagePadding(patch('articles/4', { image_padding: 10, reference: 'X' }), 4)).toBe(false)
    expect(isPendingImagePadding(patch('articles/4', { image_padding: 10 }, 'Refusé'), 4)).toBe(false)
    expect(isPendingImagePadding({ method: 'POST', path: 'articles/4', payload: { image_padding: 10 } }, 4)).toBe(false)
  })

  it('affiche rupture, stock bas, en stock', () => {
    expect(stockBadge({ quantity: 0, is_low: true }).label).toBe('Rupture')
    expect(stockBadge({ quantity: 2, is_low: true }).color).toBe('warning')
    expect(stockBadge({ quantity: 8, is_low: false }).color).toBe('success')
    expect(formatQty(2.5)).toBe('2,5')
  })

  it('ne propose le scan que si le navigateur sait lire les codes', () => {
    expect(scannerSupported({ BarcodeDetector: class {}, navigator: { mediaDevices: {} } })).toBe(true)
    expect(scannerSupported({ navigator: { mediaDevices: {} } })).toBe(false)
  })

  it('donne l\'onglet Stock aux gestionnaires qui voient le stock, jamais aux techniciens', () => {
    expect(TABS.some((t) => t.name === 'stock')).toBe(true)
    expect(visibleTabs('manager', (p) => p.includes('stock.view')).map((t) => t.name)).toContain('stock')
    expect(visibleTabs('technician', (p) => p.includes('stock.view')).map((t) => t.name)).not.toContain('stock')
  })

  it('liste les emplacements des articles pour filtrer sans réseau, niveaux compris', () => {
    const articles = [
      { storage_location_id: 2, location: 'Magasin › Armoire B' },
      { storage_location_id: 1, location: 'Magasin › Armoire A › Étagère 1' },
      { storage_location_id: 2, location: 'Magasin › Armoire B' },
      { storage_location_id: 3, location: 'Camion' },
      { storage_location_id: null, location: null },
    ]
    expect(locationsOf(articles)).toEqual([
      { path: 'Camion', name: 'Camion', depth: 0, count: 1 },
      { path: 'Magasin', name: 'Magasin', depth: 0, count: 3 },
      { path: 'Magasin › Armoire A', name: 'Armoire A', depth: 1, count: 1 },
      { path: 'Magasin › Armoire A › Étagère 1', name: 'Étagère 1', depth: 2, count: 1 },
      { path: 'Magasin › Armoire B', name: 'Armoire B', depth: 1, count: 2 },
    ])
    expect(articles.filter((a) => inLocation(a, 'Magasin'))).toHaveLength(3)
    expect(articles.filter((a) => inLocation(a, 'Magasin › Armoire A'))).toHaveLength(1)
    expect(inLocation({ location: 'Magasin › Armoire AB' }, 'Magasin › Armoire A')).toBe(false)
    expect(articles.filter((a) => inLocation(a, null))).toHaveLength(5)
  })
})
