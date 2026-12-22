import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { AttachableType } from '@dash4/shared'
import { api } from '@/services/api'
import { kv, onWipe } from '@/offline/db'
import { plain } from '@/offline/collection'
import { MAX_SERVER_ERRORS, SERVER_RETRY_MS, failureKind, failureMessage } from '@/offline/retry'
import { reducePhoto } from '@/utils/photo'

const ITEMS_KEY = 'uploads.items'

export interface UploadItem {
  /** Clé du fichier dans la copie locale (`kv`). */
  key: string
  label: string
  createdAt: number
  /** Erreurs internes du serveur de suite. */
  serverErrors: number
  /** Envoi mis de côté : la raison, affichée dans l'écran Synchronisation. */
  error?: string
  /** Erreur du serveur : prochain essai automatique. Absent : refus, à relancer à la main. */
  retryAt?: number
  /** Photo à joindre directement aux documents d'une fiche (les autres sont envoyées par leur module). */
  target?: { type: AttachableType; id: number; filename: string; name?: string }
}

/**
 * Photos en attente d'envoi, tous modules confondus. Règle unique : une photo n'est effacée du téléphone
 * qu'une fois reçue par le serveur, ou supprimée par l'utilisateur dans l'écran Synchronisation.
 * Une photo refusée est mise de côté et ne bloque pas les suivantes.
 */
export const useUploadsStore = defineStore('uploads', () => {
  const items = ref<Record<string, UploadItem>>({})
  const busy = new Set<string>()
  const listeners = new Set<() => void>()
  let loading: Promise<void> | null = null

  const list = computed(() => Object.values(items.value).sort((a, b) => a.createdAt - b.createdAt))
  const count = computed(() => list.value.length)
  const failed = computed(() => list.value.filter((i) => i.error))

  function load(): Promise<void> {
    loading ??= kv.get<Record<string, UploadItem>>(ITEMS_KEY).then((stored) => void (items.value = { ...stored, ...items.value }))
    return loading
  }

  async function set(key: string, item: UploadItem | null): Promise<void> {
    const next = { ...items.value }
    if (item) next[key] = item
    else delete next[key]
    items.value = next
    await kv.set(ITEMS_KEY, plain(next))
  }

  /** Garde une photo (réduite) sur le téléphone jusqu'à son envoi. */
  async function keep(key: string, photo: Blob, label: string, target?: UploadItem['target']): Promise<void> {
    await load()
    // L'original d'abord : si l'application est fermée pendant la réduction, la photo est déjà gardée
    await kv.set(key, photo)
    await set(key, { key, label, createdAt: Date.now(), serverErrors: 0, ...(target ? { target } : {}) })
    const reduced = await reducePhoto(photo)
    if (reduced !== photo && items.value[key] && !busy.has(key)) await kv.set(key, reduced)
  }

  /**
   * Tente d'envoyer une photo gardée. Vrai : plus rien à envoyer pour cette clé (reçue ou supprimée).
   * Faux : elle reste sur le téléphone (mise de côté, ou déjà en cours d'envoi). Réseau ou serveur
   * indisponible : l'erreur remonte, pour arrêter la série et la reprendre plus tard.
   */
  async function attempt(key: string, label: string, send: (photo: Blob) => Promise<unknown>): Promise<boolean> {
    await load()
    if (busy.has(key)) return false
    const known = items.value[key]
    if (known?.error && !(known.retryAt && known.retryAt <= Date.now())) return false
    busy.add(key)
    try {
      const photo = await kv.get<Blob>(key)
      if (!photo) {
        if (known) await set(key, null)
        return true
      }
      try {
        await send(photo)
      } catch (e) {
        const kind = failureKind(e)
        // `items` relu : l'utilisateur a pu supprimer la photo pendant l'envoi
        const item: UploadItem = { createdAt: Date.now(), serverErrors: 0, ...items.value[key], key, label: items.value[key]?.label ?? label }
        if (kind === 'later') throw e
        item.serverErrors = kind === 'server' ? item.serverErrors + 1 : 0
        if (kind === 'server' && item.serverErrors < MAX_SERVER_ERRORS && !item.error) {
          await set(key, item)
          throw e
        }
        item.error = failureMessage(e)
        if (kind === 'server') item.retryAt = Date.now() + SERVER_RETRY_MS
        else delete item.retryAt
        await set(key, item)
        return false
      }
      await kv.delete(key)
      if (items.value[key]) await set(key, null)
      return true
    } finally {
      busy.delete(key)
    }
  }

  /** Photos jointes directement à une fiche (tâches) : envoyées ici, sans module particulier. */
  async function flushTargets(): Promise<void> {
    await load()
    for (const item of list.value) {
      const target = item.target
      if (target) await attempt(item.key, item.label, (photo) => api.documents.upload(target.type, target.id, photo, target.filename, target.name))
    }
  }

  const pendingFor = (type: AttachableType, id: number) => list.value.filter((i) => i.target?.type === type && i.target.id === id).length

  /** Chaque module qui garde des photos s'inscrit pour les renvoyer (« Réessayer », retour du réseau). */
  function onRetry(listener: () => void): void {
    listeners.add(listener)
  }

  /** Relance les envois ; avec une clé, remet d'abord cette photo dans la file. */
  async function retry(key?: string): Promise<void> {
    await load()
    const item = key ? items.value[key] : undefined
    if (item) {
      const { error: _error, retryAt: _retryAt, ...rest } = item
      await set(item.key, { ...rest, serverErrors: 0 })
    }
    listeners.forEach((listener) => listener())
    await flushTargets().catch(() => undefined)
  }

  /** Suppression demandée par l'utilisateur : la photo ne sera pas envoyée. */
  async function discard(key: string): Promise<void> {
    await load()
    await kv.delete(key)
    await set(key, null)
    // Les modules retirent la photo de leur propre liste au passage suivant
    listeners.forEach((listener) => listener())
  }

  onWipe(() => {
    items.value = {}
    loading = null
  })

  return { items, list, count, failed, load, keep, attempt, flushTargets, pendingFor, onRetry, retry, discard }
})
