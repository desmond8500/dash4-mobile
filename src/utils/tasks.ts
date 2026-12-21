import type { Subtask, Task, TaskStatus } from '@dash4/shared'
import type { OutboxItem } from '@/offline/outbox'

export function taskColor(status: TaskStatus): string {
  switch (status) {
    case 'in_progress':
      return 'warning'
    case 'blocked':
      return 'danger'
    case 'done':
      return 'success'
    case 'cancelled':
      return 'dark'
    default:
      return 'medium'
  }
}

/** Sous-tâche affichée sur le téléphone ; `pendingId` : ajoutée hors ligne, pas encore reçue par l'API. */
export type PhoneSubtask = Subtask & { pendingId?: string }

/**
 * Tâche telle qu'elle sera une fois les changements en attente envoyés (statut, sous-tâches
 * ajoutées, cochées, renommées ou supprimées), pour que l'écran suive ce que le technicien a fait
 * même sans réseau. Une sous-tâche pas encore envoyée a un `id` négatif et son `pendingId`.
 */
export function withPending(task: Task, pending: Array<Pick<OutboxItem, 'method' | 'path' | 'payload'> & { id?: string }>): Task {
  let result = task
  let subtasks: PhoneSubtask[] | null = null
  const subs = (): PhoneSubtask[] => (subtasks ??= [...result.subtasks])
  for (const item of pending) {
    if (item.method === 'POST' && item.path === `tasks/${task.id}/subtasks` && typeof item.payload.title === 'string') {
      const list = subs()
      const added: PhoneSubtask = { id: -(list.filter((s) => s.id < 0).length + 1), position: Math.max(-1, ...list.map((s) => s.position)) + 1, title: item.payload.title, is_done: false, pendingId: item.id }
      list.push(added)
      continue
    }
    const sub = item.path.match(/^subtasks\/(\d+)$/)
    if (sub && result.subtasks.some((s) => s.id === Number(sub[1]))) {
      const id = Number(sub[1])
      if (item.method === 'DELETE') subtasks = subs().filter((s) => s.id !== id)
      else if (item.method === 'PATCH') {
        const patch: Partial<Subtask> = {}
        if (typeof item.payload.is_done === 'boolean') patch.is_done = item.payload.is_done
        if (typeof item.payload.title === 'string') patch.title = item.payload.title
        subtasks = subs().map((s) => (s.id === id ? { ...s, ...patch } : s))
      }
      continue
    }
    if (item.method !== 'PATCH') continue
    if (item.path === `tasks/${task.id}` && typeof item.payload.status === 'string') {
      result = { ...result, status: { value: item.payload.status as TaskStatus, label: STATUS_LABELS[item.payload.status as TaskStatus] } }
    }
    if (item.path === `tasks/${task.id}`) {
      for (const key of DATE_KEYS) {
        if (key in item.payload) result = { ...result, [key]: (item.payload[key] as string | null) ?? null }
      }
    }
  }
  if (subtasks) {
    const list: PhoneSubtask[] = subtasks
    result = { ...result, subtasks: list, subtasks_done: list.filter((s) => s.is_done).length, subtasks_count: list.length }
  }
  if (result !== task && result.due_date !== task.due_date) {
    result = { ...result, is_overdue: !!result.due_date && result.due_date < isoDay(new Date()) && !['done', 'cancelled'].includes(result.status.value) }
  }
  return result
}

const DATE_KEYS = ['starts_at', 'ends_at', 'due_date'] as const

export interface TaskDatesForm {
  /** « AAAA-MM-JJTHH:MM » (champ date et heure), vide : pas de créneau. */
  starts: string
  ends: string
  /** « AAAA-MM-JJ », vide : pas d'échéance. */
  due: string
}

/** Champs du formulaire à partir de la tâche (heures sans les secondes). */
export function taskDatesForm(task: Pick<Task, 'starts_at' | 'ends_at' | 'due_date'>): TaskDatesForm {
  return { starts: task.starts_at?.slice(0, 16) ?? '', ends: task.ends_at?.slice(0, 16) ?? '', due: task.due_date?.slice(0, 10) ?? '' }
}

/** Erreur du formulaire des dates, ou null. */
export function taskDatesError(form: TaskDatesForm): string | null {
  if (form.ends && !form.starts) return 'Indiquez aussi le début.'
  if (form.starts && form.ends && form.ends < form.starts) return 'La fin doit être après le début.'
  return null
}

/** Corps de `PATCH tasks/{id}` : seulement les dates qui changent (heure locale, comme l'API). */
export function taskDatesPayload(task: Pick<Task, 'starts_at' | 'ends_at' | 'due_date'>, form: TaskDatesForm): Record<string, string | null> {
  const toApi = (v: string) => (v ? `${v.slice(0, 16)}:00` : null)
  const next = { starts_at: toApi(form.starts), ends_at: toApi(form.ends), due_date: form.due || null }
  const before = { starts_at: toApi(task.starts_at?.slice(0, 16) ?? ''), ends_at: toApi(task.ends_at?.slice(0, 16) ?? ''), due_date: task.due_date?.slice(0, 10) || null }
  return Object.fromEntries(DATE_KEYS.filter((k) => next[k] !== before[k]).map((k) => [k, next[k]]))
}

const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'À faire',
  in_progress: 'En cours',
  blocked: 'Bloquée',
  done: 'Terminée',
  cancelled: 'Annulée',
}

const pad = (n: number) => String(n).padStart(2, '0')
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Planifiée ce jour-là (créneau sur plusieurs jours compris). */
export function isOnDay(task: Pick<Task, 'starts_at' | 'ends_at'>, day: string): boolean {
  if (!task.starts_at) return false
  return task.starts_at.slice(0, 10) <= day && day <= (task.ends_at ?? task.starts_at).slice(0, 10)
}

/** Les 7 jours à partir d'aujourd'hui. */
export function nextDays(from: Date, count = 7): string[] {
  return Array.from({ length: count }, (_, i) => isoDay(new Date(from.getFullYear(), from.getMonth(), from.getDate() + i)))
}

/** « 08:30 – 12:00 » pour ce jour-là. */
export function hours(task: Pick<Task, 'starts_at' | 'ends_at'>, day: string): string {
  if (!task.starts_at) return ''
  const start = task.starts_at.startsWith(day) ? task.starts_at.slice(11, 16) : null
  const end = task.ends_at?.startsWith(day) ? task.ends_at.slice(11, 16) : null
  if (start && end) return `${start} – ${end}`
  if (start) return start === '00:00' ? '' : `Dès ${start}`
  if (end) return `Jusqu'à ${end}`
  return 'Toute la journée'
}

/** Ordre d'affichage : en cours, puis par heure, puis urgentes. */
export function sortForDay(tasks: Task[]): Task[] {
  const rank = (t: Task) => (t.status.value === 'in_progress' ? 0 : t.status.value === 'done' || t.status.value === 'cancelled' ? 2 : 1)
  return [...tasks].sort((a, b) => rank(a) - rank(b) || (a.starts_at ?? '').localeCompare(b.starts_at ?? '') || Number(b.priority.value === 'high') - Number(a.priority.value === 'high'))
}

export type TaskSort = 'time' | 'priority'
export interface TaskGroup {
  key: string
  label: string
  /** Jour du groupe (pour les heures affichées), s'il y en a un. */
  day: string | null
  tasks: Task[]
}

const OPEN: TaskStatus[] = ['todo', 'in_progress', 'blocked']

/** Jour de référence d'une tâche : son début, sinon son échéance. */
function refDay(task: Task, today: string): string | null {
  if (isOnDay(task, today)) return today
  return task.starts_at?.slice(0, 10) ?? task.due_date ?? null
}

/**
 * Tâches groupées comme dans l'écran « Tâches » : En retard, Aujourd'hui, Demain, les jours de la semaine,
 * Plus tard, Sans date, puis Terminées (si demandé). Triées par heure ou par priorité (urgentes d'abord).
 */
export function groupTasks(tasks: Task[], today: string, options: { sort?: TaskSort; showDone?: boolean } = {}): TaskGroup[] {
  const days = nextDays(new Date(`${today}T00:00:00`))
  const tomorrow = days[1]!
  const groups = new Map<string, TaskGroup>()
  const add = (key: string, label: string, day: string | null, task: Task) => {
    if (!groups.has(key)) groups.set(key, { key, label, day, tasks: [] })
    groups.get(key)!.tasks.push(task)
  }

  for (const task of tasks) {
    if (!OPEN.includes(task.status.value)) continue
    const day = refDay(task, today)
    if (day === today) add('today', "Aujourd'hui", today, task)
    else if (task.is_overdue || (day && day < today)) add('late', 'En retard', null, task)
    else if (!day) add('undated', 'Sans date', null, task)
    else if (day === tomorrow) add('tomorrow', 'Demain', tomorrow, task)
    else if (days.includes(day)) add(day, dayName(day), day, task)
    else add('later', 'Plus tard', null, task)
  }
  if (options.showDone) {
    const done = tasks.filter((t) => t.status.value === 'done').sort((a, b) => (b.updated_at ?? '').localeCompare(a.updated_at ?? '')).slice(0, 30)
    for (const task of done) add('done', 'Terminées', null, task)
  }

  const order = ['late', 'today', 'tomorrow', ...days.slice(2), 'later', 'undated', 'done']
  const byPriority = (t: Task) => (t.priority.value === 'high' ? 0 : t.priority.value === 'low' ? 2 : 1)
  const when = (t: Task) => t.starts_at ?? (t.due_date ? `${t.due_date}T99` : '9999')
  return order
    .map((key) => groups.get(key))
    .filter((g): g is TaskGroup => !!g)
    .map((g) => ({
      ...g,
      tasks: g.key === 'done' ? g.tasks : [...g.tasks].sort((a, b) =>
        options.sort === 'priority'
          ? byPriority(a) - byPriority(b) || when(a).localeCompare(when(b))
          : when(a).localeCompare(when(b)) || byPriority(a) - byPriority(b),
      ),
    }))
}

function dayName(day: string): string {
  const label = new Date(`${day}T00:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

/**
 * Pastille d'une tâche (à droite de la carte) : heure du jour, sinon date ou échéance ;
 * rouge en retard ou urgente, jaune en cours ou bloquée, vert sinon, grise terminée.
 */
export function taskPill(task: Task, groupDay: string | null, today: string): { text: string; tone: 'danger' | 'warning' | 'success' | 'medium' } | null {
  const short = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
  const text =
    (groupDay && hours(task, groupDay)) ||
    (task.starts_at && task.starts_at.slice(0, 10) !== groupDay ? short(task.starts_at.slice(0, 10)) : '') ||
    (task.due_date ? `Échéance ${short(task.due_date)}` : '')
  const tone =
    task.status.value === 'done' ? 'medium'
    : task.is_overdue || task.priority.value === 'high' || (refDay(task, today) ?? today) < today ? 'danger'
    : task.status.value === 'in_progress' || task.status.value === 'blocked' ? 'warning'
    : 'success'
  if (!text) return task.priority.value === 'high' && task.status.value !== 'done' ? { text: 'Urgente', tone } : null
  return { text, tone }
}

export interface TaskForm {
  title: string
  description: string
  priority: 'low' | 'normal' | 'high'
  projectId: number | null
  dueDate: string
  location: string
  assigneeIds: number[]
  /** Une sous-tâche par ligne. */
  subtasks: string
}

export function emptyTaskForm(projectId: number | null = null): TaskForm {
  return { title: '', description: '', priority: 'normal', projectId, dueDate: '', location: '', assigneeIds: [], subtasks: '' }
}

/**
 * Charge utile de `POST tasks` (envoyée par la file d'attente). Les personnes affectées ne partent qu'avec le droit
 * `tasks.assign` : sans lui, l'API refuserait la tâche entière.
 */
export function buildTaskPayload(form: TaskForm, canAssign: boolean): Record<string, unknown> {
  const subtasks = form.subtasks.split('\n').map((s) => s.replace(/^\s*(?:[-*•]|\d+[.)])?\s*(?:\[[ xX]?\]\s*)?/, '').trim()).filter(Boolean)
  return {
    title: form.title.trim(),
    description: form.description.trim() || null,
    priority: form.priority,
    project_id: form.projectId,
    due_date: form.dueDate || null,
    location: form.location.trim() || null,
    ...(canAssign && form.assigneeIds.length ? { assignee_ids: [...new Set(form.assigneeIds)] } : {}),
    ...(subtasks.length ? { subtasks } : {}),
  }
}
