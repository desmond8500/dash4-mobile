import { ApiError } from '@dash4/shared'

/**
 * Que faire d'un envoi qui échoue ?
 *  - « later »   : réseau absent, session expirée, trop d'appels, serveur en maintenance → même envoi plus tard, rien n'est perdu ;
 *  - « server »  : erreur interne du serveur → on réessaie quelques fois, puis on met l'envoi de côté sans bloquer les autres ;
 *  - « refused » : l'API refuse (champ invalide, droit retiré, fiche supprimée) → à corriger ou à supprimer par l'utilisateur.
 */
export type FailureKind = 'later' | 'server' | 'refused'

export function failureKind(error: unknown): FailureKind {
  // Le client transforme déjà toute coupure en ApiError 0 : une autre erreur vient de l'envoi lui-même (fichier illisible…)
  if (!(error instanceof ApiError)) return 'server'
  if ([0, 401, 408, 429, 502, 503, 504].includes(error.status)) return 'later'
  return error.status >= 500 ? 'server' : 'refused'
}

/** Essais avant de mettre de côté un envoi qui provoque une erreur du serveur. */
export const MAX_SERVER_ERRORS = 5
/** Un envoi mis de côté pour une erreur du serveur est retenté tout seul après ce délai. */
export const SERVER_RETRY_MS = 30 * 60_000

/** Message d'un envoi mis de côté. */
export function failureMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status >= 500) return 'Erreur du serveur : nouvel essai automatique dans 30 minutes.'
    if (error.status === 413) return 'Fichier trop lourd pour le serveur.'
    return Object.values(error.errors)[0]?.[0] ?? error.message
  }
  return 'Envoi impossible depuis ce téléphone : nouvel essai automatique dans 30 minutes.'
}
