import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { Network } from '@capacitor/network'
import { App } from '@capacitor/app'
import { createOutbox, type OutboxItem } from '@/offline/outbox'
import { indexedDbOutboxStore, onWipe } from '@/offline/db'
import { api, tokenStorage } from '@/services/api'
import { useUploadsStore } from './uploads'

const FLUSH_INTERVAL_MS = 60_000

/**
 * Réseau et synchronisation : état de la connexion, actions en attente, envoi automatique
 * au retour du réseau, au retour de l'application au premier plan et toutes les minutes.
 */
export const useSyncStore = defineStore('sync', () => {
  const uploads = useUploadsStore()
  const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
  const pending = ref<OutboxItem[]>([])
  const syncing = ref(false)
  const lastSync = ref<number | null>(null)

  const outbox = createOutbox(indexedDbOutboxStore, (item) =>
    api.request(item.method, item.path, item.payload),
  )

  const flushedListeners = new Set<() => void>()

  /** Appelé après un envoi qui a fait partir au moins une action (pour recharger les données). */
  function onFlushed(listener: () => void): void {
    flushedListeners.add(listener)
  }

  const pendingCount = computed(() => pending.value.length)
  const failedItems = computed(() => pending.value.filter((item) => item.lastError))
  /** Tout ce qui n'est pas encore sur le serveur : actions et photos. */
  const unsentCount = computed(() => pending.value.length + uploads.count)
  /** Envois mis de côté, qui demandent un coup d'œil. */
  const problemCount = computed(() => failedItems.value.length + uploads.failed.length)

  async function refreshPending(): Promise<void> {
    pending.value = await outbox.all()
  }

  let again = false

  async function flush(): Promise<void> {
    // Session expirée : tout reste sur le téléphone jusqu'à la reconnexion
    if (syncing.value) again = true
    if (!online.value || syncing.value) return
    again = false
    syncing.value = true
    if (!(await tokenStorage.get())) {
      syncing.value = false
      return
    }
    try {
      const result = await outbox.flush()
      if (!result.interrupted) lastSync.value = Date.now()
      if (result.interrupted) again = false
      if (result.sent > 0) flushedListeners.forEach((listener) => listener())
    } finally {
      syncing.value = false
      await refreshPending()
    }
    await uploads.flushTargets().catch(() => undefined)
    // Action ajoutée pendant l'envoi
    if (again) await flush()
  }

  /** Relance une action mise de côté, avec un contenu corrigé si besoin. */
  async function retry(id: string, payload?: Record<string, unknown>): Promise<void> {
    await outbox.retry(id, payload)
    await refreshPending()
    await flush()
  }

  /** Ajoute une action à la file et tente de l'envoyer tout de suite. */
  async function enqueue(action: Parameters<typeof outbox.enqueue>[0]): Promise<OutboxItem> {
    const item = await outbox.enqueue(action)
    await refreshPending()
    void flush()
    return item
  }

  async function discard(id: string): Promise<void> {
    await outbox.remove(id)
    await refreshPending()
  }

  onWipe(() => {
    pending.value = []
  })

  let started = false

  async function start(): Promise<void> {
    if (started) return
    started = true

    online.value = (await Network.getStatus()).connected
    await Promise.all([refreshPending(), uploads.load()])

    await Network.addListener('networkStatusChange', (status) => {
      online.value = status.connected
      if (status.connected) void flush()
    })
    await App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) void flush()
    })
    setInterval(() => void flush(), FLUSH_INTERVAL_MS)

    void flush()
  }

  return { online, pending, syncing, lastSync, pendingCount, failedItems, unsentCount, problemCount, retry, start, flush, enqueue, discard, refreshPending, onFlushed }
})
