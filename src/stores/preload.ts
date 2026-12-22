import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { Capacitor } from '@capacitor/core'
import { Network } from '@capacitor/network'
import { ApiError, type BulkCommentType, type ContactableType, type Document, type Link, type Note, type RecordContact, type RecordPracticalTool, type Site, type SiteProject } from '@dash4/shared'
import { api } from '@/services/api'
import { kv, onWipe } from '@/offline/db'
import { cachedFetch, isNetworkError } from '@/offline/cache'
import { plain } from '@/offline/collection'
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
import { DAY_MS, changedItems, paceFor, seenAt, staleItems, uniqueIds, warmImages } from '@/utils/preload'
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
import { useCommentsStore } from './comments'
import { SITE_PERMISSIONS, useSitesStore } from './sites'

const SEEN_KEY = 'preload.seen'
const LAST_KEY = 'preload.last'
/** Préchargement automatique au plus toutes les 30 min. */
const AUTO_EVERY_MS = 30 * 60_000

interface Step {
  label: string
  run: () => Promise<void>
  /** Appels à l'API faits par l'étape (pour la pause qui suit) ; 1 par défaut. */
  calls?: number
}

/** Délai avant de recharger ce qui n'a pas de date de modification : une journée, une heure avec « Tout télécharger ». */
const FORCED_MAX_AGE_MS = 60 * 60_000

/**
 * Préchargement hors ligne : tout ce que le compte a le droit de voir est copié sur le téléphone,
 * pas seulement ce qui a été ouvert.
 *  1. les listes de tous les modules (toujours, dès que le réseau est là) ;
 *  2. les fiches (devis, factures, véhicules, outils, articles, achats, chantiers, plans, notes, documents,
 *     conversations), seulement celles qui ont changé depuis la dernière fois ; les données sans date de
 *     modification (commentaires, contacts liés, documentation des articles, outils pratiques, documents des
 *     systèmes) sont rechargées au plus une fois par jour (une fois par heure avec « Tout télécharger ») ;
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
    // Liens des outils pratiques (même clés que l'écran d'un outil)
    steps.push({ label: 'Outils pratiques', run: async () => {
      for (const tool of await api.practicalTools.list()) await kv.set(`practicalTools.links.${tool.slug}`, plain(tool.links ?? []))
    } })
    return steps
  }

  /** Fiches qui ont changé depuis le dernier préchargement. */
  async function detailSteps(seen: Record<string, string | null>, force: boolean): Promise<Step[]> {
    const steps: Step[] = []
    const mark = (key: string, updatedAt: string | null) => (seen[key] = updatedAt)
    const each = <T extends { id: number; updated_at?: string | null }>(prefix: string, label: string, items: T[], run: (item: T) => Promise<unknown>, calls = 1) => {
      for (const item of changedItems(seen, prefix, items)) {
        steps.push({ label, calls, run: async () => {
          await run(item)
          mark(`${prefix}.${item.id}`, item.updated_at ?? null)
        } })
      }
    }
    /** Pour ce qui n'a pas de date de modification : rechargé quand le dernier passage est trop ancien. */
    const maxAge = force ? FORCED_MAX_AGE_MS : DAY_MS
    const eachStale = <T extends { id: number }>(prefix: string, label: string, items: T[], run: (item: T) => Promise<unknown>, calls = 1) => {
      for (const item of staleItems(seen, prefix, items, maxAge)) {
        steps.push({ label, calls, run: async () => {
          await run(item)
          mark(`${prefix}.${item.id}`, seenAt())
        } })
      }
    }
    /**
     * Lecture groupée : un appel (par page de 500) pour toutes les fiches d'un type, au plus une fois par jour.
     * Vrai si elle suffit ; faux avec une API plus ancienne, qui ne connaît pas l'adresse (404 ou 405).
     */
    const grouped = async (key: string, run: () => Promise<unknown>): Promise<boolean> => {
      if (!staleItems(seen, `all-${key}`, [{ id: 0 }], maxAge).length) return true
      try {
        await run()
        mark(`all-${key}.0`, seenAt())
        return true
      } catch (e) {
        if (e instanceof ApiError && [404, 405].includes(e.status)) return false
        // Réseau, serveur ou droits : on réessaiera au prochain passage, sans repasser fiche par fiche
        return true
      }
    }
    const comments = useCommentsStore()
    const commentsOf = async <T extends { id: number }>(type: BulkCommentType, label: string, items: T[]) =>
      (await grouped(`comments-${type}`, () => comments.refreshAll(type, items.map((i) => i.id)))) ||
      eachStale(`comments-${type}`, `Commentaires — ${label}`, items, (item) => comments.refresh(type, item.id), 2)
    const contactsOf = async <T extends { id: number }>(type: ContactableType, items: T[]) =>
      (await grouped(`contacts-${type}`, async () => {
        const byRecord = new Map<number, RecordContact[]>(items.map((i) => [i.id, []]))
        for (const { record_id, ...contact } of await api.recordContacts.all(type)) byRecord.set(record_id, [...(byRecord.get(record_id) ?? []), contact])
        for (const [id, contacts] of byRecord) await kv.set(`recordContacts.${type}.${id}`, plain(contacts))
      })) ||
      eachStale(`contacts-${type}`, 'Contacts liés', items, async (item) => {
        await kv.set(`recordContacts.${type}.${item.id}`, plain(await api.recordContacts.list(type, item.id)))
      })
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
      // Tous les achats, anciens compris
      each('purchase', 'Achats', purchases.items, (p) => purchases.detail(p.id))
      each('purchase-docs', 'Documents des achats', purchases.items, (p) => cachedFetch(`documents.purchases.${p.id}`, () => api.documents.list('purchases', p.id)))
      await commentsOf('purchases', 'achats', purchases.items)
    }
    if (quotes.allowed()) await contactsOf('quotes', quotes.items)
    const stock = useStockStore()
    if (stock.allowed()) each('article', 'Articles', stock.items, (a) => stock.detail(a.id))
    const projects = useProjectsStore()
    if (projects.allowed()) {
      each('project-docs', 'Documents des projets', projects.items, (p) => cachedFetch(`documents.projects.${p.id}`, () => api.documents.list('projects', p.id)))
      await contactsOf('projects', projects.items)
      await commentsOf('projects', 'projets', projects.items)
    }
    const journals = useJournalsStore()
    if (journals.allowed()) {
      each('journal-docs', 'Documents des rapports', journals.items, (j) => cachedFetch(`documents.journals.${j.id}`, () => api.documents.list('journals', j.id)))
      await commentsOf('journals', 'rapports', journals.items)
    }
    const tasks = useTasksStore()
    if (tasks.allowed()) {
      // Toutes les tâches, terminées comprises
      each('task-notes', 'Notes des tâches', tasks.items, (t) => cachedFetch(`notes.tasks.${t.id}`, () => api.notes.list('tasks', t.id)))
      await commentsOf('tasks', 'tâches', tasks.items)
    }
    const requests = useClientRequestsStore()
    if (requests.allowed()) await commentsOf('client-requests', 'demandes', requests.items)

    // Documentation des articles (fiches techniques, liens, notes) : tout le stock pour un gestionnaire,
    // les articles posés sur les chantiers pour un technicien
    const articleNames = new Map<number, string>()
    if (stock.allowed()) for (const a of stock.items) articleNames.set(a.id, a.designation)
    if (auth.canAny(SITE_PERMISSIONS)) {
      const sites = useSitesStore()
      const siteProjects = (await kv.get<SiteProject[]>('siteProjects')) ?? []
      each('site', 'Chantiers', siteProjects, (p) => sites.refresh(p.id))
      await sites.loadAllPlans()
      each('plan-file', 'Fichiers des plans', sites.allPlans, (p) => sites.planFile(p))
      // Documents des systèmes installés et du catalogue, depuis la copie des chantiers
      const installed: Array<{ id: number }> = []
      const catalog = new Map<number, { id: number }>()
      for (const project of siteProjects) {
        const site = await kv.get<Site>(`sites.${project.id}`)
        for (const system of site?.systems ?? []) {
          if (system.documents_count !== 0) installed.push({ id: system.id })
          if (system.system && system.system.documents_count !== 0) catalog.set(system.system.id, { id: system.system.id })
          for (const e of system.equipment ?? []) if (e.article_id && !articleNames.has(e.article_id)) articleNames.set(e.article_id, e.article?.designation ?? e.name)
        }
      }
      eachStale('installed-system-docs', 'Documents des systèmes', installed, (s) => cachedFetch(`documents.installed-systems.${s.id}`, () => api.documents.list('installed-systems', s.id)))
      eachStale('system-docs', 'Documents des systèmes', [...catalog.values()], (s) => cachedFetch(`documents.systems.${s.id}`, () => api.documents.list('systems', s.id)))
    }
    eachStale('article-docs', 'Documentation des articles', uniqueIds([...articleNames.keys()]).map((id) => ({ id })), async ({ id }) => {
      const [documents, links, notes] = await Promise.all([api.documents.list('articles', id), api.links.list('articles', id), api.notes.list('articles', id)])
      await kv.set(`articleDocs.${id}`, plain({ name: articleNames.get(id) ?? 'Article', documents, links, notes } satisfies { name: string; documents: Document[]; links: Link[]; notes: Note[] }))
    }, 3)
    // Outils pratiques des articles (ceux de l'article, de sa marque et de son fournisseur, sans doublon)
    if (stock.allowed()) {
      const byRecord = new Map<string, Promise<RecordPracticalTool[]>>()
      const toolsOf = (type: 'articles' | 'brands' | 'providers', id: number | null | undefined) => {
        if (!id) return Promise.resolve([] as RecordPracticalTool[])
        const k = `${type}.${id}`
        if (!byRecord.has(k)) byRecord.set(k, api.practicalTools.forRecord(type, id).catch(() => [] as RecordPracticalTool[]))
        return byRecord.get(k)!
      }
      eachStale('article-tools', 'Outils pratiques des articles', stock.items, async (a) => {
        const lists = await Promise.all([toolsOf('articles', a.id), toolsOf('brands', a.brand_id), toolsOf('providers', a.provider_id)])
        const tools = lists.flat().filter((t, i, all) => all.findIndex((x) => x.tool === t.tool) === i)
        await kv.set(`practicalTools.article.${a.id}`, plain(tools))
      })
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
    const purchases = usePurchasesStore()
    if (purchases.allowed()) await lists('purchases', purchases.items.map((p) => p.id))
    // Documents des systèmes des chantiers (et photos des articles de leurs équipements)
    const siteImages: Array<string | null | undefined> = []
    if (auth.canAny(SITE_PERMISSIONS)) {
      for (const project of (await kv.get<SiteProject[]>('siteProjects')) ?? []) {
        const site = await kv.get<Site>(`sites.${project.id}`)
        await lists('installed-systems', (site?.systems ?? []).map((s) => s.id))
        await lists('systems', uniqueIds((site?.systems ?? []).map((s) => s.system?.id)))
        siteImages.push(...(site?.systems ?? []).flatMap((s) => (s.equipment ?? []).map((e) => e.article?.image_url)))
      }
    }
    // Fiches techniques des articles
    for (const key of await kv.keys('articleDocs.')) docs.push(...((await kv.get<{ documents: Document[] }>(key))?.documents ?? []))
    // Les plus récents d'abord : ce sont eux qui restent si la place manque
    docs.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
    for (const doc of docs) steps.push({ label: 'Documents', run: () => prefetchDocument(doc) })

    const images = [
      ...projects.items.map((p) => p.photo_url),
      ...fleet.items.map((v) => v.photo_url),
      ...(useStockStore().allowed() ? useStockStore().items.map((a) => a.image_url) : []),
      ...siteImages,
    ].filter((u, i, all): u is string => !!u && all.indexOf(u) === i)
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
    const runAll = async (steps: Step[], pace: number | 'calls' = 0) => {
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
        const pause = pace === 'calls' ? paceFor(step.calls ?? 1) : pace
        if (pause) await wait(pause)
        done++
        if (done % 20 === 0) await kv.set(SEEN_KEY, { ...seen })
      }
    }
    try {
      await runAll(listSteps())
      if (force || !settings.value.wifiOnly || (await onWifi())) {
        await runAll(await detailSteps(seen, force), 'calls')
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
