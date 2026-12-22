import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { fitWithin, reducePhoto } from '../src/utils/photo'
import { editableFields, editedPayload } from '../src/utils/syncEdit'
import { useProgressive } from '../src/composables/useProgressive'
import { safeFileName } from '../src/utils/openBlob'

describe('photos, corrections et longues listes', () => {
  it('réduit sans agrandir ni déformer', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 2000, height: 1500 })
    expect(fitWithin(3000, 4000)).toEqual({ width: 1500, height: 2000 })
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 })
  })

  it('garde l’original léger, ou illisible par le téléphone', async () => {
    const light = new Blob(['x'], { type: 'image/jpeg' })
    expect(await reducePhoto(light)).toBe(light)
    const pdf = new Blob([new Uint8Array(900_000)], { type: 'application/pdf' })
    expect(await reducePhoto(pdf)).toBe(pdf)
  })

  it('propose les champs simples et ne renvoie que les changements', () => {
    const item = { payload: { title: 'A', amount: 1000, client_uuid: 'u', lines: [], note: null } }
    expect(editableFields(item).map((f) => f.key)).toEqual(['title', 'amount'])
    expect(editedPayload(item, { title: 'B', amount: '1 500' })).toEqual({ title: 'B', amount: 1500 })
    expect(editedPayload(item, { title: 'A', amount: 'abc' })).toEqual({})
  })

  it('affiche la suite d’une longue liste au défilement', () => {
    const { visible, hasMore, more } = useProgressive(ref(Array.from({ length: 120 }, (_, i) => i)))
    expect(visible.value).toHaveLength(50)
    more()
    more()
    expect(visible.value).toHaveLength(120)
    expect(hasMore.value).toBe(false)
  })

  it('donne un nom de fichier que le téléphone sait ouvrir', () => {
    expect(safeFileName('Rapport : pose/caméras', 'application/pdf')).toBe('Rapport pose caméras.pdf')
    expect(safeFileName('plan.pdf', 'application/pdf')).toBe('plan.pdf')
    expect(safeFileName('', 'image/jpeg')).toBe('document.jpg')
  })
})
