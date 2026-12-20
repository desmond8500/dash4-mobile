import type { Article } from '@dash4/shared'
import type { OutboxItem } from '@/offline/outbox'

export function formatQty(value: number | null | undefined): string {
  return (value ?? 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 })
}

/** Couleur et libellé de l'état du stock. */
export function stockBadge(article: Pick<Article, 'quantity' | 'is_low'>): { label: string; color: string } {
  if (article.quantity <= 0) return { label: 'Rupture', color: 'danger' }
  if (article.is_low) return { label: 'Stock bas', color: 'warning' }
  return { label: 'En stock', color: 'success' }
}

/**
 * Quantité attendue une fois les mouvements en attente envoyés (entrées, sorties, inventaires
 * dans l'ordre), pour afficher un stock à jour même hors ligne.
 */
export function projectedQuantity(quantity: number, pending: Array<Pick<OutboxItem, 'payload'>>): number {
  return pending.reduce((qty, item) => {
    const amount = Number(item.payload.quantity ?? 0)
    switch (item.payload.type) {
      case 'in':
        return qty + amount
      case 'out':
        return qty - amount
      case 'inventory':
        return amount
      default:
        return qty
    }
  }, quantity)
}

/** Article dont le code-barres ou la référence correspond exactement au code scanné. */
export function findByCode<T extends Pick<Article, 'barcode' | 'reference' | 'deleted_at'>>(articles: T[], code: string): T | undefined {
  const wanted = code.trim().toLowerCase()
  if (!wanted) return undefined
  return (
    articles.find((a) => !a.deleted_at && a.barcode?.toLowerCase() === wanted) ??
    articles.find((a) => !a.deleted_at && a.reference?.toLowerCase() === wanted)
  )
}

/** Scan possible : API BarcodeDetector du navigateur et caméra. */
export function scannerSupported(win: unknown = typeof window === 'undefined' ? undefined : window): boolean {
  const w = win as { BarcodeDetector?: unknown; navigator?: { mediaDevices?: unknown } } | undefined
  return !!w?.BarcodeDetector && !!w.navigator?.mediaDevices
}

const PATH_SEPARATOR = ' › '

/**
 * Emplacements où sont rangés ces articles, avec le nombre d'articles (pour filtrer sans réseau).
 * Emplacements imbriqués : chaque niveau du chemin (« Magasin », « Magasin › Armoire A »…) est proposé,
 * et compte aussi les articles rangés plus bas. `path` est la clé du filtre.
 */
export function locationsOf(articles: Array<Pick<Article, 'storage_location_id' | 'location'>>): Array<{ path: string; name: string; depth: number; count: number }> {
  const byPath = new Map<string, { path: string; name: string; depth: number; count: number }>()
  for (const a of articles) {
    if (a.storage_location_id === null || a.storage_location_id === undefined || !a.location) continue
    const parts = a.location.split(PATH_SEPARATOR)
    parts.forEach((name, i) => {
      const path = parts.slice(0, i + 1).join(PATH_SEPARATOR)
      const entry = byPath.get(path) ?? { path, name, depth: i, count: 0 }
      entry.count++
      byPath.set(path, entry)
    })
  }
  return [...byPath.values()].sort((x, y) => x.path.split(PATH_SEPARATOR).join('\u0001').localeCompare(y.path.split(PATH_SEPARATOR).join('\u0001'), 'fr'))
}

/** L'article est rangé dans cet emplacement ou dans un de ses sous-emplacements. */
export function inLocation(article: Pick<Article, 'location'>, path: string | null): boolean {
  return path === null || article.location === path || !!article.location?.startsWith(path + PATH_SEPARATOR)
}

/** Modification en attente qui ne touche que la marge de la photo de cet article (remplacée par la nouvelle valeur). */
export function isPendingImagePadding(item: { method: string; path: string; payload: Record<string, unknown>; lastError?: string | null }, articleId: number): boolean {
  return item.method === 'PATCH' && item.path === `articles/${articleId}` && !item.lastError && Object.keys(item.payload).every((k) => k === 'image_padding')
}
