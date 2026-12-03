import { describe, expect, it } from 'vitest'
import { newSiteSurveyDraft, type SiteSurvey } from '@dash4/shared'
import type { OutboxItem } from '../src/offline/outbox'
import { visibleTabs } from '../src/tabs'
import { displaySurveys, pendingForSurvey, surveyClientLabel, surveyPath } from '../src/utils/siteSurveys'

const item = (method: OutboxItem['method'], path: string): OutboxItem => ({
  id: `${method}-${path}`,
  type: 'site_survey',
  label: '',
  method,
  path,
  payload: {},
  createdAt: 0,
  attempts: 0,
})
const survey = (title: string, id: number, updated: string | null = null): SiteSurvey => ({ ...newSiteSurveyDraft(title), id, updated_at: updated })

describe('visites de chantier sur le téléphone', () => {
  it('montre la version du téléphone, les nouvelles en tête, sans celles en cours de suppression', () => {
    const a = survey('A', 1, '2026-12-01T10:00:00Z')
    const b = survey('B', 2, '2026-12-02T10:00:00Z')
    const c = survey('C', 3, '2026-12-03T10:00:00Z')
    const fresh = survey('Nouvelle', 0)
    const list = displaySurveys([a, b, c], { [a.uuid]: { ...a, title: 'A modifiée' }, [fresh.uuid]: fresh }, [item('DELETE', surveyPath(c.uuid))])
    expect(list.map((s) => s.title)).toEqual(['Nouvelle', 'B', 'A modifiée'])
  })

  it('retrouve les actions en attente d’une visite (carte, devis)', () => {
    const s = survey('A', 1)
    const pending = [item('PUT', surveyPath(s.uuid)), item('POST', `${surveyPath(s.uuid)}/quote`), item('POST', 'client-requests')]
    expect(pendingForSurvey(pending, s.uuid).map((p) => p.method)).toEqual(['PUT', 'POST'])
  })

  it('nomme le client ou le prospect', () => {
    const s = survey('A', 1)
    expect(surveyClientLabel(s)).toBe('Client à renseigner')
    expect(surveyClientLabel({ ...s, prospect: { ...s.prospect, name: 'SCI Selany' } })).toBe('SCI Selany')
  })

  it('ouvre l’onglet Visites aux gestionnaires et aux techniciens qui ont le droit', () => {
    const can = (granted: string[]) => (wanted: string[]) => wanted.some((p) => granted.includes(p))
    expect(visibleTabs('technician', can(['site_surveys.view.own'])).map((t) => t.name)).toContain('site-surveys')
    expect(visibleTabs('manager', can(['quotes.view'])).map((t) => t.name)).not.toContain('site-surveys')
  })
})
