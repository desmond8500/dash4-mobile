import { CIVILITY_LABELS, CLIENT_STATUS_LABELS, CLIENT_TYPE_LABELS } from '@dash4/shared'
import type {
  Civility,
  Client,
  ClientPayload,
  ClientStatus,
  ClientType,
  Contact,
  ContactPayload,
  EmailInput,
  PhoneInput,
  ProjectPayload,
  ProjectStatus,
} from '@dash4/shared'

const clean = (value: string) => value.trim() || null

/** Saisie rapide d'un client : un téléphone et un e-mail, qui deviennent les premiers de leurs listes. */
export function buildClientPayload(form: {
  name: string
  type: ClientType
  status: ClientStatus
  phone: string
  email: string
  address: string
  description: string
}): ClientPayload {
  const phone = form.phone.trim()
  const email = form.email.trim()
  return {
    name: form.name.trim(),
    type: form.type,
    status: form.status,
    address: clean(form.address),
    description: clean(form.description),
    phones: phone ? [{ label: null, number: phone }] : [],
    emails: email ? [{ label: null, address: email }] : [],
  }
}

export function buildContactPayload(
  form: { firstname: string; lastname: string; job_title: string; phone: string; email: string },
  clientId: number | null,
): ContactPayload {
  return {
    client_id: clientId,
    firstname: form.firstname.trim(),
    lastname: clean(form.lastname),
    job_title: clean(form.job_title),
    phone: clean(form.phone),
    email: clean(form.email),
  }
}

/** Saisie d'un projet sur le téléphone : champs vides omis, dates au format AAAA-MM-JJ, position GPS si prise. */
export function buildProjectPayload(form: {
  name: string
  clientId: number | null
  status: ProjectStatus
  startDate: string
  endDate: string
  address: string
  description: string
  latitude: number | null
  longitude: number | null
  parentId?: number | null
  clientBranding?: boolean
}): ProjectPayload {
  return {
    name: form.name.trim(),
    client_id: form.clientId ?? 0,
    status: form.status,
    start_date: form.startDate.slice(0, 10) || null,
    end_date: form.endDate.slice(0, 10) || null,
    address: clean(form.address),
    description: clean(form.description),
    ...(form.latitude !== null && form.longitude !== null ? { latitude: form.latitude, longitude: form.longitude } : {}),
    // Sous-projet : documents au nom du client du parent seulement s'il y a un parent
    ...(form.parentId ? { parent_id: form.parentId, client_branding: !!form.clientBranding } : {}),
  }
}

/** Ce qui manque ou ne va pas dans la saisie d'un projet, sinon null. */
export function projectFormError(form: { name: string; clientId: number | null; startDate: string; endDate: string }): string | null {
  if (!form.name.trim()) return 'Le nom du projet est obligatoire.'
  if (!form.clientId) return 'Choisissez le client.'
  if (form.startDate && form.endDate && form.endDate.slice(0, 10) < form.startDate.slice(0, 10)) return 'La date de fin est avant la date de début.'
  return null
}

// ---------------------------------------------------------------------------
// Modification d'un client ou d'un contact
// ---------------------------------------------------------------------------

/** Ligne d'une liste de téléphones ou d'e-mails dans un formulaire de modification. */
export interface ChannelRow {
  label: string
  value: string
}

export interface ClientEditForm {
  name: string
  type: ClientType
  status: ClientStatus
  address: string
  description: string
  is_favorite: boolean
  phones: ChannelRow[]
  emails: ChannelRow[]
}

/** Formulaire pré-rempli avec la fiche du téléphone. */
export function clientEditForm(client: Client): ClientEditForm {
  return {
    name: client.name,
    type: client.type.value,
    status: client.status.value,
    address: client.address ?? '',
    description: client.description ?? '',
    is_favorite: client.is_favorite,
    phones: (client.phones ?? []).map((p) => ({ label: p.label ?? '', value: p.number })),
    emails: (client.emails ?? []).map((e) => ({ label: e.label ?? '', value: e.address })),
  }
}

const phoneInputs = (rows: ChannelRow[]): PhoneInput[] =>
  rows.filter((r) => r.value.trim()).map((r) => ({ label: clean(r.label), number: r.value.trim() }))
const emailInputs = (rows: ChannelRow[]): EmailInput[] =>
  rows.filter((r) => r.value.trim()).map((r) => ({ label: clean(r.label), address: r.value.trim() }))

/** Envoi complet de la fiche : les listes envoyées remplacent celles du serveur (lignes vides ignorées). */
export function buildClientUpdatePayload(form: ClientEditForm): ClientPayload {
  return {
    name: form.name.trim(),
    type: form.type,
    status: form.status,
    address: clean(form.address),
    description: clean(form.description),
    is_favorite: form.is_favorite,
    phones: phoneInputs(form.phones),
    emails: emailInputs(form.emails),
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Ce qui ne va pas dans la saisie (nom, adresses e-mail), sinon null. */
export function clientEditError(form: { name: string; emails: ChannelRow[] }): string | null {
  if (!form.name.trim()) return 'Le nom est obligatoire.'
  const bad = form.emails.find((e) => e.value.trim() && !EMAIL_RE.test(e.value.trim()))
  return bad ? `Adresse e-mail invalide : ${bad.value.trim()}` : null
}

/**
 * Copie locale modifiée tout de suite, sans attendre le serveur. Les nouveaux téléphones et e-mails
 * reçoivent un identifiant négatif provisoire ; la fiche du serveur les remplace à la synchro suivante.
 */
export function applyClientChanges(client: Client, payload: ClientPayload): Client {
  return {
    ...client,
    name: payload.name,
    type: payload.type ? { value: payload.type, label: CLIENT_TYPE_LABELS[payload.type] } : client.type,
    status: payload.status ? { value: payload.status, label: CLIENT_STATUS_LABELS[payload.status] } : client.status,
    address: payload.address !== undefined ? payload.address : client.address,
    description: payload.description !== undefined ? payload.description : client.description,
    is_favorite: payload.is_favorite ?? client.is_favorite,
    phones: payload.phones ? payload.phones.map((p, i) => ({ id: -(i + 1), label: p.label ?? null, number: p.number })) : client.phones,
    emails: payload.emails ? payload.emails.map((e, i) => ({ id: -(i + 1), label: e.label ?? null, address: e.address })) : client.emails,
  }
}

export interface ContactEditForm {
  civility: Civility | null
  firstname: string
  lastname: string
  job_title: string
  company: string
  phone: string
  email: string
  notes: string
  phones: ChannelRow[]
  emails: ChannelRow[]
}

export function contactEditForm(contact: Contact): ContactEditForm {
  return {
    civility: contact.civility?.value ?? null,
    firstname: contact.firstname,
    lastname: contact.lastname ?? '',
    job_title: contact.job_title ?? '',
    company: contact.company ?? '',
    phone: contact.phone ?? '',
    email: contact.email ?? '',
    notes: contact.notes ?? '',
    phones: (contact.phones ?? []).map((p) => ({ label: p.label ?? '', value: p.number })),
    emails: (contact.emails ?? []).map((e) => ({ label: e.label ?? '', value: e.address })),
  }
}

export function buildContactUpdatePayload(form: ContactEditForm): ContactPayload {
  return {
    civility: form.civility,
    firstname: form.firstname.trim(),
    lastname: clean(form.lastname),
    job_title: clean(form.job_title),
    company: clean(form.company),
    phone: clean(form.phone),
    email: clean(form.email),
    notes: clean(form.notes),
    phones: phoneInputs(form.phones),
    emails: emailInputs(form.emails),
  }
}

export function contactEditError(form: ContactEditForm): string | null {
  if (!form.firstname.trim()) return 'Le prénom est obligatoire.'
  const all = [form.email, ...form.emails.map((e) => e.value)].map((v) => v.trim()).filter(Boolean)
  const bad = all.find((v) => !EMAIL_RE.test(v))
  return bad ? `Adresse e-mail invalide : ${bad}` : null
}

export function applyContactChanges(contact: Contact, payload: ContactPayload): Contact {
  const lastname = payload.lastname !== undefined ? payload.lastname : contact.lastname
  return {
    ...contact,
    civility:
      payload.civility !== undefined
        ? payload.civility ? { value: payload.civility, label: CIVILITY_LABELS[payload.civility] } : null
        : contact.civility,
    firstname: payload.firstname,
    lastname,
    full_name: [payload.firstname, lastname].filter(Boolean).join(' '),
    job_title: payload.job_title !== undefined ? payload.job_title : contact.job_title,
    company: payload.company !== undefined ? payload.company : contact.company,
    phone: payload.phone !== undefined ? payload.phone : contact.phone,
    email: payload.email !== undefined ? payload.email : contact.email,
    notes: payload.notes !== undefined ? payload.notes : contact.notes,
    phones: payload.phones ? payload.phones.map((p, i) => ({ id: -(i + 1), label: p.label ?? null, number: p.number })) : contact.phones,
    emails: payload.emails ? payload.emails.map((e, i) => ({ id: -(i + 1), label: e.label ?? null, address: e.address })) : contact.emails,
  }
}
