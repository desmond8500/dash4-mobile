import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { Capacitor } from '@capacitor/core'
import { App } from '@capacitor/app'
import { Preferences } from '@capacitor/preferences'
import { api } from '@/services/api'
import { isNewer, shouldCheck, showUpdateBanner, type LatestApp } from '@/utils/appUpdate'
import { useSyncStore } from './sync'

const DISMISSED_KEY = 'appUpdate.dismissedBuild'

/**
 * Nouvelle version de l'application Android : comparée au démarrage, au retour au premier plan
 * (au plus une fois par heure) ou à la demande (Profil). La version web se met à jour toute seule.
 * Installer reste un geste de la personne : Android demande toujours de confirmer.
 */
export const useAppUpdateStore = defineStore('appUpdate', () => {
  const sync = useSyncStore()
  const android = Capacitor.getPlatform() === 'android'

  const version = ref<string>(__APP_VERSION__)
  const build = ref<number | null>(null)
  const latest = ref<LatestApp | null>(null)
  const dismissedBuild = ref<number | null>(null)
  const checking = ref(false)
  const lastCheckedAt = ref<number | null>(null)
  const error = ref(false)

  const available = computed(() => isNewer(latest.value, build.value))
  const banner = computed(() => showUpdateBanner(latest.value, build.value, dismissedBuild.value))

  let started = false
  async function start(): Promise<void> {
    if (started || !android) return
    started = true
    const info = await App.getInfo()
    version.value = info.version
    build.value = Number(info.build)
    const dismissed = (await Preferences.get({ key: DISMISSED_KEY })).value
    dismissedBuild.value = dismissed ? Number(dismissed) : null
    await App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) void check()
    })
    await check()
  }

  async function check(force = false): Promise<void> {
    if (!android || checking.value || !sync.online || !shouldCheck(lastCheckedAt.value, Date.now(), force)) return
    checking.value = true
    error.value = false
    try {
      latest.value = (await api.request<{ data: LatestApp | null }>('GET', 'app/mobile-version')).data
      lastCheckedAt.value = Date.now()
    } catch {
      error.value = true
    } finally {
      checking.value = false
    }
  }

  /** « Plus tard » : le bandeau revient seulement pour une version encore plus récente. */
  async function dismiss(): Promise<void> {
    if (!latest.value) return
    dismissedBuild.value = latest.value.build
    await Preferences.set({ key: DISMISSED_KEY, value: String(latest.value.build) })
  }

  return { android, version, build, latest, available, banner, checking, lastCheckedAt, error, start, check, dismiss }
})
