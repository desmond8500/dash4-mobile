import { describe, expect, it } from 'vitest'
import { rowSpan } from '@/directives/masonry'

describe('rowSpan', () => {
  it('covers the card height with 4 px rows and the row gap', () => {
    // 16 px gap: n rows = 4n + 16(n-1) px ; 100 px of card + 16 → ceil(116 / 20) = 6 → 104 px
    expect(rowSpan(100, 16)).toBe(6)
    expect(rowSpan(104, 16)).toBe(6)
    expect(rowSpan(105, 16)).toBe(7)
  })

  it('never returns less than one row', () => {
    expect(rowSpan(0, 16)).toBe(1)
    expect(rowSpan(2, 0)).toBe(1)
  })
})
