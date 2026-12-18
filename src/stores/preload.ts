import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { Capacitor } from '@capacitor/core'
import { Network } from '@capacitor/network'
import { ApiError, type Document, type SiteProject } from '@dash4/shared'
import { api } from '@/services/api'
import { kv, onWipe } from '@/offline/db'
import { cachedFetch, isNetworkError } from '@/offline/cache'
import {
  DEFAULT_OFFLINE_SETTINGS,
  clearFiles,
  enforceLimit,
  filesUsage,
  offlineSettings,
  prefetchDocument,
  saveOfflineSettings,
  type OfflineSettings,
} from '@/offline/files'
import { changedItems, warmImages } from '@/utils/preload'
import { useAuthStore } from './auth'
import { useSyncStore } from './sync'
import { useDashboardStore } from './dashboard'
import { useNotificationsStore } from './notifications'
import { useTasksStore } from './tasks'
import { useProjectsStore } from './projects'
import { useClientsStore } from './clients'
import { useClientRequestsStore } from './clientRequests'
import { useQuotesStore } from './quotes'
import { useInvoicesStore } from './invoices'
import { useStockStore } from './stock'
import { useToolsStore } from './tools'
import { useFleetStore } from './fleet'
import { useExpensesStore } from './expenses'
import { useJournalsStore } from './journals'
import { useSiteSurveysStore } from './siteSurveys'
import { useTechSpaceStore } from './techSpace'
import { useMessagingStore } from './messaging'
import { useProvidersStore } from './providers'
import { usePurchasesStore } from './purchases'
import { useProximityStore } from './proximity'
import { usePlanIconsStore } from './planIcons'
import { useProfileStore } from './profile'
import { SITE_PERMISSIONS, useSitesStore } from './sites'

const SEEN_KEY = 'preload.seen'
const LAST_KEY = 'preload.last'
/** Préchargement automatique au plus toutes les 30 min. */
const AUTO_EVERY_MS = 30 * 60_000

interface Step {
  label: string
  run: () => Promise<void>
}

/**
 * Préchargement hors ligne : tout ce que le compte a le droit de voir est copié sur le téléphone,
 * pas seulement ce qui a été ouvert.
 *  1. les listes de tous les modules (toujours, dès que le réseau est là) ;
 *  2. les fiches (devis, factures, véhicules, outils, articles, chantiers, plans, notes, documents,
 *     conversations), seulement celles qui ont changé depuis la dernière fois ;
 *  3. les fichiers : documents joints (dans la limite de place) et photos des fiches.
 * Les étapes 2 et 3 attendent le Wi-Fi si le réglage le demande.
 */
export const usePreloadStore = defineStore('preload', () => {
  const auth = useAuthStore()
  const sync = useSyncStore()

  const settings = ref<OfflineSettings>({ ...DEFAULT_OFFLINE_SETTINGS })
  const running = ref(false)
  const progress = ref<{ done: number; total: number; label: string } | null>(null)
  const lastRunAt = ref<number | null>(null)
  const lastError = ref<string | null>(null)
  /** Étapes complètes sautées faute de Wi-Fi. */
  const waitingWifi = ref(false)
  const usage = ref({ count: 0, bytes: 0 })
  let loaded = false

  async function load(): Promise<void> {
    if (loaded) return
    settings.value = await offlineSettings()
    lastRunAt.value = (await kv.get<number>(LAST_KEY)) ?? null
    usage.value = await filesUsage()
    loaded = true
  }

  async function setSettings(patch: Partial<OfflineSettings>): Promise<void> {
    await load()
    settings.value = { ...settings.value, ...patch }
    await saveOfflineSettings(settings.value)
    await enforceLimit()
    usage.value = await filesUsage()
  }

  async function clearKeptFiles(): Promise<void> {
    await clearFiles()
    if ('caches' in window) await caches.delete('dash4-images').catch(() => false)
    usage.value = await filesUsage()
  }

  async function onWifi(): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return true
    const status = await Network.getStatus()
    return status.connectionType === 'wifi' || status.connectionType === 'unknown'
  }

  /** Listes de tous les modules visibles par le compte. */
  function listSteps(): Step[] {
    const steps: Step[] = [
      { label: 'Compte', run: () => auth.refresh() },
      { label: 'Accueil', run: () => useDashboardStore().refresh() },
      { label: 'Notifications', run: () => useNotificationsStore().refresh() },
      { label: 'Profil', run: () => useProfileStore().refresh() },
      { label: 'Messages', run: async () => {
        const m = useMessagingStore()
        await m.refresh()
        await m.refreshUsers()
      } },
      { label: 'Rappels de proximité', run: () => useProximityStore().refresh() },
      { label: 'Icônes des plans', run: () => usePlanIconsStore().load() },
    ]
    const modules: Array<[string, { allowed: () => boolean; refresh: () => Promise<unknown> }]> = [
      ['Tâches', useTasksStore()],
      ['Projets', useProjectsStore()],
      ['Clients', useClientsStore()],
      ['Demandes clients', useClientRequestsStore()],
      ['Devis', useQuotesStore()],
      ['Factures', useInvoicesStore()],
      ['Stock', useStockStore()],
      ['Outillage', useToolsStore()],
      ['Véhicules', useFleetStore()],
      ['Dépenses', useExpensesStore()],
      ['Rapports', useJournalsStore()],
      ['Relevés de site', useSiteSurveysStore()],
      ['Espace technique', useTechSpaceStore()],
      ['Fournisseurs', useProvidersStore()],
      ['Achats', usePurchasesStore()],
    ]
    for (const [label, store] of modules) if (store.allowed()) steps.push({ label, run: async () => void (await store.refresh()) })
    if (auth.canAny(SITE_PERMISSIONS)) {
      steps.push({ label: 'Plans', run: () => useSitesStore().refreshAllPlans() })
      steps.push({ label: 'Chantiers', run: async () => {
        await cachedFetch('siteProjects.list', () => api.sites.projects()).then(async (r) => r.data && (await kv.set('siteProjects', r.data)))
      } })
    }
    return steps
  }

  /** Fiches qui ont changé depuis le dernier préchargement. */
  async function detailSteps(seen: Record<string, string | null>): Promise<Step[]> {
    const steps: Step[] = []
    const mark = (key: string, updatedAt: string | null) => (seen[key] = updatedAt)
    const each = <T extends { id: number; updated_at?: string | null }>(prefix: string, label: string, items: T[], run: (item: T) => Promise<unknown>) => {
      for (const item of changedItems(seen, prefix, items)) {
        steps.push({ label, run: async () => {
          await run(item)
          mark(`${prefix}.${item.id}`, item.updated_at ?? null)
        } })
      }
    }
    const quotes = useQuotesStore()
    if (quotes.allowed()) each('quote', 'Devis', quotes.items, (q) => quotes.detail(q.id))
    const invoices = useInvoicesStore()
    if (invoices.allowed()) each('invoice', 'Factures', invoices.items, (i) => invoices.detail(i.id))
    const fleet = useFleetStore()
    if (fleet.allowed()) {
      each('vehicle', 'Véhicules', fleet.items, (v) => fleet.detail(v.id))
      each('vehicle-docs', 'Documents des véhicules', fleet.items, (v) => cachedFetch(`documents.vehicles.${v.id}`, () => api.documents.list('vehicles', v.id)))
    }
    const tools = useToolsStore()
    if (tools.allowed()) each('tool', 'Outillage', tools.items, (t) => tools.detail(t.id))
    const purchases = usePurchasesStore()
    if (purchases.allowed()) {
      // Achats en cours seulement (à recevoir, brouillons) : les anciens restent consultables une fois ouverts
      const current = purchases.visible.filter((p) => ['draft', 'price_request', 'ordered', 'partially_received'].includes(p.status.value))
      each('purchase', 'Achats', current, (p) => purchases.detail(p.id))
    }
    const stock = useStockStore()
    if (stock.allowed()) each('article', 'Articles', stock.items, (a) => stock.detail(a.id))
    const projects = useProjectsStore()
    if (projects.allowed()) each('project-docs', 'Documents des projets', projects.items, (p) => cachedFetch(`documents.projects.${p.id}`, () => api.documents.list('projects', p.id)))
    const journals = useJournalsStore()
    if (journals.allowed()) each('journal-docs', 'Documents des rapports', journals.items, (j) => cachedFetch(`documents.journals.${j.id}`, () => api.documents.list('journals', j.id)))
    const tasks = useTasksStore()
    if (tasks.allowed()) each('task-notes', 'Notes des tâches', tasks.open, (t) => cachedFetch(`notes.tasks.${t.id}`, () => api.notes.list('tasks', t.id)))
    if (auth.canAny(SITE_PERMISSIONS)) {
      const sites = useSitesStore()
      const siteProjects = (await kv.get<SiteProject[]>('siteProjects')) ?? []
      each('site', 'Chantiers', siteProjects, (p) => sites.refresh(p.id))
      await sites.loadAllPlans()
      each('plan-file', 'Fichiers des plans', sites.allPlans, (p) => sites.planFile(p))
    }
    const messaging = useMessagingStore()
    each(
      'conversation',
      'Conversations',
      messaging.conversations.map((c) => ({ id: c.id, updated_at: c.last_message?.created_at ?? null })),
      (c) => messaging.refreshThread(c.id),
    )
    return steps
  }

  /** Documents joints (depuis les listes gardées) et photos des fiches. */
  async function fileSteps(): Promise<Step[]> {
    const steps: Step[] = []
    const docs: Document[] = []
    const lists = async (prefix: string, ids: number[]) => {
      for (const id of ids) docs.push(...((await kv.get<Document[]>(`cache.documents.${prefix}.${id}`)) ?? []))
    }
    const projects = useProjectsStore()
    if (projects.allowed()) await lists('projects', projects.items.map((p) => p.id))
    const journals = useJournalsStore()
    if (journals.allowed()) await lists('journals', journals.items.map((j) => j.id))
    const fleet = useFleetStore()
    if (fleet.allowed()) await lists('vehicles', fleet.items.map((v) => v.id))
    // Les plus récents d'abord : ce sont eux qui restent si la place manque
    docs.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
    for (const doc of docs) steps.push({ label: 'Documents', run: () => prefetchDocument(doc) })

    const images = [
      ...projects.items.map((p) => p.photo_url),
      ...fleet.items.map((v) => v.photo_url),
      ...(useStockStore().allowed() ? useStockStore().items.map((a) => a.image_url) : []),
    ].filter((u): u is string => !!u)
    if (images.length) steps.push({ label: 'Photos', run: () => warmImages(images) })
    return steps
  }

  /** Lance le préchargement ; `force` : même s'il a été fait il y a peu, et même hors Wi-Fi. */
  async function run(force = false): Promise<void> {
    await load()
    if (running.value || !auth.user || !sync.online) return
    if (!force && (!settings.value.preload || (lastRunAt.value && Date.now() - lastRunAt.value < AUTO_EVERY_MS))) return
    running.value = true
    lastError.value = null
    waitingWifi.value = false
    let networkErrors = 0
    const seen = (await kv.get<Record<string, string | null>>(SEEN_KEY)) ?? {}
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
    // `pace` : pause entre deux appels, pour rester sous la limite de l'API (120 par minute) et laisser la main à l'utilisateur
    const runAll = async (steps: Step[], pace = 0) => {
      let done = 0
      for (const step of steps) {
        if (!sync.online || networkErrors >= 3) throw new Error('Réseau perdu : le préchargement reprendra plus tard.')
        progress.value = { done, total: steps.length, label: step.label }
        try {
          await step.run()
        } catch (e) {
          if (isNetworkError(e)) networkErrors++
          if (e instanceof ApiError && e.status === 429) await wait(30_000)
        }
        if (pace) await wait(pace)
        done++
        if (done % 20 === 0) await kv.set(SEEN_KEY, { ...seen })
      }
    }
    try {
      await runAll(listSteps())
      if (force || !settings.value.wifiOnly || (await onWifi())) {
        await runAll(await detailSteps(seen), 700)
        await kv.set(SEEN_KEY, { ...seen })
        if (settings.value.keepFiles) await runAll(await fileSteps(), 400)
      } else {
        waitingWifi.value = true
      }
      lastRunAt.value = Date.now()
      await kv.set(LAST_KEY, lastRunAt.value)
    } catch (e) {
      lastError.value = (e as Error).message
    } finally {
      await kv.set(SEEN_KEY, { ...seen }).catch(() => undefined)
      usage.value = await filesUsage()
      progress.value = null
      running.value = false
    }
  }

  let started = false
  /** Préchargement automatique : au démarrage, au retour du réseau et toutes les 30 min. */
  function start(): void {
    if (started) return
    started = true
    setTimeout(() => void run().catch(() => undefined), 5000)
    setInterval(() => void run().catch(() => undefined), 5 * 60_000)
    sync.onFlushed(() => void run().catch(() => undefined))
    // Juste après la connexion : premier préchargement
    watch(() => auth.user?.id, (id) => id && setTimeout(() => void run().catch(() => undefined), 3000))
    void Network.addListener('networkStatusChange', (s) => s.connected && void run().catch(() => undefined))
  }

  onWipe(() => {
    settings.value = { ...DEFAULT_OFFLINE_SETTINGS }
    lastRunAt.value = null
    usage.value = { count: 0, bytes: 0 }
    loaded = false
    if ('caches' in window) void caches.delete('dash4-images').catch(() => false)
  })

  return { settings, running, progress, lastRunAt, lastError, waitingWifi, usage, load, setSettings, clearKeptFiles, run, start }
})
