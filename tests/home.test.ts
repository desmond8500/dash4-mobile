import { describe, expect, it } from 'vitest'
import { createActions, homeSearch, matches, quickActions } from '../src/utils/home'
import type { Article, Client, Project, Quote } from '@dash4/shared'

const client = { id: 1, name: 'Hôtel Téranga', phones: [{ number: '77 123 45 67' }] } as unknown as Client
const project = { id: 5, name: 'Vidéosurveillance hall', client: { id: 1, name: 'Hôtel Téranga' }, status: { value: 'in_progress', label: 'En cours' } } as unknown as Project
const quote = { id: 9, number: 'DEV-2026-0014', title: 'Caméras', client: { id: 1, name: 'Hôtel Téranga' }, project: null, status: { value: 'sent', label: 'Envoyé' } } as unknown as Quote
const article = { id: 3, designation: 'Caméra dôme 4 MP', reference: 'DS-2CD1143', barcode: '6941264012345', quantity: 12, unit: null } as unknown as Article

describe('accueil', () => {
  it('cherche sans accents ni majuscules, mot par mot', () => {
    expect(matches('hotel teranga', 'Hôtel Téranga')).toBe(true)
    expect(matches('teranga dakar', 'Hôtel Téranga')).toBe(false)
    expect(matches(' ', 'x')).toBe(false)
  })

  it('regroupe les résultats par type et mène à la bonne fiche', () => {
    const groups = homeSearch('teranga', { clients: [client], projects: [project], quotes: [quote], articles: [article] })
    expect(groups.map((g) => g.key)).toEqual(['clients', 'projects', 'quotes'])
    expect(groups[2]!.hits[0]).toMatchObject({ title: 'DEV-2026-0014 — Caméras', route: { name: 'quote', params: { id: 9 } } })
    expect(homeSearch('6941264012345', { articles: [article] })[0]!.hits[0]).toMatchObject({ subtitle: 'DS-2CD1143 · 12 u en stock', route: { name: 'stock-article' } })
    expect(homeSearch('7712', { clients: [client] })).toEqual([])
    expect(homeSearch('77 123', { clients: [client] })[0]!.hits[0]!.title).toBe('Hôtel Téranga')
    expect(homeSearch('t', { clients: [client] })).toEqual([])
  })

  it('montre la photo des articles trouvés', () => {
    expect(homeSearch('caméra', { articles: [{ ...article, image_url: 'https://api/x.png' } as Article] })[0]!.hits[0]!.image).toBe('https://api/x.png')
    expect(homeSearch('caméra', { articles: [article] })[0]!.hits[0]!.image).toBeNull()
    expect(homeSearch('hôtel', { clients: [client] })[0]!.hits[0]!.image).toBeUndefined()
  })

  it('montre les actions rapides que le compte peut faire', () => {
    const technician = quickActions('technician', (p) => p.some((x) => ['client_requests.create', 'journals.create', 'accounting.create.own', 'stock.view'].includes(x)))
    expect(technician.map((a) => a.key)).toEqual(['request', 'journal', 'expense'])
    expect(quickActions('manager', () => true).map((a) => a.key)).toEqual(['request', 'journal', 'scan', 'expense', 'client', 'clients'])
  })
})

describe('bouton « + » de la barre du bas', () => {
  it('ne propose que des créations permises au compte', async () => {
    const { createActions } = await import('../src/utils/home')
    const all = () => true
    expect(createActions('technician', all).map((a) => a.key)).toEqual(['request', 'journal', 'expense', 'access'])
    expect(createActions('manager', all).map((a) => a.key)).toEqual(['request', 'journal', 'expense', 'client'])
    expect(createActions('manager', (p) => p.includes('journals.create')).map((a) => a.key)).toEqual(['journal'])
  })
})

describe('accueil TYTO', () => {
  const t = (id: number, status: string, starts: string | null, due: string | null = null, priority = 'normal') => ({
    id, status: { value: status }, priority: { value: priority }, starts_at: starts, ends_at: null, due_date: due,
  })

  it("calcule l'évolution du mois", async () => {
    const { trendPercent } = await import('../src/utils/home')
    expect(trendPercent(112, 100)).toBe(12)
    expect(trendPercent(50, 0)).toBeNull()
  })

  it("choisit l'intervention du jour (en cours d'abord, puis à l'heure)", async () => {
    const { todayIntervention } = await import('../src/utils/home')
    const list = [t(1, 'todo', '2026-12-12T14:00'), t(2, 'todo', '2026-12-12T09:00'), t(3, 'done', '2026-12-12T08:00'), t(4, 'todo', '2026-12-13T08:00')]
    expect(todayIntervention(list, '2026-12-12')?.id).toBe(2)
    expect(todayIntervention([...list, t(5, 'in_progress', '2026-12-12T16:00')], '2026-12-12')?.id).toBe(5)
    expect(todayIntervention([t(4, 'todo', '2026-12-13T08:00')], '2026-12-12')).toBeNull()
  })

  it('liste les tâches à venir et les dit en clair', async () => {
    const { upcomingTasks, whenLabel } = await import('../src/utils/home')
    const list = [t(1, 'todo', '2026-12-14T09:00'), t(2, 'todo', null, '2026-12-13'), t(3, 'todo', null), t(4, 'done', '2026-12-12T08:00'), t(5, 'todo', '2026-12-12T08:00')]
    expect(upcomingTasks(list, 5).map((x) => x.id)).toEqual([2, 1])
    expect(whenLabel(list[1]!, '2026-12-12')).toBe('Demain')
    expect(whenLabel(list[4]!, '2026-12-12')).toBe("Aujourd'hui")
    expect(whenLabel(t(6, 'todo', null, '2026-12-01'), '2026-12-12')).toBe('En retard')
  })
})
