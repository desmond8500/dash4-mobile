import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { Journal, Project } from '@dash4/shared'

// Le Blob de jsdom ne se copie pas dans IndexedDB (celui des navigateurs, si) : on prend celui de Node
const { Blob: NodeBlob } = (await import(/* @vite-ignore */ 'node:buffer' as string)) as { Blob: typeof Blob }
vi.stubGlobal('Blob', NodeBlob)
vi.stubGlobal('FormData', class {
  append(): void {}
})

/** Serveur simulé : `reply` décide de la réponse à chaque appel. */
type Reply = { status: number; body?: unknown }
let reply: (method: string, path: string) => Reply
const calls: string[] = []
vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
  const path = new URL(url).pathname.replace('/api/v1/', '')
  const method = init?.method ?? 'GET'
  calls.push(`${method} ${path}`)
  const { status, body } = reply(method, path)
  if (status === 0) throw new TypeError('Failed to fetch')
  return new Response(JSON.stringify(body ?? { message: `Erreur ${status}` }), { status })
}))

import { useAuthStore } from '../src/stores/auth'
import { useJournalsStore } from '../src/stores/journals'
import { useProjectsStore } from '../src/stores/projects'
import { useSyncStore } from '../src/stores/sync'
import { useUploadsStore } from '../src/stores/uploads'
import { tokenStorage } from '../src/services/api'
import { indexedDbOutboxStore, kv, wipeLocalData } from '../src/offline/db'
import '../src/router'

const account = (id: number, name = 'Awa') => ({
  id, full_name: name, email: `${name}@x.test`, account_type: { value: 'manager', label: '' },
  permissions: ['projects.view', 'journals.view', 'journals.create'], roles: [],
})
const settle = () => new Promise((r) => setTimeout(r, 60))
const uploadsOf = (path: string) => calls.filter((c) => c === `POST ${path}`).length

async function openSession(): Promise<void> {
  await tokenStorage.set('jeton')
  await kv.set('currentUser', account(1))
  useAuthStore().user = account(1) as never
  useSyncStore().online = true
}

/** Un rapport et sa photo saisis sans réseau. */
async function workOffline(): Promise<void> {
  useSyncStore().online = false
  await useJournalsStore().load()
  await useJournalsStore().create({ title: 'Pose caméras', date: '2026-12-22' } as never, [{ blob: new Blob(['photo'], { type: 'image/jpeg' }), section: null }])
}

beforeEach(async () => {
  setActivePinia(createPinia())
  await wipeLocalData()
  calls.length = 0
  reply = () => ({ status: 0 })
  await openSession()
})

describe('rien ne se perd entre le chantier et le serveur', () => {
  it.each([500, 502, 503, 429])('une erreur %i du serveur ne déconnecte pas et n’efface rien', async (status) => {
    await workOffline()
    reply = () => ({ status })
    await useAuthStore().refresh()
    await settle()
    expect(useAuthStore().isAuthenticated).toBe(true)
    expect(await tokenStorage.get()).toBe('jeton')
    expect(await indexedDbOutboxStore.all()).toHaveLength(1)
    expect(useUploadsStore().count).toBe(1)
  })

  it('session expirée : reconnexion du même compte, puis tout part', async () => {
    await workOffline()
    reply = () => ({ status: 401 })
    await useAuthStore().refresh()
    await settle()
    const auth = useAuthStore()
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.locked?.name).toBe('Awa')
    expect(await auth.unsent()).toBe(2)

    let uuid = ''
    const journal = (): Partial<Journal> => ({ id: 9, client_uuid: uuid, title: 'Pose caméras', date: '2026-12-22', deleted_at: null, sections: [] })
    uuid = (await indexedDbOutboxStore.all())[0]!.id
    reply = (method, path) => {
      if (path === 'auth/login') return { status: 200, body: { token: 'neuf', user: account(1) } }
      if (path === 'journals' && method === 'POST') return { status: 201, body: { data: journal() } }
      if (path === 'journals') return { status: 200, body: { data: [journal()], meta: { last_page: 1, server_time: 't' } } }
      if (path === 'journals/9/documents') return { status: 201, body: { data: {} } }
      return { status: 200, body: { data: [], meta: { last_page: 1, server_time: 't' } } }
    }
    await auth.login({ email: 'a', password: 'b' })
    useSyncStore().online = true
    await useSyncStore().flush()
    await settle()
    expect(calls).toContain('POST journals')
    expect(uploadsOf('journals/9/documents')).toBe(1)
    expect(await auth.unsent()).toBe(0)
    expect(useJournalsStore().photosWaiting(uuid)).toBe(0)
  })

  it('un autre compte ne remplace pas des données en attente sans accord', async () => {
    await workOffline()
    reply = (_m, path) => (path === 'auth/login' ? { status: 200, body: { token: 'neuf', user: account(2, 'Binta') } } : { status: 200, body: {} })
    const refuse = vi.fn(async () => false)
    await expect(useAuthStore().login({ email: 'b', password: 'b' }, refuse)).rejects.toThrow(/Connexion annulée/)
    expect(refuse).toHaveBeenCalledWith('Awa', 2)
    expect(await indexedDbOutboxStore.all()).toHaveLength(1)
    await useAuthStore().login({ email: 'b', password: 'b' }, async () => true)
    expect(await indexedDbOutboxStore.all()).toHaveLength(0)
  })

  it('compte désactivé : tout est effacé du téléphone', async () => {
    await workOffline()
    reply = () => ({ status: 403, body: { message: 'Votre compte est désactivé.' } })
    await useAuthStore().refresh()
    await settle()
    expect(await indexedDbOutboxStore.all()).toHaveLength(0)
    expect(await kv.get('currentUser')).toBeUndefined()
  })

  it('photo : gardée sur une panne, mise de côté sur un refus, sans bloquer la suivante', async () => {
    const projects = useProjectsStore()
    const uploads = useUploadsStore()
    await projects.load()
    const photo = () => new Blob(['x'], { type: 'image/jpeg' })
    reply = () => ({ status: 503 })
    await projects.setPhoto({ id: 7, name: 'A' } as Project, photo())
    expect(uploads.count).toBe(1)
    expect(uploads.failed).toHaveLength(0)
    expect(await projects.pendingPhoto(7)).not.toBeNull()

    reply = (_m, path) => (path === 'projects/7/photo' ? { status: 422, body: { message: 'Fichier refusé.' } } : { status: 200, body: { data: { id: 8, photo_url: 'u' } } })
    await projects.setPhoto({ id: 8, name: 'B' } as Project, photo())
    expect(uploads.failed.map((f) => [f.label, f.error])).toEqual([['Photo du projet A', 'Fichier refusé.']])
    expect(uploads.count).toBe(1)

    // Pas de nouvel essai tout seul après un refus ; « Réessayer » la fait partir
    calls.length = 0
    await uploads.retry()
    await settle()
    expect(uploadsOf('projects/7/photo')).toBe(0)
    reply = () => ({ status: 200, body: { data: { id: 7, photo_url: 'u' } } })
    await uploads.retry(uploads.failed[0]!.key)
    await settle()
    expect(uploads.count).toBe(0)
    expect(await projects.pendingPhoto(7)).toBeNull()
  })

  it('photo supprimée par l’utilisateur : retirée aussi du module', async () => {
    const projects = useProjectsStore()
    await projects.load()
    reply = () => ({ status: 422 })
    await projects.setPhoto({ id: 7, name: 'A' } as Project, new Blob(['x']))
    await useUploadsStore().discard(useUploadsStore().failed[0]!.key)
    await settle()
    expect(await projects.pendingPhoto(7)).toBeNull()
    expect(useUploadsStore().count).toBe(0)
  })

  it('photo jointe à une tâche sans réseau, envoyée au retour', async () => {
    const uploads = useUploadsStore()
    await uploads.keep('tasks.photo.1', new Blob(['x']), 'Photo — Pose', { type: 'tasks', id: 3, filename: 'photo.jpg' })
    expect(uploads.pendingFor('tasks', 3)).toBe(1)
    reply = () => ({ status: 201, body: { data: {} } })
    await useSyncStore().flush()
    expect(uploadsOf('tasks/3/documents')).toBe(1)
    expect(uploads.count).toBe(0)
  })
})
