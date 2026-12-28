/**
 * Plans DashCAD sur le téléphone. Un enregistrement part dans la file d'attente (`PUT plans/{id}/cad`, conflit → copie
 * sur le serveur, rien n'est perdu) ; la dernière version enregistrée reste sur le téléphone jusqu'à son envoi.
 */

/** Version enregistrée sur le téléphone, pas encore reçue par le serveur. */
export interface PendingCad {
  doc: string
  name: string
  /** Révision ouverte au départ (celle du serveur). */
  base_revision: number
  /** Action de la file d'attente qui l'envoie. */
  outboxId: string
  savedAt: number
}

export const pendingCadKey = (planId: number) => `sites.plancad.pending.${planId}`

/**
 * Version à ouvrir : celle du téléphone si son envoi attend encore, sinon celle du serveur.
 * `stillPending` : l'action d'envoi est toujours dans la file.
 */
export function cadToOpen(pending: PendingCad | null, stillPending: boolean, serverDoc: string | null): { doc: string | null; local: boolean } {
  if (pending && stillPending) return { doc: pending.doc, local: true }
  return { doc: serverDoc, local: false }
}

/**
 * Révision de départ d'un nouvel enregistrement : un enregistrement encore en attente (non envoyé) est remplacé par le
 * nouveau, qui garde sa révision de départ ; sinon, la révision du serveur.
 */
export function cadBaseRevision(pending: PendingCad | null, replaceable: boolean, serverRevision: number): number {
  return pending && replaceable ? pending.base_revision : serverRevision
}
