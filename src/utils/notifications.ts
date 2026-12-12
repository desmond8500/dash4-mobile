import type { AppNotification, CommentableType } from '@dash4/shared'

/** Écran du téléphone pour chaque fiche commentée (seules celles qui existent sur le téléphone). */
const SUBJECT_ROUTES: Partial<Record<CommentableType, string>> = {
  tasks: 'task',
  journals: 'journal',
  projects: 'project',
  'client-requests': 'client-request',
  clients: 'client',
  quotes: 'quote',
  invoices: 'invoice',
  tools: 'tool',
}

/** Où mène une notification touchée sur le téléphone, ou null. */
export function notificationRoute(n: AppNotification): { name: string; params?: Record<string, number>; query?: Record<string, string> } | null {
  if (n.subject_type && n.subject_id) {
    if (n.subject_type === 'tech-shares') return { name: 'tech-space' }
    const name = SUBJECT_ROUTES[n.subject_type]
    return name ? { name, params: { id: n.subject_id } } : null
  }
  if (n.client_request_id) return { name: 'client-request', params: { id: n.client_request_id } }
  if (n.tech_share_id) return { name: 'tech-share', params: { id: n.tech_share_id } }
  if (n.tech_access_request_id) return { name: 'tech-space', query: { onglet: 'demandes' } }
  if (n.tool_id) return { name: 'tool', params: { id: n.tool_id } }
  if (n.task_id) return { name: 'task', params: { id: n.task_id } }
  if (n.kind === 'site.assigned' && n.project_id) return { name: 'site', params: { projectId: n.project_id } }
  return null
}

/** Filtres du centre de notifications. */
export type NotificationFilter = 'all' | 'unread' | 'mentions' | 'tasks' | 'requests' | 'other'

export const NOTIFICATION_FILTERS: { value: NotificationFilter; label: string }[] = [
  { value: 'all', label: 'Toutes' },
  { value: 'unread', label: 'Non lues' },
  { value: 'mentions', label: 'Mentions' },
  { value: 'tasks', label: 'Tâches' },
  { value: 'requests', label: 'Demandes' },
  { value: 'other', label: 'Autres' },
]

/** Famille d'une notification : mention (commentaire), tâche, demande client, ou autre. */
export function notificationFamily(n: AppNotification): 'mentions' | 'tasks' | 'requests' | 'other' {
  if (n.comment_id || n.kind.startsWith('comment')) return 'mentions'
  if (n.task_id || n.kind.startsWith('task')) return 'tasks'
  if (n.client_request_id || n.kind.startsWith('client_request')) return 'requests'
  return 'other'
}

/** La notification passe-t-elle le filtre choisi ? */
export function matchesNotificationFilter(n: AppNotification, filter: NotificationFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'unread') return !n.read_at
  return notificationFamily(n) === filter
}
