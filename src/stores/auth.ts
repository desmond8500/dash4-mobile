import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { ApiError, can as canFn, canAny as canAnyFn, isAdmin as isAdminFn, isTechnician as isTechnicianFn } from '@dash4/shared'
import type { CurrentUser, LoginPayload } from '@dash4/shared'
import { api, tokenStorage } from '@/services/api'
import { indexedDbOutboxStore, kv, wipeLocalData } from '@/offline/db'
import { applyTheme } from '@/utils/theme'
import { useDraftsStore } from './drafts'
import { useUploadsStore } from './uploads'

const USER_KEY = 'currentUser'

export interface LockedSession {
  id: number
  name: string
  email: string
}

/**
 * Session sur le téléphone. L'utilisateur est gardé en cache local : l'application s'ouvre
 * même sans réseau. Au retour du réseau, il est rechargé depuis l'API ; si son type de compte
 * a changé, toutes les données locales sont effacées (PROFILS_PERMISSIONS.md, §6).
 *
 * Une erreur du serveur ne touche jamais à la session. Une session expirée (401) redemande la connexion
 * sans rien effacer : les actions et photos en attente partent après la reconnexion du même compte.
 * Les données ne sont effacées qu'à la déconnexion, pour un compte désactivé ou quand un autre compte se connecte.
 */
export const useAuthStore = defineStore('auth', () => {
  const user = ref<CurrentUser | null>(null)
  const ready = ref(false)
  /** Session expirée : compte dont les données attendent sur ce téléphone. */
  const locked = ref<LockedSession | null>(null)

  const isAuthenticated = computed(() => user.value !== null)
  const isTechnician = computed(() => isTechnicianFn(user.value))
  const isAdmin = computed(() => isAdminFn(user.value))

  function can(permission: string): boolean {
    return canFn(user.value, permission)
  }

  function canAny(permissions: string[]): boolean {
    return canAnyFn(user.value, permissions)
  }

  async function init(): Promise<void> {
    if (ready.value) return
    try {
      const cached = (await kv.get<CurrentUser>(USER_KEY)) ?? null
      if (!(await tokenStorage.get())) {
        if (cached) lock(cached)
        return
      }
      user.value = cached
      // Compte connu : l'application s'ouvre tout de suite, la vérification se fait en arrière-plan
      if (cached) void refresh()
      else await refresh()
    } finally {
      ready.value = true
    }
  }

  function lock(account: CurrentUser): void {
    locked.value = { id: account.id, name: account.full_name, email: account.email }
  }

  /** Session expirée : retour à la connexion, tout le reste est gardé sur le téléphone. */
  async function expire(): Promise<void> {
    const account = user.value ?? (await kv.get<CurrentUser>(USER_KEY))
    if (account) lock(account)
    user.value = null
    await tokenStorage.set(null)
  }

  /** Recharge l'utilisateur depuis l'API (sans effet hors ligne ou serveur en panne : on garde le cache). */
  async function refresh(): Promise<void> {
    try {
      const fresh = await api.auth.me()
      // Déconnecté pendant l'appel
      if (!(await tokenStorage.get())) return
      if (user.value && user.value.account_type.value !== fresh.account_type.value) {
        await wipeLocalData()
      }
      user.value = fresh
      await kv.set(USER_KEY, fresh)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await expire()
      else if (error instanceof ApiError && error.status === 403 && /désactivé/i.test(error.message)) await clear()
      // Pas de réseau, serveur en panne ou trop d'appels : on garde l'utilisateur en cache
    }
  }

  /** Mise à jour locale (profil modifié hors ligne, en attente d'envoi). */
  async function setLocal(next: CurrentUser): Promise<void> {
    user.value = next
    await kv.set(USER_KEY, JSON.parse(JSON.stringify(next)) as CurrentUser)
  }

  /** Actions et photos d'un compte qui n'ont pas encore été envoyées. */
  async function unsent(): Promise<number> {
    const uploads = useUploadsStore()
    await uploads.load()
    return (await indexedDbOutboxStore.all()).length + uploads.count
  }

  /**
   * `confirmReplace` : demandé quand un autre compte se connecte alors que le précédent a des envois en attente,
   * qui seraient perdus. Un refus annule la connexion et garde tout.
   */
  async function login(
    payload: Omit<LoginPayload, 'device_name'>,
    confirmReplace?: (previous: string, count: number) => Promise<boolean>,
  ): Promise<CurrentUser> {
    const cached = await kv.get<CurrentUser>(USER_KEY)
    const response = await api.auth.login({ ...payload, device_name: 'Application mobile' })

    // Un autre compte se connecte sur ce téléphone : rien de l'ancien compte ne doit rester
    if (cached && cached.id !== response.user.id) {
      const drafts = useDraftsStore()
      await drafts.load().catch(() => undefined)
      const count = (await unsent()) + drafts.count
      if (count && confirmReplace && !(await confirmReplace(cached.full_name, count))) {
        await api.auth.logout().catch(() => undefined)
        await tokenStorage.set(null)
        throw new Error(`Connexion annulée : reconnectez-vous avec le compte de ${cached.full_name} pour envoyer ses données.`)
      }
      await wipeLocalData()
    } else if (cached && cached.account_type.value !== response.user.account_type.value) await wipeLocalData()

    locked.value = null
    user.value = response.user
    await kv.set(USER_KEY, response.user)
    ready.value = true
    return response.user
  }

  async function logout(): Promise<void> {
    try {
      await api.auth.logout()
    } catch {
      // Hors ligne ou jeton déjà invalide : on déconnecte quand même
    }
    await clear()
  }

  async function clear(): Promise<void> {
    user.value = null
    locked.value = null
    await tokenStorage.set(null)
    await wipeLocalData()
  }

  // Thème du compte (préférences), appliqué dès qu'il est connu
  watch(() => user.value?.preferences?.theme, (theme) => applyTheme(theme), { immediate: true })

  return { user, ready, locked, expire, unsent, isAuthenticated, isTechnician, isAdmin, can, canAny, init, refresh, setLocal, login, logout, clear }
})
