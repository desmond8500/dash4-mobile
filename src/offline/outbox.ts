import { MAX_SERVER_ERRORS, SERVER_RETRY_MS, failureKind, failureMessage } from './retry'

/**
 * File d'attente des actions faites hors ligne.
 *
 * Chaque action garde un identifiant unique (`id`), envoyé à l'API sous le nom `client_uuid` :
 * si un envoi est répété (réseau coupé au mauvais moment), l'API reconnaît l'action et ne crée pas de doublon.
 * Les actions sont envoyées dans l'ordre où elles ont été faites.
 */

export interface OutboxItem {
  /** Identifiant unique de l'action, envoyé comme `client_uuid`. */
  id: string
  /** Type d'action, pour l'affichage (ex. « report », « client_request »). */
  type: string
  /** Libellé affiché dans l'écran de synchronisation. */
  label: string
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  path: string
  payload: Record<string, unknown>
  createdAt: number
  attempts: number
  /** Erreurs internes du serveur de suite. */
  serverErrors?: number
  /** Action mise de côté : la raison (refusée par l'API, à corriger ou supprimer ; ou erreur du serveur). */
  lastError?: string
  /** Erreur du serveur : prochain essai automatique. Absent : refus, à relancer à la main. */
  retryAt?: number
}

/** Fiche visée par une action (« projects/7 »), ou null pour une création (« projects »). */
export function recordOf(path: string): string | null {
  return /^[\w-]+\/[^/]+/.exec(path)?.[0] ?? null
}

/**
 * Vrai si `item` doit attendre `earlier`, mise de côté avant elle : elle parle de la fiche que `earlier` crée,
 * ou elle modifie la même fiche alors que `earlier` sera renvoyée (sinon l'ancienne valeur écraserait la nouvelle).
 */
export function dependsOn(item: OutboxItem, earlier: OutboxItem): boolean {
  if (item.path.includes(earlier.id) || JSON.stringify(item.payload).includes(earlier.id)) return true
  const record = recordOf(item.path)
  return earlier.retryAt !== undefined && record !== null && record === recordOf(earlier.path)
}

export interface OutboxStore {
  all(): Promise<OutboxItem[]>
  put(item: OutboxItem): Promise<void>
  delete(id: string): Promise<void>
  clear(): Promise<void>
}

export type SendFn = (item: OutboxItem) => Promise<unknown>

export interface FlushResult {
  sent: number
  failed: number
  /** Vrai si l'envoi s'est arrêté faute de réseau ou de session valide. */
  interrupted: boolean
}

export function newClientUuid(): string {
  return globalThis.crypto.randomUUID()
}

export function createOutbox(store: OutboxStore, send: SendFn) {
  let flushing: Promise<FlushResult> | null = null
  let lastCreatedAt = 0

  async function enqueue(
    action: Pick<OutboxItem, 'type' | 'label' | 'method' | 'path' | 'payload'>,
  ): Promise<OutboxItem> {
    const id = newClientUuid()
    const item: OutboxItem = {
      ...action,
      id,
      // client_uuid seulement pour une création : l'API le refuse sur une modification
      payload: action.method === 'POST' ? { ...action.payload, client_uuid: id } : { ...action.payload },
      // Toujours croissant : deux actions dans la même milliseconde gardent leur ordre
      createdAt: (lastCreatedAt = Math.max(Date.now(), lastCreatedAt + 1)),
      attempts: 0,
    }
    await store.put(item)
    return item
  }

  async function flushOnce(): Promise<FlushResult> {
    const result: FlushResult = { sent: 0, failed: 0, interrupted: false }

    const aside: OutboxItem[] = []

    for (const item of await store.all()) {
      const waiting = item.lastError !== undefined && !(item.retryAt !== undefined && item.retryAt <= Date.now())
      if (waiting || aside.some((earlier) => dependsOn(item, earlier))) {
        aside.push(item)
        continue
      }
      try {
        await send(item)
        await store.delete(item.id)
        result.sent++
      } catch (error) {
        const kind = failureKind(error)
        const serverErrors = kind === 'server' ? (item.serverErrors ?? 0) + 1 : 0
        const next: OutboxItem = { ...item, attempts: item.attempts + 1, serverErrors }

        if (kind === 'later' || (kind === 'server' && serverErrors < MAX_SERVER_ERRORS)) {
          // Pas de réseau, session expirée ou serveur indisponible : on réessaiera, dans le même ordre
          await store.put(next)
          result.interrupted = true
          break
        }

        // Refusée par l'API, ou erreur du serveur qui se répète : mise de côté, les suivantes partent
        next.lastError = failureMessage(error)
        if (kind === 'server') next.retryAt = Date.now() + SERVER_RETRY_MS
        else delete next.retryAt
        await store.put(next)
        aside.push(next)
        result.failed++
      }
    }

    return result
  }

  /** Envoie les actions en attente. Un seul envoi à la fois. */
  function flush(): Promise<FlushResult> {
    flushing ??= flushOnce().finally(() => {
      flushing = null
    })
    return flushing
  }

  /** Remet une action mise de côté dans la file, avec un contenu corrigé si besoin. */
  async function retry(id: string, payload?: Record<string, unknown>): Promise<void> {
    const item = (await store.all()).find((i) => i.id === id)
    if (!item) return
    const { lastError: _lastError, retryAt: _retryAt, ...rest } = item
    await store.put({ ...rest, serverErrors: 0, payload: payload ? { ...item.payload, ...payload } : item.payload })
  }

  return {
    enqueue,
    flush,
    retry,
    all: () => store.all(),
    remove: (id: string) => store.delete(id),
    clear: () => store.clear(),
  }
}

export type Outbox = ReturnType<typeof createOutbox>
