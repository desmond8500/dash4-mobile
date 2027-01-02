import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { ref } from 'vue'
import { mount } from '@vue/test-utils'

// Le Blob de jsdom ne se copie pas dans IndexedDB (celui des navigateurs, si) : on prend celui de Node
const { Blob: NodeBlob } = (await import(/* @vite-ignore */ 'node:buffer' as string)) as { Blob: typeof Blob }
vi.stubGlobal('Blob', NodeBlob)
URL.createObjectURL = () => 'blob:test'

import { useDraftsStore, type FormDraft } from '../src/stores/drafts'
import { useFormDraft, type FormPhoto } from '../src/composables/useFormDraft'
import { kv, wipeLocalData } from '../src/offline/db'
import { addParticipant, draftToResume, newJournalForm, reserveKeys, type JournalForm } from '../src/utils/journals'

const settle = () => new Promise((r) => setTimeout(r, 60))
const photo = () => new Blob(['photo'], { type: 'image/jpeg' })

/** Formulaire ouvert à l'écran. */
function open() {
  const form = ref<JournalForm>(newJournalForm('2027-01-02'))
  const photos = ref<FormPhoto[]>([])
  let draft!: ReturnType<typeof useFormDraft>
  const wrapper = mount({ setup: () => { draft = useFormDraft({ kind: 'journal', form, photos, title: () => form.value.title }); return () => null } })
  return { form, photos, draft, wrapper }
}
/** Application fermée puis rouverte : la mémoire est perdue, pas le téléphone. */
async function restart() {
  setActivePinia(createPinia())
  const store = useDraftsStore()
  await store.load()
  return store
}

beforeEach(async () => {
  setActivePinia(createPinia())
  await wipeLocalData()
})

describe('brouillons', () => {
  it('retrouve le texte et les photos après la fermeture de l’application', async () => {
    const { form, draft } = open()
    draft.start()
    form.value.title = 'Pose caméras'
    await draft.addPhoto(photo(), 'done')
    const store = await restart()
    expect(store.list).toHaveLength(1)
    expect((store.list[0]!.form as JournalForm).title).toBe('Pose caméras')
    const [kept] = await store.photosOf(store.list[0]!)
    expect(kept!.slot).toBe('done')
    expect(await kept!.blob.text()).toBe('photo')
  })

  it('garde la saisie quand l’écran se ferme, mais rien si rien n’a changé', async () => {
    const empty = open()
    empty.draft.start()
    empty.wrapper.unmount()
    await settle()
    expect((await restart()).count).toBe(0)
    const { form, draft, wrapper } = open()
    draft.start()
    form.value.summary = 'À finir'
    wrapper.unmount()
    await settle()
    expect((await restart()).count).toBe(1)
  })

  it('efface le brouillon et ses photos une fois le rapport enregistré, sans qu’il revienne', async () => {
    const { form, draft, wrapper } = open()
    draft.start()
    await draft.addPhoto(photo(), 'general')
    form.value.title = 'Dernier mot'
    void draft.flush()
    await draft.discard()
    wrapper.unmount()
    await settle()
    expect((await restart()).count).toBe(0)
    expect(await kv.keys('drafts.photo.')).toEqual([])
  })

  it('efface la copie d’une photo retirée', async () => {
    const { photos, draft } = open()
    draft.start()
    await draft.addPhoto(photo(), 'done')
    await draft.addPhoto(photo(), 'done')
    photos.value = photos.value.slice(1)
    await draft.flush()
    expect(await kv.keys('drafts.photo.')).toHaveLength(1)
  })

  it('n’écrit plus rien après la déconnexion', async () => {
    const { form, draft, wrapper } = open()
    draft.start()
    form.value.title = 'Secret'
    await draft.flush()
    await wipeLocalData()
    form.value.title = 'Secret 2'
    wrapper.unmount()
    await settle()
    expect((await restart()).count).toBe(0)
  })

  it('propose le brouillon de la même tâche ou du même projet', () => {
    const d = (id: string, recordId: number | null, form: Partial<JournalForm>) => ({ id, recordId, form }) as unknown as FormDraft
    const list = [d('modif', 9, { taskId: 1 }), d('a', null, { taskId: 1, projectId: 5 }), d('b', null, { taskId: null, projectId: 6 })]
    expect(draftToResume(list, { taskId: 1 })?.id).toBe('a')
    expect(draftToResume(list, { taskId: 2, projectId: 5 })).toBeUndefined()
    expect(draftToResume(list, { projectId: 6 })?.id).toBe('b')
    expect(draftToResume(list, { taskId: NaN, projectId: NaN })?.id).toBe('a')
  })

  it('ne réutilise pas les clés d’un brouillon repris', () => {
    const person = { user_id: null, contact_id: null, role: '', kind: 'other' as const }
    const form = { sections: [], participants: [{ ...person, name: 'Awa', key: 'p-500' }] }
    reserveKeys(form)
    expect(addParticipant(form.participants, { ...person, name: 'Modou' })[1]!.key).toBe('p-501')
  })
})
