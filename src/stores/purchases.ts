import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { ApiError, type Purchase, type PurchasePayload } from '@dash4/shared'
import { api } from '@/services/api'
import { kv, onWipe } from '@/offline/db'
import { mergeChanges, pendingCreations, plain } from '@/offline/collection'
import { applyReception } from '@/utils/purchases'
import { useAuthStore } from './auth'
import { useSyncStore } from './sync'

const ITEMS_KEY = 'purchases.items'
const SYNCED_AT_KEY = 'purchases.syncedAt'
const PHOTOS_KEY = 'purchases.photos'
const detailKey = (id: number) => `purchases.detail.${id}`
const photoKey = (key: string) => `purchases.photo.${key}`

export const PURCHASE_PERMISSIONS = ['purchases.view', 'purchases.view.own']

interface PendingPhoto {
  key: string
  purchaseId: number
  name: string
}

/**
 * Achats sur le téléphone (gestionnaires) : liste et fiches lisibles hors ligne, brouillon
 * (sans prix), réception et photo de la facture fournisseur, envoyés par la file d'attente.
 * Prix et paiements : seulement si l'API les envoie au compte (costs.view). Demandes de prix,
 * commandes et paiements se font sur le web.
 */
export const usePurchasesStore = defineStore('purchases', () => {
  const auth = useAuthStore()
  const sync = useSyncStore()

  const items = ref<Purchase[]>([])
  const syncedAt = ref<string | null>(null)
  const loaded = ref(false)
  const syncing = ref(false)
  const photos = ref<PendingPhoto[]>([])

  const allowed = () => auth.canAny(PURCHASE_PERMISSIONS) && !auth.isTechnician
  const visible = computed(() => items.value.filter((p) => !p.deleted_at))
  const pending = computed(() => pendingCreations(sync.pending, 'purchases'))
  const canCreate = () => auth.can('purchases.create')

  async function load(): Promise<void> {
    if (loaded.value || !allowed()) return
    const [stored, at, waiting] = await Promise.all([
      kv.get<Purchase[]>(ITEMS_KEY),
      kv.get<string>(SYNCED_AT_KEY),
      kv.get<PendingPhoto[]>(PHOTOS_KEY),
    ])
    items.value = stored ?? []
    syncedAt.value = at ?? null
    photos.value = waiting ?? []
    loaded.value = true
  }

  async function refresh(): Promise<void> {
    if (!allowed() || syncing.value) return
    await load()
    syncing.value = true
    try {
      const since = syncedAt.value
      const result = await api.syncAll((f) => api.purchases.list(f), since)
      items.value = mergeChanges(since ? items.value : [], result.items)
      syncedAt.value = result.serverTime
      await Promise.all([kv.set(ITEMS_KEY, plain(items.value)), kv.set(SYNCED_AT_KEY, syncedAt.value)])
      await uploadPhotos()
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 0)) throw e
    } finally {
      syncing.value = false
    }
  }

  /** Fiche complète (lignes, réceptions, paiements) : depuis l'API si possible (et gardée), sinon la dernière copie. */
  async function detail(id: number): Promise<{ purchase: Purchase | null; offline: boolean }> {
    if (!allowed()) return { purchase: null, offline: false }
    try {
      const purchase = await api.purchases.get(id)
      await kv.set(detailKey(id), plain(purchase))
      return { purchase, offline: false }
    } catch (e) {
      if (e instanceof ApiError && e.status !== 0) throw e
      return { purchase: (await kv.get<Purchase>(detailKey(id))) ?? items.value.find((p) => p.id === id) ?? null, offline: true }
    }
  }

  /** Brouillon d'achat saisi sur le téléphone, même sans réseau (le comptable complète les prix). */
  async function create(payload: PurchasePayload & { provider_id: number }, providerName: string): Promise<void> {
    await sync.enqueue({
      type: 'purchase',
      label: `Achat (brouillon) : ${providerName} — ${payload.lines?.length ?? 0} ligne(s)`,
      method: 'POST',
      path: 'purchases',
      payload: plain({ ...payload }),
    })
  }

  /** Réception : le stock entre au retour du réseau ; la fiche est mise à jour tout de suite sur le téléphone. */
  async function receive(purchase: Purchase, lines: Array<{ id: number; quantity: number }>, note: string | null): Promise<Purchase> {
    const receivedAt = new Date().toISOString()
    await sync.enqueue({
      type: 'purchase-receive',
      label: `Réception ${purchase.number} — ${purchase.provider?.name ?? ''}`.trim(),
      method: 'POST',
      path: `purchases/${purchase.id}/receive`,
      payload: { lines, note, received_at: receivedAt },
    })
    const updated = applyReception(purchase, lines, receivedAt, auth.user?.full_name ?? null)
    items.value = items.value.map((p) => (p.id === purchase.id ? { ...p, status: updated.status, received_at: updated.received_at } : p))
    await Promise.all([kv.set(ITEMS_KEY, plain(items.value)), kv.set(detailKey(purchase.id), plain(updated))])
    return updated
  }

  /** Photo de la facture fournisseur : gardée sur le téléphone puis jointe aux documents de l'achat. */
  async function addInvoicePhoto(purchase: Purchase, photo: Blob): Promise<boolean> {
    const key = globalThis.crypto.randomUUID()
    const date = new Date().toISOString().slice(0, 10)
    const entry: PendingPhoto = { key, purchaseId: purchase.id, name: `Facture fournisseur ${purchase.number} ${date}.jpg` }
    await kv.set(photoKey(key), photo)
    photos.value = [...photos.value, entry]
    await kv.set(PHOTOS_KEY, plain(photos.value))
    await uploadPhotos().catch(() => undefined)
    return !photos.value.some((p) => p.key === key)
  }

  async function uploadPhotos(): Promise<void> {
    for (const entry of [...photos.value]) {
      const blob = await kv.get<Blob>(photoKey(entry.key))
      try {
        if (blob) await api.documents.upload('purchases', entry.purchaseId, blob, entry.name, entry.name.replace(/\.jpg$/, ''))
      } catch (e) {
        // Pas de réseau : on réessaiera ; autre refus (achat supprimé, droits) : la photo est abandonnée
        if (!(e instanceof ApiError) || e.status === 0 || e.status >= 500) return
      }
      await kv.delete(photoKey(entry.key))
      photos.value = photos.value.filter((p) => p.key !== entry.key)
      await kv.set(PHOTOS_KEY, plain(photos.value))
    }
  }

  const pendingPhotos = (purchaseId: number) => photos.value.filter((p) => p.purchaseId === purchaseId).length

  function reset(): void {
    items.value = []
    syncedAt.value = null
    photos.value = []
    loaded.value = false
  }

  sync.onFlushed(() => void refresh().catch(() => undefined))
  onWipe(reset)

  return { items, visible, pending, syncedAt, loaded, syncing, allowed, canCreate, load, refresh, detail, create, receive, addInvoicePhoto, pendingPhotos, reset }
})
