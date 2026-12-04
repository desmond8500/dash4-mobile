import type { Equipment, EquipmentStatus } from '@dash4/shared'
import { normalize } from '@/offline/collection'

/** Recherche dans un équipement : nom, type, modèle, n° de série et caractéristiques (adresse IP…). */
export function equipmentMatches(e: Equipment, query: string): boolean {
  const q = normalize(query)
  if (!q) return true
  const fields = [e.name, e.type, e.model, e.serial_number, ...e.characteristics.flatMap((c) => [c.label, c.value])]
  return fields.some((f) => normalize(f).includes(q))
}

export function statusColor(status: EquipmentStatus): string {
  return ({ planned: 'medium', installed: 'primary', commissioned: 'success', faulty: 'danger', removed: 'dark' } as const)[status]
}

/** Le plan gardé sur le téléphone sert s'il est à jour, ou s'il n'y a pas de réseau. */
export function canUseCachedPlan(cached: { updated_at: string | null } | null | undefined, plan: { updated_at: string | null }, online: boolean): boolean {
  return !!cached && (cached.updated_at === plan.updated_at || !online)
}

/**
 * N° de série lu dans un code-barres ou un QR code. Une étiquette porte souvent plusieurs informations
 * (« MODEL:DS-2CD… SN:FD1234567 », une ligne par champ, ou une adresse ?sn=…) : on garde la valeur du n° de série
 * quand elle est repérable, sinon tout le code (première ligne non vide), limité à 255 caractères.
 */
export function serialFromCode(raw: string): string {
  const text = raw.replace(/\u0000/g, '').trim()
  const labelled = text.match(/(?:^|[\s;,|&?])(?:s\/?n|serial(?:[\s_-]?(?:no|number|num))?|n°\s*(?:de\s*)?s[ée]rie)(?:\s*[:=#]\s*|\s+)([A-Za-z0-9][A-Za-z0-9._\-/]*)/i)
  if (labelled?.[1]) return labelled[1].slice(0, 255)
  const firstLine = text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? ''
  return firstLine.slice(0, 255)
}
