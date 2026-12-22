import type { OutboxItem } from '@/offline/outbox'

/** Champs simples d'une action refusée que l'on peut corriger depuis l'écran Synchronisation. */
const LABELS: Record<string, string> = {
  title: 'Titre',
  name: 'Nom',
  label: 'Libellé',
  body: 'Texte',
  description: 'Description',
  note: 'Note',
  notes: 'Notes',
  subject: 'Objet',
  reason: 'Motif',
  address: 'Adresse',
  location: 'Lieu',
  phone: 'Téléphone',
  email: 'E-mail',
  contact_name: 'Nom du contact',
  contact_phone: 'Téléphone du contact',
  firstname: 'Prénom',
  lastname: 'Nom de famille',
  amount: 'Montant',
  quantity: 'Quantité',
  km: 'Kilométrage',
  date: 'Date (AAAA-MM-JJ)',
  spent_at: 'Date (AAAA-MM-JJ)',
}
const LONG = ['body', 'description', 'note', 'notes']

export interface EditableField {
  key: string
  label: string
  value: string
  type: 'text' | 'number' | 'textarea'
}

export function editableFields(item: Pick<OutboxItem, 'payload'>): EditableField[] {
  return Object.entries(item.payload)
    .filter(([key, value]) => key in LABELS && (typeof value === 'string' || typeof value === 'number'))
    .map(([key, value]) => ({ key, label: LABELS[key]!, value: String(value), type: typeof value === 'number' ? 'number' : LONG.includes(key) ? 'textarea' : 'text' }))
}

/** Seulement ce qui a changé, avec le type d'origine ; un nombre illisible est ignoré. */
export function editedPayload(item: Pick<OutboxItem, 'payload'>, values: Record<string, string>): Record<string, unknown> {
  const changes: Record<string, unknown> = {}
  for (const field of editableFields(item)) {
    const next = values[field.key]?.trim()
    if (next === undefined || next === field.value) continue
    if (field.type === 'number') {
      const n = Number(next.replace(/\s/g, '').replace(',', '.'))
      if (next && Number.isFinite(n)) changes[field.key] = n
    } else changes[field.key] = next
  }
  return changes
}
