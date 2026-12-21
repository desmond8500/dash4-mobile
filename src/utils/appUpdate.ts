/** Dernière application Android publiée, renvoyée par `GET app/mobile-version`. */
export interface LatestApp {
  version: string
  build: number
  url: string
  published_at: string | null
}

/** Délai minimum entre deux vérifications automatiques (au démarrage, au retour au premier plan). */
export const CHECK_INTERVAL_MS = 60 * 60 * 1000

/** Vrai si la version publiée est plus récente que celle installée (numéro de build Android). */
export function isNewer(latest: Pick<LatestApp, 'build'> | null, installedBuild: number | null): boolean {
  return !!latest && installedBuild != null && Number.isFinite(installedBuild) && latest.build > installedBuild
}

/** Faut-il vérifier maintenant ? (toujours si on le demande, sinon au plus une fois par heure) */
export function shouldCheck(lastCheckedAt: number | null, now: number, force = false): boolean {
  return force || lastCheckedAt == null || now - lastCheckedAt >= CHECK_INTERVAL_MS
}

/** Le bandeau s'affiche pour une version plus récente, sauf si « Plus tard » a été choisi pour celle-ci. */
export function showUpdateBanner(latest: LatestApp | null, installedBuild: number | null, dismissedBuild: number | null): boolean {
  return isNewer(latest, installedBuild) && latest!.build !== dismissedBuild
}
