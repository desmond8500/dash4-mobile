import { computed, ref, watch, type Ref } from 'vue'

/** Lignes ajoutées à chaque passage : assez pour remplir plusieurs écrans, sans ralentir un téléphone modeste. */
export const PROGRESSIVE_STEP = 50

/**
 * Longue liste affichée par morceaux : `visible` grandit quand on arrive en bas (`more`).
 * `reset` : ce qui ramène au début (recherche, filtre) ; un simple rafraîchissement garde la place.
 */
export function useProgressive<T>(list: Ref<T[]>, reset: () => unknown = () => null, step = PROGRESSIVE_STEP) {
  const limit = ref(step)
  watch(reset, () => (limit.value = step))
  const visible = computed(() => list.value.slice(0, limit.value))
  const hasMore = computed(() => list.value.length > limit.value)
  const more = () => {
    limit.value += step
  }
  return { visible, hasMore, more }
}
