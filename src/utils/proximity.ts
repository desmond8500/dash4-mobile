import { proximityMessage, type NearbyPlace } from '@dash4/shared'
import type { LocalNotice } from '@/services/geo'

export interface RouteAccess {
  accountType: 'manager' | 'technician'
  canAny: (permissions: string[]) => boolean
}

/**
 * Écran ouvert par la notification d'un lieu : une seule tâche → la tâche ; sinon la fiche projet
 * (gestionnaire qui la voit) ou la liste des tâches ; un fournisseur → sa fiche.
 */
export function placeRoute(place: Pick<NearbyPlace, 'type' | 'id' | 'items'>, access: RouteAccess): string {
  if (place.type === 'provider') return `/fournisseurs/${place.id}`
  const tasks = place.items.filter((i) => i.kind === 'task')
  if (tasks.length === 1) return `/taches/${tasks[0]!.id}`
  if (access.accountType === 'manager' && access.canAny(['projects.view', 'projects.view.own'])) return `/projets/${place.id}`
  return '/taches'
}

/** Identifiant de notification stable par lieu (une nouvelle remplace l'ancienne du même lieu). */
export function noticeId(place: Pick<NearbyPlace, 'type' | 'id'>): number {
  return (place.type === 'project' ? 100_000_000 : 200_000_000) + (place.id % 100_000_000)
}

export function noticeFor(place: NearbyPlace, distance: number, access: RouteAccess): LocalNotice {
  return { id: noticeId(place), ...proximityMessage(place, distance), route: placeRoute(place, access) }
}
