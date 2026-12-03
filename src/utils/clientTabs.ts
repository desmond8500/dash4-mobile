/**
 * Onglets de la fiche client sur le téléphone : informations et contacts toujours, puis les modules que le compte
 * peut voir, chacun avec son nombre d'éléments.
 */
export type ClientTab = 'info' | 'contacts' | 'projects' | 'quotes' | 'invoices' | 'requests' | 'surveys'

export interface ClientTabEntry {
  value: ClientTab
  label: string
  count: number | null
}

const LABELS: Record<ClientTab, string> = {
  info: 'Infos',
  contacts: 'Contacts',
  projects: 'Projets',
  quotes: 'Devis',
  invoices: 'Factures',
  requests: 'Demandes',
  surveys: 'Visites',
}

export function clientTabs(
  access: Partial<Record<Exclude<ClientTab, 'info' | 'contacts'>, boolean>>,
  counts: Partial<Record<ClientTab, number>>,
): ClientTabEntry[] {
  const order: ClientTab[] = ['info', 'contacts', 'projects', 'quotes', 'invoices', 'requests', 'surveys']
  return order
    .filter((tab) => tab === 'info' || tab === 'contacts' || access[tab])
    .map((tab) => ({ value: tab, label: LABELS[tab], count: tab === 'info' ? null : (counts[tab] ?? 0) }))
}

/** Onglet demandé dans l'adresse (`?onglet=devis`), s'il existe pour ce compte ; sinon les informations. */
export const TAB_SLUGS: Record<ClientTab, string> = {
  info: 'infos',
  contacts: 'contacts',
  projects: 'projets',
  quotes: 'devis',
  invoices: 'factures',
  requests: 'demandes',
  surveys: 'visites',
}

export function tabFromSlug(slug: unknown, tabs: ClientTabEntry[]): ClientTab {
  const found = (Object.keys(TAB_SLUGS) as ClientTab[]).find((t) => TAB_SLUGS[t] === slug)
  return found && tabs.some((t) => t.value === found) ? found : 'info'
}
