import type { Directive } from 'vue'

/**
 * Masonry layout on a CSS grid: each child spans as many small rows as its
 * height needs, so cards of different heights pack without holes while the
 * reading order stays left to right. Column spans (e.g. `.wide`) still work.
 *
 * Usage: `<div v-masonry class="grid">` with `grid-auto-rows: <unit>` and a
 * `row-gap` in the CSS (the directive sets `--masonry-row` if missing).
 */

const ROW = 4 // px, height of one implicit grid row

interface State {
  resize: ResizeObserver
  mutation: MutationObserver
  frame: number
}

const states = new WeakMap<HTMLElement, State>()

export function rowSpan(height: number, rowGap: number, row = ROW): number {
  if (height <= 0) return 1
  return Math.max(1, Math.ceil((height + rowGap) / (row + rowGap)))
}

function layout(el: HTMLElement): void {
  const style = getComputedStyle(el)
  const gap = parseFloat(style.rowGap) || 0
  for (const child of Array.from(el.children) as HTMLElement[]) {
    if (getComputedStyle(child).display === 'none') continue
    // Measure the natural height (the span itself must not stretch the card).
    const height = child.getBoundingClientRect().height
    child.style.gridRowEnd = `span ${rowSpan(height, gap)}`
  }
}

function schedule(el: HTMLElement): void {
  const state = states.get(el)
  if (!state || state.frame) return
  state.frame = requestAnimationFrame(() => {
    state.frame = 0
    layout(el)
  })
}

function observeChildren(el: HTMLElement, resize: ResizeObserver): void {
  resize.disconnect()
  resize.observe(el)
  for (const child of Array.from(el.children)) resize.observe(child)
}

export const vMasonry: Directive<HTMLElement> = {
  mounted(el) {
    el.classList.add('masonry')
    if (typeof ResizeObserver === 'undefined' || typeof MutationObserver === 'undefined') return
    const resize = new ResizeObserver(() => schedule(el))
    const mutation = new MutationObserver(() => {
      observeChildren(el, resize)
      schedule(el)
    })
    states.set(el, { resize, mutation, frame: 0 })
    observeChildren(el, resize)
    mutation.observe(el, { childList: true })
    schedule(el)
  },
  updated(el) {
    schedule(el)
  },
  unmounted(el) {
    const state = states.get(el)
    if (!state) return
    state.resize.disconnect()
    state.mutation.disconnect()
    if (state.frame) cancelAnimationFrame(state.frame)
    states.delete(el)
  },
}
