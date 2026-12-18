import { describe, expect, it } from 'vitest'
import { evictionPlan, type FileIndex } from '../src/offline/files'
import { DAY_MS, changedItems, formatBytes, paceFor, seenAt, staleItems, uniqueIds } from '../src/utils/preload'

const entry = (key: string, size: number, usedAt: number) => ({ key, name: key, size, savedAt: 0, usedAt })

describe('hors ligne', () => {
  it('efface les fichiers les moins récemment ouverts pour tenir dans la place', () => {
    const index: FileIndex = { a: entry('a', 40, 3), b: entry('b', 40, 1), c: entry('c', 40, 2) }
    expect(evictionPlan(index, 200)).toEqual([])
    expect(evictionPlan(index, 100)).toEqual(['b'])
    expect(evictionPlan(index, 100, 50)).toEqual(['b', 'c'])
  })

  it('ne recharge que les fiches nouvelles ou modifiées', () => {
    const seen = { 'quote.1': '2026-12-01', 'quote.2': '2026-12-01', 'quote.4': null }
    const items = [
      { id: 1, updated_at: '2026-12-01' },
      { id: 2, updated_at: '2026-12-10' },
      { id: 3, updated_at: '2026-12-01' },
      { id: 4, updated_at: null },
    ]
    expect(changedItems(seen, 'quote', items).map((i) => i.id)).toEqual([2, 3])
  })

  it('écrit les tailles', () => {
    expect(formatBytes(2048)).toBe('2 Ko')
    expect(formatBytes(12.4 * 1024 * 1024)).toBe('12,4 Mo')
  })
})

describe('préchargement complet', () => {
  const now = 10 * DAY_MS
  it('recharge ce qui n’a jamais été vu ou a été vu il y a trop longtemps', () => {
    const seen = { 'c.1': seenAt(now - 1000), 'c.2': seenAt(now - DAY_MS), 'c.3': '2026-01-01T00:00:00Z', 'c.4': 't:abc' }
    const items = [1, 2, 3, 4, 5].map((id) => ({ id }))
    expect(staleItems(seen, 'c', items, DAY_MS, now).map((i) => i.id)).toEqual([2, 3, 4, 5])
    expect(staleItems(seen, 'c', items, 500, now).map((i) => i.id)).toEqual([1, 2, 3, 4, 5])
  })

  it('reste sous 120 appels par minute', () => {
    expect(60_000 / paceFor(1)).toBeLessThanOrEqual(120)
    expect(paceFor(3)).toBe(1650)
    expect(paceFor(0)).toBe(0)
  })

  it('dédoublonne les identifiants', () => {
    expect(uniqueIds([3, null, 3, undefined, 7])).toEqual([3, 7])
  })
})
