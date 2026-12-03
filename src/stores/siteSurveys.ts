import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { ApiError, siteSurveyPayload, type SiteSurvey } from '@dash4/shared'
import { api } from '@/services/api'
import { kv, onWipe } from '@/offline/db'
import { mergeChanges, plain } from '@/offline/collection'
import { displaySurveys, pendingForSurvey, surveyPath } from '@/utils/siteSurveys'
import { useAuthStore } from './auth'
import { useSyncStore } from './sync'

const ITEMS_KEY = 'siteSurveys.items'
const SYNCED_AT_KEY = 'siteSurveys.syncedAt'
const DRAFTS_KEY = 'siteSurveys.drafts'

export const SITE_SURVEY_PERMISSIONS = ['site_surveys.view', 'site_surveys.view.own']

/**
 * Visites de chantier sur le téléphone : la carte se remplit sans réseau. Chaque modification est gardée sur le
 * téléphone (`drafts`) et part par la file d'attente (`PUT site-surveys/{uuid}`, la carte entière : seule la
 * dernière version attend). La génération du devis passe aussi par la file.
 */
export const useSiteSurveysStore = defineStore('siteSurveys', () => {
  const auth = useAuthStore()
  const sync = useSyncStore()

  const items = ref<SiteSurvey[]>([])
  const drafts = ref<Record<string, SiteSurvey>>({})
  const syncedAt = ref<string | null>(null)
  const loaded = ref(false)
  const syncing = ref(false)
  const error = ref<string | null>(null)

  const list = computed(() => displaySurveys(items.value, drafts.value, sync.pending))
  const allowed = () => auth.canAny(SITE_SURVEY_PERMISSIONS)

  async function load(): Promise<void> {
    if (loaded.value || !allowed()) return
    const [stored, at, d] = await Promise.all([
      kv.get<SiteSurvey[]>(ITEMS_KEY),
      kv.get<string>(SYNCED_AT_KEY),
      kv.get<Record<string, SiteSurvey>>(DRAFTS_KEY),
    ])
    items.value = stored ?? []
    syncedAt.value = at ?? null
    drafts.value = d ?? {}
    loaded.value = true
  }

  async function persist(): Promise<void> {
    await Promise.all([kv.set(ITEMS_KEY, plain(items.value)), kv.set(SYNCED_AT_KEY, syncedAt.value), kv.set(DRAFTS_KEY, plain(drafts.value))])
  }

  async function refresh(): Promise<void> {
    if (!allowed() || syncing.value) return
    await load()
    syncing.value = true
    error.value = null
    try {
      const since = syncedAt.value
      const result = await api.syncAll((f) => api.siteSurveys.list(f), since)
      items.value = mergeChanges(since ? items.value : [], result.items)
      syncedAt.value = result.serverTime
      // Versions du téléphone arrivées sur le serveur : on reprend celle du serveur
      const kept: Record<string, SiteSurvey> = {}
      for (const [uuid, draft] of Object.entries(drafts.value)) {
        const sent = !pendingForSurvey(sync.pending, uuid).some((p) => p.method === 'PUT')
        if (!sent || !items.value.some((s) => s.uuid === uuid)) kept[uuid] = draft
      }
      drafts.value = kept
      await persist()
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 0)) error.value = e instanceof Error ? e.message : 'Synchronisation impossible.'
    } finally {
      syncing.value = false
    }
  }

  function find(uuid: string): SiteSurvey | undefined {
    return drafts.value[uuid] ?? items.value.find((s) => s.uuid === uuid)
  }

  /** Garde la carte sur le téléphone (tout de suite). */
  async function keep(survey: SiteSurvey): Promise<void> {
    drafts.value = { ...drafts.value, [survey.uuid]: plain(survey) }
    await kv.set(DRAFTS_KEY, plain(drafts.value))
  }

  /** Met la dernière version dans la file d'attente, à la place d'une version précédente pas encore partie. */
  async function send(survey: SiteSurvey): Promise<void> {
    await keep(survey)
    for (const old of pendingForSurvey(sync.pending, survey.uuid)) {
      if (old.method === 'PUT' && !old.lastError) await sync.discard(old.id)
    }
    await sync.enqueue({
      type: 'site_survey',
      label: `Visite : ${survey.title.slice(0, 60)}`,
      method: 'PUT',
      path: surveyPath(survey.uuid),
      payload: siteSurveyPayload(survey) as unknown as Record<string, unknown>,
    })
  }

  async function remove(survey: SiteSurvey): Promise<void> {
    for (const old of pendingForSurvey(sync.pending, survey.uuid)) await sync.discard(old.id)
    const rest = { ...drafts.value }
    delete rest[survey.uuid]
    drafts.value = rest
    items.value = items.value.filter((s) => s.uuid !== survey.uuid)
    await persist()
    // Jamais envoyée : rien à supprimer sur le serveur ; sinon la suppression part par la file (rejouable)
    if (survey.id) {
      await sync.enqueue({ type: 'site_survey', label: `Suppression de la visite : ${survey.title.slice(0, 50)}`, method: 'DELETE', path: surveyPath(survey.uuid), payload: {} })
    }
  }

  /** Devis depuis la carte : la carte d'abord, puis la demande de devis (rejouable sans doublon). */
  async function requestQuote(survey: SiteSurvey): Promise<void> {
    await send(survey)
    await sync.enqueue({ type: 'site_survey_quote', label: `Devis depuis la visite : ${survey.title.slice(0, 50)}`, method: 'POST', path: `${surveyPath(survey.uuid)}/quote`, payload: {} })
  }

  function quotePending(uuid: string): boolean {
    return pendingForSurvey(sync.pending, uuid).some((p) => p.method === 'POST')
  }

  function reset(): void {
    items.value = []
    drafts.value = {}
    syncedAt.value = null
    loaded.value = false
    error.value = null
  }

  sync.onFlushed(() => void refresh())
  onWipe(reset)

  return { items, drafts, list, syncedAt, loaded, syncing, error, allowed, load, refresh, find, keep, send, remove, requestQuote, quotePending, reset }
})
