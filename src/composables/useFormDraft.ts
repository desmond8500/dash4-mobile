import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { useDraftsStore, type FormDraft } from '@/stores/drafts'

export const DRAFT_DELAY_MS = 500

export interface FormPhoto {
  key: string
  file: Blob
  url: string
  slot: string
}

/**
 * Brouillon automatique d'un formulaire : gardé une demi-seconde après chaque changement, et tout de suite
 * quand l'application passe en arrière-plan (appareil photo, appel) ou que l'écran se ferme.
 * Un formulaire ouvert puis laissé tel quel ne laisse pas de brouillon.
 */
export function useFormDraft<T>(options: { kind: FormDraft['kind']; form: Ref<T>; photos: Ref<FormPhoto[]>; title: () => string }) {
  const store = useDraftsStore()
  const epoch = store.currentEpoch()
  const savedAt = ref<number | null>(null)
  const failed = ref(false)
  let current: Pick<FormDraft, 'id' | 'recordId' | 'baseUpdatedAt'> | null = null
  /** Contenu de départ ; null pour un brouillon repris, qui a toujours quelque chose à garder. */
  let baseline: string | null = null
  let last = ''
  let timer: ReturnType<typeof setTimeout> | null = null

  const snapshot = () => JSON.stringify([options.form.value, options.photos.value.map((p) => [p.key, p.slot])])

  /** À appeler une fois le formulaire rempli. */
  function start(from: { draft?: FormDraft; recordId?: number; baseUpdatedAt?: string | null } = {}): void {
    const { draft } = from
    current = draft
      ? { id: draft.id, recordId: draft.recordId, baseUpdatedAt: draft.baseUpdatedAt }
      : { id: globalThis.crypto.randomUUID(), recordId: from.recordId ?? null, baseUpdatedAt: from.baseUpdatedAt ?? null }
    last = snapshot()
    baseline = draft ? null : last
    savedAt.value = draft?.updatedAt ?? null
  }

  /** Garde le brouillon maintenant. Vrai : il y a un brouillon sur le téléphone. */
  async function flush(): Promise<boolean> {
    if (timer) clearTimeout(timer)
    timer = null
    if (!current) return false
    const now = snapshot()
    if (now === last && !failed.value) return savedAt.value !== null
    const { id } = current
    try {
      if (now === baseline) {
        await store.remove(id)
        savedAt.value = null
      } else {
        const updatedAt = Date.now()
        await store.save({ ...current, kind: options.kind, title: options.title(), form: options.form.value, photos: options.photos.value.map(({ key, slot }) => ({ key, slot })), updatedAt }, epoch)
        savedAt.value = updatedAt
      }
      last = now
      failed.value = false
    } catch {
      // Téléphone plein : la saisie reste à l'écran, l'utilisateur est prévenu
      failed.value = true
    }
    return savedAt.value !== null
  }

  async function addPhoto(file: Blob, slot: string): Promise<void> {
    const photo: FormPhoto = { key: globalThis.crypto.randomUUID(), file, url: URL.createObjectURL(file), slot }
    options.photos.value.push(photo)
    try {
      await store.putPhoto(photo.key, file, epoch)
    } catch {
      failed.value = true
      return
    }
    await flush()
  }

  /** Le formulaire va montrer autre chose : le brouillon gardé reste tel quel jusqu'au prochain `start`. */
  function pause(): void {
    if (timer) clearTimeout(timer)
    timer = null
    current = null
    savedAt.value = null
  }

  /** Saisie enregistrée ou abandonnée : plus de brouillon. */
  async function discard(): Promise<void> {
    if (timer) clearTimeout(timer)
    timer = null
    const id = current?.id
    current = null
    savedAt.value = null
    if (id) await store.remove(id)
  }

  watch([options.form, options.photos], () => {
    if (!current) return
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void flush(), DRAFT_DELAY_MS)
  }, { deep: true })

  const onVisibility = () => {
    if (document.visibilityState === 'hidden') void flush()
  }
  onMounted(() => document.addEventListener('visibilitychange', onVisibility))
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibility)
    void flush()
  })

  return { start, flush, pause, addPhoto, discard, savedAt, failed }
}
