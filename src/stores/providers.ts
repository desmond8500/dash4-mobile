import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { ApiError, type Provider } from '@dash4/shared'
import { api } from '@/services/api'
import { kv, onWipe } from '@/offline/db'
import { matchesSearch, plain } from '@/offline/collection'
import { useAuthStore } from './auth'
import { useSyncStore } from './sync'
import { roundCoordinate } from '@/utils/projects'

const ITEMS_KEY = 'providers.items'

export const PROVIDERS_PERMISSIONS = ['stock.view', 'purchases.view', 'purchases.view.own']

/**
 * Fournisseurs sur le téléphone (gestionnaires) : coordonnées et position, consultables hors ligne.
 * La position s'enregistre sur place (« Je suis chez ce fournisseur ») par la file d'attente.
 */
export const useProvidersStore = defineStore('providers', () => {
  const auth = useAuthStore()
  const sync = useSyncStore()
  const items = ref<Provider[]>([])
  const loaded = ref(false)
  const syncing = ref(false)

  const allowed = () => auth.user?.account_type.value === 'manager' && auth.canAny(PROVIDERS_PERMISSIONS)
  const sorted = computed(() => [...items.value].sort((a, b) => a.name.localeCompare(b.name, 'fr')))

  async function load(): Promise<void> {
    if (loaded.value || !allowed()) return
    items.value = (await kv.get<Provider[]>(ITEMS_KEY)) ?? []
    loaded.value = true
  }

  async function refresh(): Promise<void> {
    if (!allowed() || syncing.value) return
    await load()
    syncing.value = true
    try {
      const all: Provider[] = []
      for (let page = 1; page <= 50; page++) {
        const res = await api.providers.list({ page, per_page: 200 })
        all.push(...res.data.filter((p) => !p.deleted_at))
        if (page >= res.meta.last_page) break
      }
      items.value = all
      await kv.set(ITEMS_KEY, plain(all))
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 0)) throw e
    } finally {
      syncing.value = false
    }
  }

  const search = (query: string) => sorted.value.filter((p) => matchesSearch(query, [p.name, p.contact_name, p.phone, p.address]))
  const byId = (id: number) => items.value.find((p) => p.id === id) ?? null

  /** Enregistre (ou retire) la position du fournisseur ; envoyée au retour du réseau. */
  async function setPosition(provider: Provider, position: { latitude: number; longitude: number } | null): Promise<void> {
    const latitude = position ? roundCoordinate(position.latitude) : null
    const longitude = position ? roundCoordinate(position.longitude) : null
    await sync.enqueue({
      type: 'provider-position',
      label: position ? `Position de ${provider.name}` : `Position retirée : ${provider.name}`,
      method: 'PATCH',
      path: `providers/${provider.id}`,
      payload: { latitude, longitude },
    })
    items.value = items.value.map((p) => (p.id === provider.id ? { ...p, latitude, longitude } : p))
    await kv.set(ITEMS_KEY, plain(items.value))
  }

  sync.onFlushed(() => void refresh().catch(() => undefined))

  function reset(): void {
    items.value = []
    loaded.value = false
  }
  onWipe(reset)

  return { items, sorted, loaded, syncing, allowed, load, refresh, search, byId, setPosition, reset }
})
