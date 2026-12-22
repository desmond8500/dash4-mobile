import { PROJECT_STATUS_LABELS, type Project, type ProjectStatus } from '@dash4/shared'
import type { OutboxItem } from '@/offline/outbox'

export function projectStatusColor(status: ProjectStatus): string {
  switch (status) {
    case 'in_progress':
      return 'primary'
    case 'on_hold':
      return 'warning'
    case 'completed':
      return 'success'
    case 'cancelled':
      return 'danger'
    default:
      return 'medium'
  }
}

/** « 01/12/2026 » à partir de « 2026-12-01 ». */
export function formatDate(iso: string | null): string {
  if (!iso) return ''
  const [y, m, d] = iso.slice(0, 10).split('-')
  return d && m && y ? `${d}/${m}/${y}` : ''
}

export function periodLabel(start: string | null, end: string | null): string {
  if (start && end) return `du ${formatDate(start)} au ${formatDate(end)}`
  if (start) return `à partir du ${formatDate(start)}`
  if (end) return `jusqu'au ${formatDate(end)}`
  return ''
}

/** Itinéraire vers le chantier : GPS en priorité, sinon l'adresse. */
export function directionsUrl(lat: number | null, lng: number | null, address: string | null): string | null {
  if (lat !== null && lng !== null) return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
  if (address) return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`
  return null
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`
  return `${(bytes / (1024 * 1024)).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`
}

export interface ProjectLocation {
  address: string | null
  latitude: number | null
  longitude: number | null
}

/** Position du téléphone arrondie (7 décimales, environ 1 cm), prête pour `PATCH projects/{id}`. */
export function roundCoordinate(value: number): number {
  return Math.round(value * 1e7) / 1e7
}

/** Projet tel qu'il sera une fois sa localisation en attente envoyée (dernière modification gagnante). */
export function withPendingLocation(project: Project, pending: Array<Pick<OutboxItem, 'method' | 'path' | 'payload'>>): Project {
  let result = project
  for (const item of pending) {
    if (item.method !== 'PATCH' || item.path !== `projects/${project.id}`) continue
    const p = item.payload
    result = {
      ...result,
      ...('address' in p ? { address: (p.address as string | null) ?? null } : {}),
      ...('latitude' in p ? { latitude: (p.latitude as number | null) ?? null } : {}),
      ...('longitude' in p ? { longitude: (p.longitude as number | null) ?? null } : {}),
    }
  }
  return result
}

/** Lien vers la carte (OpenStreetMap) pour vérifier un point. */
export function mapUrl(lat: number | null, lng: number | null): string | null {
  return lat !== null && lng !== null ? `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}` : null
}

/** Projet tel qu'il sera une fois son changement de statut en attente envoyé (dernier choix gagnant). */
export function withPendingStatus(project: Project, pending: Array<Pick<OutboxItem, 'method' | 'path' | 'payload'>>): Project {
  let result = project
  for (const item of pending) {
    if (item.method !== 'PATCH' || item.path !== `projects/${project.id}` || !('status' in item.payload)) continue
    const value = item.payload.status as ProjectStatus
    result = { ...result, status: { value, label: PROJECT_STATUS_LABELS[value] ?? value } }
  }
  return result
}

/**
 * Sous-projet : projet parent et « documents au nom du client » pas encore envoyés. `projects` sert à
 * retrouver le nom et le client du nouveau parent.
 */
export function withPendingParent(project: Project, pending: Array<Pick<OutboxItem, 'method' | 'path' | 'payload'>>, projects: Project[] = []): Project {
  let result = project
  for (const item of pending) {
    if (item.method !== 'PATCH' || item.path !== `projects/${project.id}`) continue
    if ('parent_id' in item.payload) {
      const parentId = (item.payload.parent_id as number | null) ?? null
      const parent = parentId ? projects.find((p) => p.id === parentId) : null
      result = {
        ...result,
        parent_id: parentId,
        parent: parent ? { id: parent.id, name: parent.name, client: parent.client ?? null } : parentId && result.parent?.id === parentId ? result.parent : null,
      }
    }
    if ('client_branding' in item.payload) result = { ...result, client_branding: !!item.payload.client_branding }
  }
  return result
}

/** Sous-projets d'un projet, triés par nom. */
export function subProjects<T extends Pick<Project, 'parent_id' | 'name'>>(projects: T[], parentId: number): T[] {
  return projects.filter((p) => p.parent_id === parentId).sort((a, b) => a.name.localeCompare(b.name, 'fr'))
}

/** Projet sans sa photo principale quand son retrait attend l'envoi. */
export function withPendingPhotoRemoval(project: Project, pending: Array<Pick<OutboxItem, 'method' | 'path'>>): Project {
  return pending.some((i) => i.method === 'DELETE' && i.path === `projects/${project.id}/photo`) ? { ...project, photo_url: null } : project
}

/**
 * Liste des projets : chaque projet principal suivi de ses sous-projets. Un sous-projet dont le parent
 * n'est pas dans la liste (autre onglet, autre statut) reste à sa place, seul. `nested: false` (recherche) :
 * liste à plat.
 */
export function nestProjects<T extends Pick<Project, 'id' | 'parent_id'>>(list: T[], nested = true): Array<{ project: T; children: T[] }> {
  if (!nested) return list.map((project) => ({ project, children: [] }))
  const ids = new Set(list.map((p) => p.id))
  const childrenOf = new Map<number, T[]>()
  for (const p of list) {
    if (p.parent_id != null && ids.has(p.parent_id)) childrenOf.set(p.parent_id, [...(childrenOf.get(p.parent_id) ?? []), p])
  }
  return list
    .filter((p) => p.parent_id == null || !ids.has(p.parent_id))
    .map((project) => ({ project, children: childrenOf.get(project.id) ?? [] }))
}
