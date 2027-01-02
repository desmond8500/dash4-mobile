import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { kv, onWipe } from '@/offline/db'
import { plain } from '@/offline/collection'
import { reducePhoto } from '@/utils/photo'

const ITEMS_KEY = 'drafts.items'
const PHOTO_PREFIX = 'drafts.photo.'

export interface DraftPhoto {
  key: string
  /** Endroit du formulaire où la photo a été prise (clé de section, `general`…). */
  slot: string
}

/** Saisie pas encore enregistrée, gardée sur ce téléphone seulement. */
export interface FormDraft<T = unknown> {
  id: string
  kind: 'journal'
  /** Fiche en cours de modification ; null : création. */
  recordId: number | null
  /** `updated_at` de la fiche à l'ouverture, pour savoir si elle a changé entre-temps. */
  baseUpdatedAt: string | null
  title: string
  form: T
  photos: DraftPhoto[]
  updatedAt: number
}

/**
 * Brouillons des formulaires : texte et photos gardés au fil de la saisie. Rien n'est envoyé d'ici :
 * à l'enregistrement, les photos passent par `uploads.keep()`, et le brouillon n'est effacé qu'ensuite.
 */
export const useDraftsStore = defineStore('drafts', () => {
  const items = ref<Record<string, FormDraft>>({})
  const list = computed(() => Object.values(items.value).sort((a, b) => b.updatedAt - a.updatedAt))
  const count = computed(() => list.value.length)
  let loading: Promise<void> | null = null
  /** Change quand les données du téléphone sont effacées : un formulaire resté ouvert ne doit plus rien écrire. */
  let epoch = 0
  const currentEpoch = () => epoch

  // Écritures l'une après l'autre : un enregistrement en retard ne fait pas revenir un brouillon effacé
  let queue: Promise<unknown> = Promise.resolve()
  function inOrder<R>(run: () => Promise<R>): Promise<R> {
    const result = queue.then(run)
    queue = result.catch(() => undefined)
    return result
  }

  function load(): Promise<void> {
    loading ??= inOrder(async () => {
      items.value = (await kv.get<Record<string, FormDraft>>(ITEMS_KEY)) ?? {}
      // Photos sans brouillon (application fermée au mauvais moment)
      const used = new Set(list.value.flatMap((d) => d.photos.map((p) => PHOTO_PREFIX + p.key)))
      for (const key of await kv.keys(PHOTO_PREFIX)) if (!used.has(key)) await kv.delete(key)
    }).catch((e) => {
      loading = null
      throw e
    })
    return loading
  }

  async function save(draft: FormDraft, at = epoch): Promise<void> {
    await load()
    const copy = plain(draft)
    await inOrder(async () => {
      if (at !== epoch) return
      const before = items.value[copy.id]?.photos ?? []
      const next = { ...items.value, [copy.id]: copy }
      await kv.set(ITEMS_KEY, plain(next))
      items.value = next
      for (const p of before) if (!copy.photos.some((x) => x.key === p.key)) await kv.delete(PHOTO_PREFIX + p.key)
    })
  }

  /** L'original d'abord, réduit ensuite : la photo est gardée même si l'application est fermée entre les deux. */
  async function putPhoto(key: string, photo: Blob, at = epoch): Promise<void> {
    await load()
    await inOrder(async () => {
      if (at === epoch) await kv.set(PHOTO_PREFIX + key, photo)
    })
    void reducePhoto(photo)
      .then((reduced) => inOrder(async () => {
        if (reduced !== photo && at === epoch && (await kv.get(PHOTO_PREFIX + key))) await kv.set(PHOTO_PREFIX + key, reduced)
      }))
      .catch(() => undefined)
  }

  /** Photos d'un brouillon ; celles qui n'ont pas pu être gardées sont ignorées. */
  async function photosOf(draft: FormDraft): Promise<Array<DraftPhoto & { blob: Blob }>> {
    const found = await Promise.all(draft.photos.map(async (p) => ({ ...p, blob: await kv.get<Blob>(PHOTO_PREFIX + p.key) })))
    return found.filter((p): p is DraftPhoto & { blob: Blob } => !!p.blob)
  }

  async function remove(id: string): Promise<void> {
    await load()
    await inOrder(async () => {
      const draft = items.value[id]
      if (!draft) return
      const next = { ...items.value }
      delete next[id]
      await kv.set(ITEMS_KEY, plain(next))
      items.value = next
      for (const p of draft.photos) await kv.delete(PHOTO_PREFIX + p.key)
    })
  }

  const find = (id: string) => items.value[id]
  const forRecord = (kind: FormDraft['kind'], recordId: number) => list.value.find((d) => d.kind === kind && d.recordId === recordId)

  onWipe(() => {
    epoch++
    items.value = {}
    loading = null
  })

  return { items, list, count, currentEpoch, load, save, putPhoto, photosOf, remove, find, forRecord }
})
