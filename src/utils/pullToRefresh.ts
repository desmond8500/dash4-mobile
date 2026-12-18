export type RefreshResult = { kind: 'done' } | { kind: 'offline' } | { kind: 'error'; message: string }

/**
 * Lance l'actualisation d'un écran sans jamais lever d'erreur (le geste doit toujours
 * se refermer). Hors ligne, rien n'est demandé au serveur.
 */
export async function runRefresh(refresh: () => Promise<unknown>, online: boolean): Promise<RefreshResult> {
  if (!online) return { kind: 'offline' }
  try {
    await refresh()
    return { kind: 'done' }
  } catch (e) {
    return { kind: 'error', message: e instanceof Error ? e.message : String(e) }
  }
}
