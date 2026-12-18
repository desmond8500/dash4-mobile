import { computed, ref } from 'vue'

/** Délai avant d'afficher la barre de chargement (une réponse rapide ne fait rien clignoter). */
export const SLOW_AFTER_MS = 400
/** Délai avant d'ajouter le message « Chargement des données… ». */
export const VERY_SLOW_AFTER_MS = 2500

const slowCount = ref(0)
const verySlowCount = ref(0)

/** Au moins une lecture de l'API dure depuis plus de SLOW_AFTER_MS. */
export const slowLoading = computed(() => slowCount.value > 0)
/** Au moins une lecture dure depuis plus de VERY_SLOW_AFTER_MS (réseau lent). */
export const verySlowLoading = computed(() => verySlowCount.value > 0)

/**
 * Suit une lecture en cours : appelle `done()` quand elle se termine.
 * Les compteurs ne bougent qu'après les délais, pour ne rien montrer quand la réponse est rapide.
 */
export function trackLoading(): () => void {
  let slow = false
  let verySlow = false
  const t1 = setTimeout(() => {
    slow = true
    slowCount.value++
  }, SLOW_AFTER_MS)
  const t2 = setTimeout(() => {
    verySlow = true
    verySlowCount.value++
  }, VERY_SLOW_AFTER_MS)
  let finished = false
  return () => {
    if (finished) return
    finished = true
    clearTimeout(t1)
    clearTimeout(t2)
    if (slow) slowCount.value--
    if (verySlow) verySlowCount.value--
  }
}

function isRead(input: RequestInfo | URL, init?: RequestInit): boolean {
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
  return method.toUpperCase() === 'GET'
}

/**
 * `fetch` qui signale les lectures lentes (GET seulement : les envois de la file d'attente
 * partent en arrière-plan et ont leur propre indicateur).
 */
export function createTrackedFetch(base: typeof fetch = (...args) => fetch(...args)): typeof fetch {
  return (input, init) => {
    if (!isRead(input, init)) return base(input, init)
    const done = trackLoading()
    return base(input, init).finally(done)
  }
}

/** Pour les tests. */
export function resetLoading(): void {
  slowCount.value = 0
  verySlowCount.value = 0
}
