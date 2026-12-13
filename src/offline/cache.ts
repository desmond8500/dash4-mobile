import { ApiError } from '@dash4/shared'
import { kv } from './db'
import { plain } from './collection'

/** Échec réseau (pas une erreur de l'API) : on se rabat sur la copie du téléphone. */
export function isNetworkError(e: unknown): boolean {
  return e instanceof ApiError ? e.status === 0 : e instanceof TypeError
}

/**
 * Donnée lue depuis l'API et gardée sur le téléphone ; hors ligne, la dernière copie.
 * `offline` : la donnée vient du téléphone (le réseau a manqué). Une erreur de l'API (droits…) remonte.
 */
export async function cachedFetch<T>(key: string, fetcher: () => Promise<T>): Promise<{ data: T | null; offline: boolean }> {
  try {
    const data = await fetcher()
    await kv.set(`cache.${key}`, plain(data))
    return { data, offline: false }
  } catch (e) {
    if (!isNetworkError(e)) throw e
    return { data: (await kv.get<T>(`cache.${key}`)) ?? null, offline: true }
  }
}

/** Copie gardée seulement (affichage immédiat avant la réponse du réseau). */
export async function cachedValue<T>(key: string): Promise<T | null> {
  return (await kv.get<T>(`cache.${key}`)) ?? null
}
