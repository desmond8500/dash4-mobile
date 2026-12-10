import { describe, expect, it } from 'vitest'
import type { Client, Contact } from '@dash4/shared'
import {
  applyClientChanges,
  applyContactChanges,
  buildClientUpdatePayload,
  buildContactUpdatePayload,
  clientEditError,
  clientEditForm,
  contactEditError,
  contactEditForm,
} from '../src/utils/forms'

const client: Client = {
  id: 7,
  client_uuid: null,
  name: 'Sonatel',
  type: { value: 'company', label: 'Entreprise' },
  status: { value: 'prospect', label: 'Prospect' },
  description: null,
  address: 'Dakar',
  is_favorite: false,
  logo_url: null,
  phones: [{ id: 1, label: 'Bureau', number: '33 800 00 00' }],
  emails: [{ id: 2, label: null, address: 'contact@sonatel.sn' }],
  created_at: null,
  updated_at: null,
  deleted_at: null,
}

const contact: Contact = {
  id: 3,
  client_uuid: null,
  client_id: 7,
  civility: null,
  firstname: 'Awa',
  lastname: 'Diop',
  full_name: 'Awa Diop',
  job_title: null,
  company: null,
  email: null,
  phone: '77 000 00 00',
  notes: null,
  phones: [],
  emails: [],
  created_at: null,
  updated_at: null,
  deleted_at: null,
}

describe('modification d\'un client', () => {
  it('pré-remplit le formulaire avec la fiche du téléphone', () => {
    const form = clientEditForm(client)
    expect(form).toMatchObject({ name: 'Sonatel', type: 'company', status: 'prospect', address: 'Dakar', description: '' })
    expect(form.phones).toEqual([{ label: 'Bureau', value: '33 800 00 00' }])
    expect(form.emails).toEqual([{ label: '', value: 'contact@sonatel.sn' }])
  })

  it('envoie les listes complètes, sans les lignes vides', () => {
    const form = clientEditForm(client)
    form.phones.push({ label: ' WhatsApp ', value: ' 77 111 11 11 ' }, { label: 'vide', value: '  ' })
    form.emails = []
    form.address = '  '
    const payload = buildClientUpdatePayload(form)
    expect(payload.phones).toEqual([
      { label: 'Bureau', number: '33 800 00 00' },
      { label: 'WhatsApp', number: '77 111 11 11' },
    ])
    expect(payload.emails).toEqual([])
    expect(payload.address).toBeNull()
    expect(payload.client_uuid).toBeUndefined()
  })

  it('refuse un nom vide ou une adresse e-mail invalide', () => {
    expect(clientEditError({ name: ' ', emails: [] })).toBe('Le nom est obligatoire.')
    expect(clientEditError({ name: 'A', emails: [{ label: '', value: 'pas-une-adresse' }] })).toContain('pas-une-adresse')
    expect(clientEditError({ name: 'A', emails: [{ label: '', value: '' }] })).toBeNull()
  })

  it('met à jour la copie locale tout de suite, libellés compris', () => {
    const form = clientEditForm(client)
    form.name = 'Sonatel SA'
    form.status = 'active'
    form.is_favorite = true
    const updated = applyClientChanges(client, buildClientUpdatePayload(form))
    expect(updated.name).toBe('Sonatel SA')
    expect(updated.status.value).toBe('active')
    expect(updated.status.label).toBeTruthy()
    expect(updated.is_favorite).toBe(true)
    expect(updated.phones?.[0]).toMatchObject({ number: '33 800 00 00', label: 'Bureau' })
    expect(updated.id).toBe(7)
  })
})

describe('modification d\'un contact', () => {
  it('recalcule le nom complet et garde le client', () => {
    const form = contactEditForm(contact)
    form.lastname = 'Ndiaye'
    form.civility = 'mrs'
    const updated = applyContactChanges(contact, buildContactUpdatePayload(form))
    expect(updated.full_name).toBe('Awa Ndiaye')
    expect(updated.client_id).toBe(7)
    expect(buildContactUpdatePayload(form).client_id).toBeUndefined()
  })

  it('vérifie le prénom et toutes les adresses e-mail', () => {
    const form = contactEditForm(contact)
    expect(contactEditError(form)).toBeNull()
    form.emails = [{ label: '', value: 'awa@' }]
    expect(contactEditError(form)).toContain('awa@')
    form.firstname = ''
    expect(contactEditError(form)).toBe('Le prénom est obligatoire.')
  })
})
