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
