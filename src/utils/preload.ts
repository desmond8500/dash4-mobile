/** Éléments à recharger : jamais préchargés, ou modifiés depuis (`updated_at` différent). */
export function changedItems<T extends { id: number; updated_at?: string | null }>(seen: Record<string, string | null>, prefix: string, items: T[]): T[] {
  return items.filter((item) => {
    const key = `${prefix}.${item.id}`
    return !(key in seen) || seen[key] !== (item.updated_at ?? null)
  })
}

/** « 12,4 Mo ». */
export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(0, Math.round(bytes / 1024))} Ko`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`
  return `${(bytes / 1024 ** 3).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Go`
}

/** Charge des photos pour que le service de cache les garde (lisibles hors ligne ensuite). */
export async function warmImages(urls: string[], concurrency = 4): Promise<void> {
  const queue = [...new Set(urls)]
  const one = (url: string) =>
    new Promise<void>((resolve) => {
      const img = new Image()
      img.onload = () => resolve()
      img.onerror = () => resolve()
      img.src = url
    })
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (let url = queue.shift(); url; url = queue.shift()) await one(url)
    }),
  )
}

/** Une journée : délai avant de recharger ce qui n'a pas de date de modification (commentaires, contacts…). */
export const DAY_MS = 24 * 60 * 60_000

/**
 * Éléments sans date de modification fiable : à recharger s'ils n'ont jamais été préchargés,
 * ou s'ils l'ont été il y a plus de `maxAgeMs` (la date du passage est gardée sous la forme `t:<ms>`).
 */
export function staleItems<T extends { id: number }>(seen: Record<string, string | null>, prefix: string, items: T[], maxAgeMs: number, now = Date.now()): T[] {
  return items.filter((item) => {
    const value = seen[`${prefix}.${item.id}`]
    if (typeof value !== 'string' || !value.startsWith('t:')) return true
    const at = Number(value.slice(2))
    return !Number.isFinite(at) || now - at >= maxAgeMs
  })
}

/** Valeur gardée pour `staleItems`. */
export const seenAt = (now = Date.now()): string => `t:${now}`

/** Pause entre deux étapes pour rester sous la limite de l'API (120 appels par minute) : 550 ms par appel. */
export const paceFor = (calls: number): number => Math.max(0, calls) * 550

/** Identifiants distincts, sans les vides. */
export function uniqueIds(ids: Array<number | null | undefined>): number[] {
  return [...new Set(ids.filter((id): id is number => typeof id === 'number'))]
}
