import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  ApiError,
  DEFAULT_PROXIMITY_RADIUS,
  distanceMeters,
  hasPosition,
  proximityCheck,
  type NearbyPlace,
  type ProximityPosition,
  type ProximityState,
} from '@dash4/shared'
import { api } from '@/services/api'
import { kv, onWipe } from '@/offline/db'
import { plain } from '@/offline/collection'
import { ensureNotificationPermission, notify, startWatching, stopWatching, type PositionError } from '@/services/geo'
import { noticeFor } from '@/utils/proximity'
import { useAuthStore } from './auth'
import { useSyncStore } from './sync'

const SETTINGS_KEY = 'proximity.settings'
const PLACES_KEY = 'proximity.places'
const STATE_KEY = 'proximity.state'

export interface ProximitySettings {
  enabled: boolean
  radius: number
}

/**
 * Rappels de proximité : notification quand on passe près d'un chantier où l'on a des tâches en cours
 * ou d'un fournisseur chez qui il y a du matériel à acheter. Désactivé par défaut (le compte l'active
 * dans son profil). Les lieux viennent de l'API (seulement ce que le compte a le droit de voir, sans prix),
 * gardés sur le téléphone pour fonctionner hors ligne, effacés à la déconnexion avec le reste.
 */
export const useProximityStore = defineStore('proximity', () => {
  const auth = useAuthStore()
  const sync = useSyncStore()

  const settings = ref<ProximitySettings>({ enabled: false, radius: DEFAULT_PROXIMITY_RADIUS })
  const places = ref<NearbyPlace[]>([])
  const state = ref<ProximityState>({})
  const lastPosition = ref<ProximityPosition | null>(null)
  const error = ref<PositionError | null>(null)
  const running = ref(false)
  const loaded = ref(false)
  const syncedAt = ref<string | null>(null)

  const located = computed(() => places.value.filter(hasPosition))
  const missing = computed(() => places.value.filter((p) => !hasPosition(p)))
  /** Lieux suivis, du plus proche au plus loin (si la position est connue). */
  const nearest = computed(() => {
    const here = lastPosition.value
    return located.value
      .map((p) => ({ place: p, distance: here ? distanceMeters(here, p as { latitude: number; longitude: number }) : null }))
      .sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity))
  })

  async function load(): Promise<void> {
    if (loaded.value) return
    settings.value = { ...settings.value, ...((await kv.get<ProximitySettings>(SETTINGS_KEY)) ?? {}) }
    places.value = (await kv.get<NearbyPlace[]>(PLACES_KEY)) ?? []
    state.value = (await kv.get<ProximityState>(STATE_KEY)) ?? {}
    loaded.value = true
  }

  async function refresh(): Promise<void> {
    if (!auth.user) return
    await load()
    try {
      places.value = await api.nearbyPlaces.list()
      syncedAt.value = new Date().toISOString()
      await kv.set(PLACES_KEY, plain(places.value))
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 0)) throw e
    }
  }

  async function onPosition(position: ProximityPosition): Promise<void> {
    lastPosition.value = position
    error.value = null
    const result = proximityCheck(position, places.value, state.value, { radius: settings.value.radius })
    state.value = result.state
    await kv.set(STATE_KEY, plain(result.state))
    if (result.notify.length && auth.user) {
      const access = { accountType: auth.user.account_type.value, canAny: auth.canAny }
      await notify(result.notify.map(({ place, distance }) => noticeFor(place, distance, access))).catch(() => undefined)
    }
  }

  async function start(): Promise<void> {
    await load()
    if (!settings.value.enabled || !auth.user || running.value) return
    running.value = true
    await ensureNotificationPermission()
    try {
      await startWatching(
        (p) => void onPosition(p),
        (e) => (error.value = e),
      )
    } catch {
      error.value = 'unavailable'
      running.value = false
    }
    void refresh().catch(() => undefined)
  }

  async function stop(): Promise<void> {
    running.value = false
    await stopWatching()
  }

  /** Active ou désactive ; renvoie faux si les notifications sont refusées. */
  async function setEnabled(enabled: boolean): Promise<boolean> {
    await load()
    settings.value = { ...settings.value, enabled }
    await kv.set(SETTINGS_KEY, plain(settings.value))
    if (!enabled) {
      await stop()
      return true
    }
    const allowed = await ensureNotificationPermission()
    await start()
    return allowed
  }

  async function setRadius(radius: number): Promise<void> {
    settings.value = { ...settings.value, radius }
    await kv.set(SETTINGS_KEY, plain(settings.value))
  }

  sync.onFlushed(() => void refresh().catch(() => undefined))

  function reset(): void {
    void stopWatching()
    running.value = false
    settings.value = { enabled: false, radius: DEFAULT_PROXIMITY_RADIUS }
    places.value = []
    state.value = {}
    lastPosition.value = null
    loaded.value = false
  }
  onWipe(reset)

  return { settings, places, located, missing, nearest, lastPosition, error, running, syncedAt, load, refresh, start, stop, setEnabled, setRadius, onPosition }
})
