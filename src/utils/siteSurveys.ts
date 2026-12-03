import type { SiteSurvey } from '@dash4/shared'
import type { OutboxItem } from '@/offline/outbox'

/** Chemin d'API d'une visite (création ou remplacement par `PUT`, suppression par `DELETE`). */
export function surveyPath(uuid: string): string {
  return `site-surveys/${uuid}`
}

/** Actions encore dans la file d'attente pour cette visite (carte, suppression, devis). */
export function pendingForSurvey(pending: OutboxItem[], uuid: string): OutboxItem[] {
  const path = surveyPath(uuid)
  return pending.filter((item) => item.path === path || item.path === `${path}/quote`)
}

/**
 * Visites affichées : celles du serveur, remplacées par la version modifiée sur le téléphone, sans celles dont la
 * suppression attend d'être envoyée ; les visites jamais envoyées en tête, puis les plus récentes.
 */
export function displaySurveys(items: SiteSurvey[], drafts: Record<string, SiteSurvey>, pending: OutboxItem[]): SiteSurvey[] {
  const deleted = new Set(pending.filter((p) => p.method === 'DELETE' && p.path.startsWith('site-surveys/')).map((p) => p.path.slice('site-surveys/'.length)))
  const byUuid = new Map(items.map((s) => [s.uuid, s]))
  const fresh: SiteSurvey[] = []
  for (const [uuid, draft] of Object.entries(drafts)) {
    if (byUuid.has(uuid)) byUuid.set(uuid, draft)
    else fresh.push(draft)
  }
  const sorted = [...byUuid.values()].sort((a, b) => (b.updated_at ?? '').localeCompare(a.updated_at ?? '') || b.id - a.id)
  return [...fresh, ...sorted].filter((s) => !deleted.has(s.uuid))
}

/** Client affiché : fiche client, sinon le prospect saisi sur place. */
export function surveyClientLabel(survey: SiteSurvey): string {
  return survey.client?.name ?? survey.prospect.name ?? survey.prospect.contact_name ?? 'Client à renseigner'
}
