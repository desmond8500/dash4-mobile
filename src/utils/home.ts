import type { Article, Client, Contact, Project, Quote, Task } from '@dash4/shared'
import { add, barcodeOutline, bookOutline, businessOutline, constructOutline, keyOutline, mapOutline, personAddOutline, walletOutline } from 'ionicons/icons'

/** Accueil : recherche dans les données du téléphone (marche hors ligne) et actions rapides de terrain. */

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Chaque mot cherché se trouve dans l'un des textes (accents et majuscules ignorés). */
export function matches(query: string, ...texts: Array<string | number | null | undefined>): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return false
  const hay = fold(texts.filter((t) => t !== null && t !== undefined && t !== '').join(' '))
  return words.every((w) => hay.includes(w))
}

export interface SearchHit {
  key: string
  title: string
  subtitle: string
  route: { name: string; params?: Record<string, string | number> }
  /** Photo de l'article (résultats « Articles »). */
  image?: string | null
  /** Marge autour de la photo, en % (voir `imagePaddingStyle`). */
  imagePadding?: number
}

export interface SearchGroup {
  key: 'clients' | 'contacts' | 'projects' | 'quotes' | 'articles' | 'tasks'
  label: string
  hits: SearchHit[]
  /** Résultats en tout (seuls les premiers sont montrés). */
  total: number
}

export interface SearchData {
  clients?: Client[]
  contacts?: Contact[]
  projects?: Project[]
  quotes?: Quote[]
  articles?: Article[]
  tasks?: Task[]
}

/**
 * Recherche dans tout ce qui est gardé sur le téléphone (2 caractères au moins) : clients, contacts,
 * projets, devis, articles (référence, code-barres), tâches. Seuls les groupes avec des résultats sont renvoyés.
 */
export function homeSearch(query: string, data: SearchData, limit = 4): SearchGroup[] {
  if (fold(query).trim().length < 2) return []
  const group = <T>(key: SearchGroup['key'], label: string, list: T[] | undefined, texts: (x: T) => Array<string | number | null | undefined>, hit: (x: T) => SearchHit): SearchGroup | null => {
    const found = (list ?? []).filter((x) => matches(query, ...texts(x)))
    return found.length ? { key, label, hits: found.slice(0, limit).map(hit), total: found.length } : null
  }
  const clientName = (id: number | null) => (id ? data.clients?.find((c) => c.id === id)?.name : null) ?? ''
  return [
    group('clients', 'Clients', data.clients, (c) => [c.name, ...(c.phones ?? []).map((p) => p.number)], (c) => ({
      key: `client-${c.id}`, title: c.name, subtitle: (c.phones ?? [])[0]?.number ?? '', route: { name: 'client', params: { id: c.id } },
    })),
    group('contacts', 'Contacts', data.contacts, (c) => [c.full_name, c.email, c.phone, clientName(c.client_id)], (c) => ({
      key: `contact-${c.id}`, title: c.full_name, subtitle: [clientName(c.client_id), c.phone].filter(Boolean).join(' · '),
      route: c.client_id ? { name: 'client', params: { id: c.client_id } } : { name: 'clients' },
    })),
    group('projects', 'Projets', data.projects, (p) => [p.name, p.client?.name], (p) => ({
      key: `project-${p.id}`, title: p.name, subtitle: [p.client?.name, p.status.label].filter(Boolean).join(' · '), route: { name: 'project', params: { id: p.id } },
    })),
    group('quotes', 'Devis', data.quotes, (q) => [q.number, q.title, q.client?.name, q.project?.name], (q) => ({
      key: `quote-${q.id}`, title: `${q.number} — ${q.title}`, subtitle: [q.client?.name, q.status.label].filter(Boolean).join(' · '), route: { name: 'quote', params: { id: q.id } },
    })),
    group('articles', 'Articles', data.articles, (a) => [a.designation, a.reference, a.barcode], (a) => ({
      key: `article-${a.id}`, title: a.designation, subtitle: [a.reference, `${(a.quantity ?? 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${a.unit || 'u'} en stock`].filter(Boolean).join(' · '),
      route: { name: 'stock-article', params: { id: a.id } },
      image: a.image_url ?? null,
      imagePadding: a.image_padding,
    })),
    group('tasks', 'Tâches', data.tasks, (t) => [t.title, t.project?.name], (t) => ({
      key: `task-${t.id}`, title: t.title, subtitle: [t.project?.name, t.status.label].filter(Boolean).join(' · '), route: { name: 'task', params: { id: t.id } },
    })),
  ].filter((g): g is SearchGroup => g !== null)
}

export interface QuickAction {
  key: string
  label: string
  icon: string
  /** Route à ouvrir, ou `scan` pour le scanner d'articles. */
  route: { name: string } | 'scan'
  accountTypes: Array<'manager' | 'technician'>
  permissions: string[]
}

export const QUICK_ACTIONS: QuickAction[] = [
  { key: 'request', label: 'Noter une demande', icon: add, route: { name: 'client-request-new' }, accountTypes: ['manager', 'technician'], permissions: ['client_requests.create'] },
  { key: 'journal', label: 'Nouveau rapport', icon: bookOutline, route: { name: 'journal-new' }, accountTypes: ['manager', 'technician'], permissions: ['journals.create'] },
  { key: 'scan', label: 'Scanner un article', icon: barcodeOutline, route: 'scan', accountTypes: ['manager'], permissions: ['stock.view'] },
  { key: 'expense', label: 'Noter une dépense', icon: walletOutline, route: { name: 'expense-new' }, accountTypes: ['manager', 'technician'], permissions: ['accounting.create', 'accounting.create.own'] },
  { key: 'client', label: 'Nouveau client', icon: personAddOutline, route: { name: 'client-new' }, accountTypes: ['manager'], permissions: ['clients.create'] },
  { key: 'access', label: "Demander un accès", icon: keyOutline, route: { name: 'access-request-new' }, accountTypes: ['technician'], permissions: ['tech_access_requests.create'] },
  { key: 'clients', label: 'Clients', icon: businessOutline, route: { name: 'clients' }, accountTypes: ['manager'], permissions: ['clients.view', 'clients.view.own'] },
  { key: 'plans', label: 'Plans', icon: mapOutline, route: { name: 'plans' }, accountTypes: ['manager', 'technician'], permissions: ['sites.view', 'sites.view.own'] },
  { key: 'tools', label: 'Outillage', icon: constructOutline, route: { name: 'tools' }, accountTypes: ['manager', 'technician'], permissions: ['tools.view', 'tools.view.own'] },
]

/** Actions rapides du compte (au plus `max`, dans l'ordre d'importance). */
export function quickActions(accountType: 'manager' | 'technician', canAny: (p: string[]) => boolean, max = 6): QuickAction[] {
  return QUICK_ACTIONS.filter((a) => a.accountTypes.includes(accountType) && canAny(a.permissions)).slice(0, max)
}

/** Créations proposées par le bouton « + » doré de la barre du bas (sans le scan ni les raccourcis de rubrique). */
const CREATE_KEYS = ['request', 'journal', 'expense', 'client', 'access']
export function createActions(accountType: 'manager' | 'technician', canAny: (p: string[]) => boolean): QuickAction[] {
  return QUICK_ACTIONS.filter((a) => CREATE_KEYS.includes(a.key) && a.accountTypes.includes(accountType) && canAny(a.permissions))
}

// --- Accueil TYTO : chiffres et tâches mises en avant ---------------------------------------------

/** Évolution en % d'un mois sur l'autre (arrondie), ou null sans base de comparaison. */
export function trendPercent(current: number, previous: number): number | null {
  if (!previous) return null
  return Math.round(((current - previous) / previous) * 100)
}

interface PlannedTask {
  id: number
  status: { value: string }
  priority: { value: string }
  starts_at: string | null
  ends_at: string | null
  due_date: string | null
  is_overdue?: boolean
}

const OPEN_STATUSES = ['todo', 'in_progress', 'blocked']
const onDay = (t: PlannedTask, day: string) => !!t.starts_at && t.starts_at.slice(0, 10) <= day && (t.ends_at ?? t.starts_at).slice(0, 10) >= day

/** « Intervention du jour » : la tâche ouverte du jour en cours, sinon la prochaine à l'heure. */
export function todayIntervention<T extends PlannedTask>(tasks: T[], today: string): T | null {
  const rank = (t: T) => (t.status.value === 'in_progress' ? 0 : 1)
  return (
    tasks
      .filter((t) => OPEN_STATUSES.includes(t.status.value) && onDay(t, today))
      .sort((a, b) => rank(a) - rank(b) || (a.starts_at ?? '').localeCompare(b.starts_at ?? ''))[0] ?? null
  )
}

/** « Tâches à venir » : tâches ouvertes datées, de la plus proche à la plus lointaine (retards d'abord). */
export function upcomingTasks<T extends PlannedTask>(tasks: T[], exclude: number | null = null, max = 3): T[] {
  const when = (t: T) => t.starts_at ?? (t.due_date ? `${t.due_date}T99` : '')
  return tasks
    .filter((t) => t.id !== exclude && OPEN_STATUSES.includes(t.status.value) && when(t))
    .sort((a, b) => when(a).localeCompare(when(b)) || Number(b.priority.value === 'high') - Number(a.priority.value === 'high'))
    .slice(0, max)
}

/** Quand a lieu une tâche, en clair : « Aujourd'hui », « Demain », « En retard » ou « 15 janv. ». */
export function whenLabel(t: PlannedTask, today: string): string {
  const day = (t.starts_at ?? t.due_date ?? '').slice(0, 10)
  if (!day) return ''
  if (onDay(t, today) || day === today) return "Aujourd'hui"
  if (t.is_overdue || day < today) return 'En retard'
  const d = new Date(`${today}T00:00:00`)
  d.setDate(d.getDate() + 1)
  const tomorrow = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  if (day === tomorrow) return 'Demain'
  return new Date(`${day}T00:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}
