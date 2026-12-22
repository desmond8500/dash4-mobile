import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { ACTIVE_PROJECT_STATUSES, ApiError, PROJECT_STATUS_LABELS, type Project, type ProjectPayload, type ProjectStatus } from '@dash4/shared'
import { api } from '@/services/api'
import { kv, onWipe } from '@/offline/db'
import { mergeChanges, pendingCreations, plain } from '@/offline/collection'
import { subProjects, withPendingLocation, withPendingParent, withPendingPhotoRemoval, withPendingStatus, type ProjectLocation } from '@/utils/projects'
import { useAuthStore } from './auth'
import { useSyncStore } from './sync'

const ITEMS_KEY = 'projects.items'
const SYNCED_AT_KEY = 'projects.syncedAt'
const PHOTOS_KEY = 'projects.pendingPhotos'
const photoKey = (id: string) => `projects.photo.${id}`

/** Photo principale prise sur le téléphone, gardée en local jusqu'à son envoi (une par projet, la dernière). */
interface PendingPhoto {
  id: string
  projectId: number
}

export const PROJECT_PERMISSIONS = ['projects.view', 'projects.view.own']

/**
 * Projets sur le téléphone (bureau seulement pour l'instant ; le technicien verra
 * ceux de ses tâches). Notes et liens inclus pour la consultation hors ligne ;
 * les documents restent sur le serveur et s'ouvrent avec le réseau.
 */
export const useProjectsStore = defineStore('projects', () => {
  const auth = useAuthStore()
  const sync = useSyncStore()

  const items = ref<Project[]>([])
  const syncedAt = ref<string | null>(null)
  const loaded = ref(false)
  const syncing = ref(false)
  const error = ref<string | null>(null)
  const pendingPhotos = ref<PendingPhoto[]>([])

  const sorted = computed(() =>
    [...items.value].sort(
      (a, b) =>
        Number(b.is_favorite) - Number(a.is_favorite) ||
        (b.updated_at ?? '').localeCompare(a.updated_at ?? '') ||
        b.id - a.id,
    ),
  )
  const active = computed(() => sorted.value.filter((p) => ACTIVE_PROJECT_STATUSES.includes(p.status.value)))

  const allowed = () => auth.canAny(PROJECT_PERMISSIONS) && !auth.isTechnician

  async function load(): Promise<void> {
    if (loaded.value || !allowed()) return
    const [stored, at, photos] = await Promise.all([kv.get<Project[]>(ITEMS_KEY), kv.get<string>(SYNCED_AT_KEY), kv.get<PendingPhoto[]>(PHOTOS_KEY)])
    items.value = stored ?? []
    syncedAt.value = at ?? null
    pendingPhotos.value = photos ?? []
    loaded.value = true
  }

  async function refresh(): Promise<void> {
    if (!allowed() || syncing.value) return
    await load()
    syncing.value = true
    error.value = null
    try {
      const since = syncedAt.value
      const result = await api.syncAll((f) => api.projects.list({ ...f, include: 'notes,links' }), since)
      items.value = mergeChanges(since ? items.value : [], result.items)
      syncedAt.value = result.serverTime
      await Promise.all([kv.set(ITEMS_KEY, plain(items.value)), kv.set(SYNCED_AT_KEY, syncedAt.value)])
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 0)) {
        error.value = e instanceof Error ? e.message : 'Synchronisation impossible.'
      }
    } finally {
      syncing.value = false
    }
  }

  /** Projet, avec sa localisation, son statut et son projet parent pas encore envoyés. */
  function find(id: number): Project | undefined {
    const project = items.value.find((p) => p.id === id)
    if (!project) return undefined
    const result = withPendingParent(withPendingPhotoRemoval(withPendingStatus(withPendingLocation(project, sync.pending), sync.pending), sync.pending), sync.pending, items.value)
    return { ...result, children_count: childrenOf(id).length }
  }

  /** Sous-projets d'un projet (y compris les bascules pas encore envoyées). */
  function childrenOf(parentId: number): Project[] {
    return subProjects(items.value.map((p) => withPendingParent(p, sync.pending, items.value)), parentId)
  }

  /**
   * Projet parent (null : redevient un projet principal) et documents au nom du client du parent,
   * envoyés par la file d'attente (le dernier choix remplace les précédents pas encore envoyés).
   */
  async function setParent(project: Project, parentId: number | null, clientBranding: boolean): Promise<void> {
    for (const old of sync.pending) {
      if (old.method === 'PATCH' && old.path === `projects/${project.id}` && !old.lastError && Object.keys(old.payload).every((k) => ['parent_id', 'client_branding'].includes(k))) {
        await sync.discard(old.id)
      }
    }
    const parent = parentId ? items.value.find((p) => p.id === parentId) : null
    await sync.enqueue({
      type: 'project_parent',
      label: parent ? `Projet ${project.name} : sous-projet de ${parent.name}` : `Projet ${project.name} : projet principal`,
      method: 'PATCH',
      path: `projects/${project.id}`,
      payload: { parent_id: parentId, client_branding: parentId ? clientBranding : false },
    })
  }

  /**
   * Photo principale du chantier prise sur le téléphone : gardée en local et envoyée dès que le réseau est là
   * (elle remplace une photo ou un retrait pas encore envoyés).
   */
  async function setPhoto(project: Project, photo: Blob): Promise<void> {
    await dropPendingPhoto(project.id)
    for (const old of sync.pending) {
      if (old.method === 'DELETE' && old.path === `projects/${project.id}/photo` && !old.lastError) await sync.discard(old.id)
    }
    const id = globalThis.crypto.randomUUID()
    await kv.set(photoKey(id), photo)
    pendingPhotos.value = [...pendingPhotos.value, { id, projectId: project.id }]
    await kv.set(PHOTOS_KEY, plain(pendingPhotos.value))
    await uploadPhotos().catch(() => undefined)
  }

  /** Retrait de la photo principale, par la file d'attente (annule une photo pas encore envoyée). */
  async function removePhoto(project: Project): Promise<void> {
    await dropPendingPhoto(project.id)
    if (!project.photo_url) return
    await sync.enqueue({ type: 'project_photo', label: `Photo du projet ${project.name} retirée`, method: 'DELETE', path: `projects/${project.id}/photo`, payload: {} })
  }

  /** Photo en attente d'envoi pour ce projet (à afficher en attendant), ou null. */
  async function pendingPhoto(projectId: number): Promise<Blob | null> {
    const p = pendingPhotos.value.find((x) => x.projectId === projectId)
    return p ? ((await kv.get<Blob>(photoKey(p.id))) ?? null) : null
  }

  async function dropPendingPhoto(projectId: number): Promise<void> {
    for (const p of pendingPhotos.value.filter((x) => x.projectId === projectId)) await kv.delete(photoKey(p.id))
    pendingPhotos.value = pendingPhotos.value.filter((x) => x.projectId !== projectId)
    await kv.set(PHOTOS_KEY, plain(pendingPhotos.value))
  }

  async function uploadPhotos(): Promise<void> {
    if (!sync.online) return
    for (const p of [...pendingPhotos.value]) {
      const blob = await kv.get<Blob>(photoKey(p.id))
      if (blob) {
        try {
          const updated = await api.photos.upload('projects', p.projectId, blob, 'projet.jpg')
          items.value = items.value.map((x) => (x.id === updated.id ? { ...x, photo_url: updated.photo_url } : x))
          await kv.set(ITEMS_KEY, plain(items.value))
        } catch (e) {
          // Plus de réseau : on réessaiera ; refus de l'API (droit retiré, fichier refusé) : la photo est abandonnée
          if (e instanceof ApiError && e.status === 0) return
        }
      }
      await kv.delete(photoKey(p.id))
      pendingPhotos.value = pendingPhotos.value.filter((x) => x.id !== p.id)
      await kv.set(PHOTOS_KEY, plain(pendingPhotos.value))
    }
  }

  /** Nouveau statut du projet, même sans réseau (le dernier choix remplace les précédents pas encore envoyés). */
  async function setStatus(project: Project, status: ProjectStatus): Promise<void> {
    for (const old of sync.pending) {
      if (old.method === 'PATCH' && old.path === `projects/${project.id}` && !old.lastError && Object.keys(old.payload).every((k) => k === 'status')) {
        await sync.discard(old.id)
      }
    }
    await sync.enqueue({
      type: 'project_status',
      label: `Projet ${project.name} : ${PROJECT_STATUS_LABELS[status] ?? status}`,
      method: 'PATCH',
      path: `projects/${project.id}`,
      payload: { status },
    })
  }

  /** Adresse et position GPS du chantier, envoyées par la file d'attente (la dernière remplace les précédentes). */
  async function setLocation(project: Project, location: Partial<ProjectLocation>): Promise<void> {
    for (const old of sync.pending) {
      if (old.method === 'PATCH' && old.path === `projects/${project.id}` && !old.lastError && Object.keys(old.payload).every((k) => ['address', 'latitude', 'longitude'].includes(k))) {
        await sync.discard(old.id)
      }
    }
    await sync.enqueue({
      type: 'project_location',
      label: `Localisation du projet ${project.name}`,
      method: 'PATCH',
      path: `projects/${project.id}`,
      payload: { ...location },
    })
  }

  function ofClient(clientId: number): Project[] {
    return sorted.value.filter((p) => p.client_id === clientId)
  }

  /** Projets créés sur le téléphone, pas encore envoyés. */
  const pendingProjects = computed(() => pendingCreations(sync.pending, 'projects'))

  /** Nouveau projet, même sans réseau : envoyé par la file d'attente (client_uuid contre les doublons). */
  async function createProject(payload: ProjectPayload): Promise<void> {
    await sync.enqueue({
      type: 'project',
      label: `Nouveau projet : ${payload.name}`,
      method: 'POST',
      path: 'projects',
      payload: plain(payload) as unknown as Record<string, unknown>,
    })
  }

  /** Notes en attente d'envoi pour un projet. */
  function pendingNotes(projectId: number) {
    return pendingCreations(sync.pending, `projects/${projectId}/notes`)
  }

  /** Note écrite sur le chantier, même sans réseau. */
  async function addNote(projectId: number, body: string): Promise<void> {
    await sync.enqueue({
      type: 'note',
      label: `Note de projet : ${body.slice(0, 50)}`,
      method: 'POST',
      path: `projects/${projectId}/notes`,
      payload: { body },
    })
  }

  function reset(): void {
    items.value = []
    syncedAt.value = null
    loaded.value = false
    error.value = null
    pendingPhotos.value = []
  }

  // Au retour du réseau, même sans autre action en attente
  watch(() => sync.online, (online) => online && void uploadPhotos().catch(() => undefined))

  sync.onFlushed(() => void refresh())
  onWipe(reset)

  return { items, sorted, active, syncedAt, loaded, syncing, error, allowed, load, refresh, find, childrenOf, setParent, setLocation, setStatus, setPhoto, removePhoto, pendingPhoto, pendingPhotos, ofClient, pendingProjects, createProject, pendingNotes, addNote, reset }
})
