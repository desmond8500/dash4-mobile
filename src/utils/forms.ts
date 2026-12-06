import type { ClientPayload, ClientStatus, ClientType, ContactPayload, ProjectPayload, ProjectStatus } from '@dash4/shared'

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
  }
}

/** Ce qui manque ou ne va pas dans la saisie d'un projet, sinon null. */
export function projectFormError(form: { name: string; clientId: number | null; startDate: string; endDate: string }): string | null {
  if (!form.name.trim()) return 'Le nom du projet est obligatoire.'
  if (!form.clientId) return 'Choisissez le client.'
  if (form.startDate && form.endDate && form.endDate.slice(0, 10) < form.startDate.slice(0, 10)) return 'La date de fin est avant la date de début.'
  return null
}
