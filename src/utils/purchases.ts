import type { Purchase, PurchaseLine, PurchasePayload, PurchaseStatus } from '@dash4/shared'
import { matchesSearch } from '@/offline/collection'

/** Filtre de la liste des achats sur le téléphone. */
export type PurchaseScope = 'open' | 'draft' | 'all'

/** Couleur Ionic du statut d'un achat. */
export function purchaseColor(status: PurchaseStatus): string {
  switch (status) {
    case 'price_request':
    case 'ordered':
      return 'primary'
    case 'partially_received':
      return 'warning'
    case 'received':
      return 'success'
    case 'cancelled':
      return 'dark'
    default:
      return 'medium'
  }
}

/** Couleur Ionic du statut de paiement au fournisseur. */
export function paymentColor(status: string | undefined): string {
  return status === 'paid' ? 'success' : status === 'partial' ? 'warning' : 'danger'
}

export const isReceivable = (p: Pick<Purchase, 'status'>) => p.status.value === 'ordered' || p.status.value === 'partially_received'
export const isPayable = (p: Pick<Purchase, 'status'>) => ['ordered', 'partially_received', 'received'].includes(p.status.value)

/** Achats du filtre choisi, en retard d'abord pour « À recevoir », puis les plus récents. */
export function filterPurchases(items: Purchase[], scope: PurchaseScope, query = ''): Purchase[] {
  return items
    .filter((p) => !p.deleted_at)
    .filter((p) => (scope === 'open' ? isReceivable(p) : scope === 'draft' ? p.status.value === 'draft' || p.status.value === 'price_request' : true))
    .filter((p) => matchesSearch(query, [p.number, p.price_request_number, p.title, p.provider?.name, p.project?.name]))
    .sort((a, b) => Number(b.is_late) - Number(a.is_late) || b.id - a.id)
}

/** Quantités proposées à la réception : tout le reste à recevoir de chaque ligne. */
export function receptionDraft(lines: PurchaseLine[]): Record<number, number> {
  return Object.fromEntries(lines.filter((l) => l.remaining_quantity > 0).map((l) => [l.id, l.remaining_quantity]))
}

/**
 * Lignes à envoyer : quantités positives, sans dépasser le reste.
 * Renvoie une erreur lisible si une quantité dépasse ce qui reste à recevoir.
 */
export function receptionLines(
  lines: PurchaseLine[],
  quantities: Record<number, number | null | undefined>,
): { lines: Array<{ id: number; quantity: number }>; error: string | null } {
  const out: Array<{ id: number; quantity: number }> = []
  for (const line of lines) {
    const qty = Number(quantities[line.id] ?? 0)
    if (!Number.isFinite(qty) || qty <= 0) continue
    if (qty > line.remaining_quantity + 0.0001) {
      return { lines: [], error: `${line.designation} : ${qty} reçu(s) pour ${line.remaining_quantity} restant(s).` }
    }
    out.push({ id: line.id, quantity: Math.round(qty * 100) / 100 })
  }
  return { lines: out, error: out.length ? null : 'Indiquez au moins une quantité reçue.' }
}

/** Achat mis à jour sur le téléphone après une réception (le serveur confirmera au retour du réseau). */
export function applyReception(purchase: Purchase, lines: Array<{ id: number; quantity: number }>, receivedAt: string, receiverName: string | null): Purchase {
  const qty = new Map(lines.map((l) => [l.id, l.quantity]))
  const updated = (purchase.lines ?? []).map((l) => {
    const add = qty.get(l.id) ?? 0
    if (!add) return l
    const received = Math.round((l.received_quantity + add) * 100) / 100
    return { ...l, received_quantity: received, remaining_quantity: Math.max(0, Math.round((l.quantity - received) * 100) / 100) }
  })
  const complete = updated.every((l) => l.remaining_quantity <= 0)
  return {
    ...purchase,
    lines: updated,
    status: complete ? { value: 'received', label: 'Reçu' } : { value: 'partially_received', label: 'Reçu en partie' },
    received_at: complete ? receivedAt : null,
    receptions: [
      {
        id: -Date.now(),
        received_at: receivedAt,
        lines: updated
          .filter((l) => qty.get(l.id))
          .map((l) => ({ purchase_line_id: l.id, article_id: l.article_id, designation: l.designation, quantity: qty.get(l.id)! })),
        note: null,
        receiver: receiverName ? { id: 0, full_name: receiverName } : null,
      },
      ...(purchase.receptions ?? []),
    ],
    can: { ...purchase.can, receive: !complete },
  }
}

export interface DraftLine {
  articleId: number | null
  designation: string
  quantity: number | null
}

export interface DraftForm {
  providerId: number | null
  projectId: number | null
  title: string
  lines: DraftLine[]
}

/** Brouillon d'achat (chef de projet, magasinier…) : fournisseur et au moins une ligne ; jamais de prix. */
export function buildDraftPayload(form: DraftForm): { payload: (PurchasePayload & { provider_id: number }) | null; error: string | null } {
  if (!form.providerId) return { payload: null, error: 'Choisissez le fournisseur.' }
  const lines = form.lines
    .filter((l) => (l.articleId || l.designation.trim()) && (l.quantity ?? 0) > 0)
    .map((l) => (l.articleId ? { article_id: l.articleId, quantity: Number(l.quantity) } : { designation: l.designation.trim(), quantity: Number(l.quantity) }))
  if (!lines.length) return { payload: null, error: 'Ajoutez au moins une ligne avec une quantité.' }
  return {
    payload: { provider_id: form.providerId, project_id: form.projectId, title: form.title.trim() || null, lines },
    error: null,
  }
}
