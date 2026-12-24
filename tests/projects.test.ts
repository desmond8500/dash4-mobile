import { describe, expect, it } from 'vitest'
import { visibleTabs } from '../src/tabs'
import { directionsUrl, fileSize, periodLabel, projectStatusColor, nestProjects, subProjects, withPendingParent } from '../src/utils/projects'
import { buildProjectPayload } from '../src/utils/forms'
import type { Project } from '@dash4/shared'

describe('projets sur le téléphone', () => {
  it("donne l'itinéraire vers le chantier : GPS d'abord, sinon l'adresse", () => {
    expect(directionsUrl(14.67, -17.43, 'Dakar')).toBe('https://www.google.com/maps/dir/?api=1&destination=14.67,-17.43')
    expect(directionsUrl(null, null, 'Thiès gare')).toBe('https://www.google.com/maps/dir/?api=1&destination=Thi%C3%A8s%20gare')
    expect(directionsUrl(null, null, null)).toBeNull()
  })

  it('affiche la période, la taille des fichiers et la couleur du statut', () => {
    expect(periodLabel('2026-12-01', '2027-01-15')).toBe('du 01/12/2026 au 15/01/2027')
    expect(fileSize(2048)).toBe('2 Ko')
    expect(projectStatusColor('on_hold')).toBe('warning')
  })
})

describe('onglet Projets', () => {
  const names = (type: 'manager' | 'technician', permissions: string[]) =>
    visibleTabs(type, (wanted) => wanted.some((p) => permissions.includes(p))).map((t) => t.name)

  it('apparaît pour le bureau, avec tous les projets ou seulement les siens', () => {
    expect(names('manager', ['projects.view'])).toEqual(['home', 'projects', 'practical-tools', 'messages', 'profile'])
    expect(names('manager', ['projects.view.own'])).toEqual(['home', 'projects', 'practical-tools', 'messages', 'profile'])
  })

  it("n'apparaît pas pour un technicien (il verra les projets de ses tâches)", () => {
    expect(names('technician', ['projects.view.own'])).toEqual(['home', 'practical-tools', 'messages', 'profile'])
  })
})

describe('localisation du chantier', () => {
  it('montre la localisation en attente d’envoi, la dernière gagnante', async () => {
    const { withPendingLocation, roundCoordinate, mapUrl } = await import('../src/utils/projects')
    const project = { id: 7, address: 'Point E', latitude: null, longitude: null } as never
    const pending = [
      { method: 'PATCH' as const, path: 'projects/7', payload: { latitude: 14.1, longitude: -17.1 } },
      { method: 'PATCH' as const, path: 'projects/7', payload: { address: 'Mermoz' } },
      { method: 'PATCH' as const, path: 'projects/8', payload: { address: 'Ailleurs' } },
      { method: 'POST' as const, path: 'projects/7/notes', payload: { body: 'x' } },
    ]
    expect(withPendingLocation(project, pending)).toMatchObject({ address: 'Mermoz', latitude: 14.1, longitude: -17.1 })
    expect(withPendingLocation(project, [{ method: 'PATCH', path: 'projects/7', payload: { latitude: null, longitude: null } }])).toMatchObject({ address: 'Point E', latitude: null })
    expect(roundCoordinate(14.716677123456)).toBe(14.7166771)
    expect(mapUrl(null, 1)).toBeNull()
    expect(mapUrl(14.7, -17.4)).toBe('https://www.google.com/maps/search/?api=1&query=14.7,-17.4')
  })
})

describe('nouveau projet sur le téléphone', () => {
  const form = {
    name: '  Vidéosurveillance entrepôt ',
    clientId: 4 as number | null,
    status: 'planned' as const,
    startDate: '2026-12-08T00:00:00',
    endDate: '',
    address: ' Zone industrielle ',
    description: '',
    latitude: null as number | null,
    longitude: null as number | null,
  }

  it('prépare le projet à envoyer : champs vides omis, dates courtes, position si prise', async () => {
    const { buildProjectPayload } = await import('../src/utils/forms')
    expect(buildProjectPayload(form)).toEqual({
      name: 'Vidéosurveillance entrepôt',
      client_id: 4,
      status: 'planned',
      start_date: '2026-12-08',
      end_date: null,
      address: 'Zone industrielle',
      description: null,
    })
    expect(buildProjectPayload({ ...form, latitude: 14.69, longitude: -17.44 })).toMatchObject({ latitude: 14.69, longitude: -17.44 })
  })

  it('signale ce qui manque', async () => {
    const { projectFormError } = await import('../src/utils/forms')
    expect(projectFormError({ ...form, name: ' ' })).toBe('Le nom du projet est obligatoire.')
    expect(projectFormError({ ...form, clientId: null })).toBe('Choisissez le client.')
    expect(projectFormError({ ...form, endDate: '2026-12-01' })).toBe('La date de fin est avant la date de début.')
    expect(projectFormError(form)).toBeNull()
  })

  it('affiche le statut choisi hors ligne en attendant son envoi (dernier choix gagnant)', async () => {
    const { withPendingStatus } = await import('../src/utils/projects')
    const project = { id: 7, status: { value: 'planned', label: 'À venir' } } as never
    const pending = [
      { method: 'PATCH' as const, path: 'projects/7', payload: { status: 'in_progress' } },
      { method: 'PATCH' as const, path: 'projects/8', payload: { status: 'cancelled' } },
      { method: 'PATCH' as const, path: 'projects/7', payload: { latitude: 14.1 } },
      { method: 'PATCH' as const, path: 'projects/7', payload: { status: 'completed' } },
    ]
    expect(withPendingStatus(project, pending)).toMatchObject({ status: { value: 'completed', label: 'Terminé' } })
    expect(withPendingStatus(project, [])).toMatchObject({ status: { value: 'planned' } })
  })

  it('cache la photo du projet dont le retrait attend l\'envoi', async () => {
    const { withPendingPhotoRemoval } = await import('../src/utils/projects')
    const project = { id: 7, photo_url: 'https://api.test/storage/projects/photos/a.jpg' } as never
    expect(withPendingPhotoRemoval(project, [{ method: 'DELETE', path: 'projects/7/photo' }])).toMatchObject({ photo_url: null })
    expect(withPendingPhotoRemoval(project, [{ method: 'DELETE', path: 'projects/8/photo' }])).toMatchObject({ photo_url: 'https://api.test/storage/projects/photos/a.jpg' })
  })
})

describe('sous-projets', () => {
  const proj = (id: number, name: string, extra: Partial<Project> = {}) =>
    ({ id, name, parent_id: null, parent: null, client_branding: false, client: { id: id * 10, name: `Client ${id}` }, ...extra }) as unknown as Project

  it('montre la bascule et le retour en projet principal pas encore envoyés', () => {
    const parent = proj(1, 'Contrat cadre')
    const p = proj(2, 'Hôtel')
    const moved = withPendingParent(p, [{ method: 'PATCH', path: 'projects/2', payload: { parent_id: 1, client_branding: true } }], [parent, p])
    expect(moved.parent_id).toBe(1)
    expect(moved.parent).toEqual({ id: 1, name: 'Contrat cadre', client: { id: 10, name: 'Client 1' } })
    expect(moved.client_branding).toBe(true)
    const back = withPendingParent(moved, [{ method: 'PATCH', path: 'projects/2', payload: { parent_id: null, client_branding: false } }])
    expect(back.parent_id).toBeNull()
    expect(back.parent).toBeNull()
    // Autre projet ou autre champ : inchangé
    expect(withPendingParent(p, [{ method: 'PATCH', path: 'projects/3', payload: { parent_id: 1 } }, { method: 'PATCH', path: 'projects/2', payload: { status: 'done' } }])).toBe(p)
  })

  it('liste les sous-projets par nom', () => {
    const list = [proj(3, 'Zeta', { parent_id: 1 }), proj(4, 'Alpha', { parent_id: 1 }), proj(5, 'Autre', { parent_id: 2 })]
    expect(subProjects(list, 1).map((p) => p.name)).toEqual(['Alpha', 'Zeta'])
  })

  it('envoie le parent et les documents au nom du client seulement pour un sous-projet', () => {
    const base = { name: ' Hôtel ', clientId: 5, status: 'planned' as const, startDate: '', endDate: '', address: '', description: '', latitude: null, longitude: null }
    expect(buildProjectPayload({ ...base, parentId: 1, clientBranding: true })).toMatchObject({ parent_id: 1, client_branding: true })
    expect(buildProjectPayload({ ...base, parentId: null, clientBranding: true })).not.toHaveProperty('parent_id')
  })
})

describe('sous-projets dans la liste', () => {
  it('liste chaque sous-projet sous son parent, à plat pendant une recherche', () => {
    const list = [
      { id: 1, parent_id: null },
      { id: 2, parent_id: 1 },
      { id: 3, parent_id: null },
      { id: 4, parent_id: 9 },
      { id: 5, parent_id: 1 },
    ]
    expect(nestProjects(list).map((g) => [g.project.id, g.children.map((c) => c.id)])).toEqual([[1, [2, 5]], [3, []], [4, []]])
    expect(nestProjects(list, false)).toHaveLength(5)
  })
})
