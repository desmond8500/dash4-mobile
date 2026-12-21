import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { ApiError, OPEN_TASK_STATUSES, type Task, type TaskStatus } from '@dash4/shared'
import { api } from '@/services/api'
import { kv, onWipe } from '@/offline/db'
import { mergeChanges, pendingCreations, plain } from '@/offline/collection'
import { withPending, type PhoneSubtask } from '@/utils/tasks'
import { useAuthStore } from './auth'
import { useSyncStore } from './sync'

const ITEMS_KEY = 'tasks.items'
const SYNCED_AT_KEY = 'tasks.syncedAt'

export const TASK_PERMISSIONS = ['tasks.view', 'tasks.view.own']

/**
 * Tâches sur le téléphone : celles que le compte peut voir (pour un technicien, celles qui lui
 * sont affectées). Hors ligne : statut, sous-tâches (cocher, ajouter, renommer, supprimer) et notes passent par la file d'attente,
 * et l'écran montre tout de suite le résultat.
 */
export const useTasksStore = defineStore('tasks', () => {
  const auth = useAuthStore()
  const sync = useSyncStore()

  const items = ref<Task[]>([])
  const syncedAt = ref<string | null>(null)
  const loaded = ref(false)
  const syncing = ref(false)

  const allowed = () => auth.canAny(TASK_PERMISSIONS)
  /** Avec les changements pas encore envoyés. */
  const all = computed(() => items.value.filter((t) => !t.deleted_at).map((t) => withPending(t, sync.pending)))
  const mine = computed(() => all.value.filter((t) => t.assignees?.some((a) => a.id === auth.user?.id)))
  const open = computed(() => all.value.filter((t) => OPEN_TASK_STATUSES.includes(t.status.value)))
  const openMineCount = computed(() => mine.value.filter((t) => OPEN_TASK_STATUSES.includes(t.status.value)).length)

  async function load(): Promise<void> {
    if (loaded.value || !allowed()) return
    const [stored, at] = await Promise.all([kv.get<Task[]>(ITEMS_KEY), kv.get<string>(SYNCED_AT_KEY)])
    items.value = stored ?? []
    syncedAt.value = at ?? null
    loaded.value = true
  }

  async function refresh(): Promise<void> {
    if (!allowed() || syncing.value) return
    await load()
    syncing.value = true
    try {
      const since = syncedAt.value
      const result = await api.syncAll((f) => api.tasks.list(f), since)
      items.value = mergeChanges(since ? items.value : [], result.items)
      syncedAt.value = result.serverTime
      await Promise.all([kv.set(ITEMS_KEY, plain(items.value)), kv.set(SYNCED_AT_KEY, syncedAt.value)])
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 0)) throw e
    } finally {
      syncing.value = false
    }
  }

  const find = (id: number) => all.value.find((t) => t.id === id)

  async function setStatus(task: Task, status: TaskStatus): Promise<void> {
    await sync.enqueue({ type: 'task', label: `Tâche « ${task.title} » : ${status === 'done' ? 'terminée' : status === 'in_progress' ? 'en cours' : status === 'blocked' ? 'bloquée' : 'rouverte'}`, method: 'PATCH', path: `tasks/${task.id}`, payload: { status } })
  }

  /** Créneau et échéance, même sans réseau (remplace un changement de dates pas encore envoyé). */
  async function setDates(task: Task, payload: Record<string, string | null>): Promise<void> {
    if (!Object.keys(payload).length) return
    const dateKeys = ['starts_at', 'ends_at', 'due_date']
    let merged = payload
    for (const old of sync.pending) {
      if (old.method === 'PATCH' && old.path === `tasks/${task.id}` && !old.lastError && Object.keys(old.payload).every((k) => dateKeys.includes(k))) {
        merged = { ...(old.payload as Record<string, string | null>), ...merged }
        await sync.discard(old.id)
      }
    }
    await sync.enqueue({ type: 'task_dates', label: `Dates de la tâche « ${task.title} »`, method: 'PATCH', path: `tasks/${task.id}`, payload: merged })
  }

  async function toggleSubtask(task: Task, subtaskId: number, done: boolean): Promise<void> {
    const sub = task.subtasks.find((s) => s.id === subtaskId)
    await sync.enqueue({ type: 'subtask', label: `${done ? 'Fait' : 'À refaire'} : ${sub?.title ?? 'sous-tâche'}`, method: 'PATCH', path: `subtasks/${subtaskId}`, payload: { is_done: done } })
  }

  /** Nouvelle sous-tâche, même sans réseau (sans doublon grâce à `client_uuid`). */
  async function addSubtask(task: Task, title: string): Promise<void> {
    await sync.enqueue({ type: 'subtask_create', label: `Sous-tâche ajoutée à « ${task.title} » : ${title.slice(0, 60)}`, method: 'POST', path: `tasks/${task.id}/subtasks`, payload: { title } })
  }

  /** Renommer : une sous-tâche pas encore envoyée est simplement remplacée dans la file d'attente. */
  async function renameSubtask(task: Task, sub: PhoneSubtask, title: string): Promise<void> {
    if (sub.pendingId) {
      await sync.discard(sub.pendingId)
      return addSubtask(task, title)
    }
    await sync.enqueue({ type: 'subtask', label: `Sous-tâche renommée : ${title.slice(0, 60)}`, method: 'PATCH', path: `subtasks/${sub.id}`, payload: { title } })
  }

  /** Supprimer : une sous-tâche pas encore envoyée est retirée de la file d'attente. */
  async function removeSubtask(sub: PhoneSubtask): Promise<void> {
    if (sub.pendingId) return sync.discard(sub.pendingId)
    await sync.enqueue({ type: 'subtask_delete', label: `Sous-tâche supprimée : ${sub.title.slice(0, 60)}`, method: 'DELETE', path: `subtasks/${sub.id}`, payload: {} })
  }

  async function addNote(task: Task, body: string): Promise<void> {
    await sync.enqueue({ type: 'note', label: `Note sur « ${task.title} » : ${body.slice(0, 40)}`, method: 'POST', path: `tasks/${task.id}/notes`, payload: { body } })
  }

  /** Tâches créées sur le téléphone, pas encore reçues par l'API. */
  const pendingCreated = computed(() => pendingCreations(sync.pending, 'tasks'))

  /** Nouvelle tâche, envoyée par la file d'attente (sans doublon grâce à `client_uuid`). */
  async function create(payload: Record<string, unknown>): Promise<void> {
    await sync.enqueue({ type: 'task_create', label: `Nouvelle tâche : ${String(payload.title).slice(0, 60)}`, method: 'POST', path: 'tasks', payload })
  }

  function reset(): void {
    items.value = []
    syncedAt.value = null
    loaded.value = false
  }

  sync.onFlushed(() => void refresh().catch(() => undefined))
  onWipe(reset)

  return { items, all, mine, open, openMineCount, pendingCreated, syncedAt, loaded, syncing, allowed, load, refresh, find, setStatus, setDates, toggleSubtask, addSubtask, renameSubtask, removeSubtask, addNote, create, reset }
})
