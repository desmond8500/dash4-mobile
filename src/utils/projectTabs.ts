/**
 * Onglets de la fiche projet sur le téléphone : informations, notes, documents et commentaires toujours, puis les
 * modules que le compte peut voir (rapports, tâches, devis, factures), chacun avec son nombre d'éléments.
 */
export type ProjectTab = 'info' | 'notes' | 'journals' | 'tasks' | 'quotes' | 'invoices' | 'documents' | 'comments'

export interface ProjectTabEntry {
  value: ProjectTab
  label: string
  count: number | null
}

const ORDER: ProjectTab[] = ['info', 'notes', 'journals', 'tasks', 'quotes', 'invoices', 'documents', 'comments']
const OPTIONAL: ProjectTab[] = ['journals', 'tasks', 'quotes', 'invoices']

export const PROJECT_TAB_LABELS: Record<ProjectTab, string> = {
  info: 'Infos',
  notes: 'Notes',
  journals: 'Rapports',
  tasks: 'Tâches',
  quotes: 'Devis',
  invoices: 'Factures',
  documents: 'Documents',
  comments: 'Commentaires',
}

/** Dans l'adresse : `?onglet=rapports`. */
export const PROJECT_TAB_SLUGS: Record<ProjectTab, string> = {
  info: 'infos',
  notes: 'notes',
  journals: 'rapports',
  tasks: 'taches',
  quotes: 'devis',
  invoices: 'factures',
  documents: 'documents',
  comments: 'commentaires',
}

export function projectTabs(
  access: Partial<Record<'journals' | 'tasks' | 'quotes' | 'invoices', boolean>>,
  counts: Partial<Record<ProjectTab, number | null>>,
): ProjectTabEntry[] {
  return ORDER.filter((tab) => !OPTIONAL.includes(tab) || access[tab as keyof typeof access]).map((tab) => ({
    value: tab,
    label: PROJECT_TAB_LABELS[tab],
    count: tab === 'info' ? null : (counts[tab] ?? null),
  }))
}

export function projectTabFromSlug(slug: unknown, tabs: ProjectTabEntry[]): ProjectTab {
  const found = ORDER.find((t) => PROJECT_TAB_SLUGS[t] === slug)
  return found && tabs.some((t) => t.value === found) ? found : 'info'
}

/** Actions rapides de la fiche projet, dans l'ordre d'usage sur le terrain. */
export type ProjectAction = 'route' | 'journal' | 'task' | 'equipment' | 'site' | 'note'

export function projectActions(can: {
  route: boolean
  journal: boolean
  task: boolean
  equipment: boolean
  site: boolean
  note: boolean
}): ProjectAction[] {
  const order: ProjectAction[] = ['route', 'journal', 'task', 'equipment', 'site', 'note']
  return order.filter((a) => can[a])
}

/** Création proposée par le bouton « + » : directe dans les onglets Rapports et Tâches, au choix ailleurs. */
export function directCreate(tab: ProjectTab, actions: ProjectAction[]): ProjectAction | null {
  if (tab === 'journals' && actions.includes('journal')) return 'journal'
  if (tab === 'tasks' && actions.includes('task')) return 'task'
  if (tab === 'notes' && actions.includes('note')) return 'note'
  return null
}
