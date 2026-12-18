import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTrackedFetch, resetLoading, slowLoading, SLOW_AFTER_MS, verySlowLoading, VERY_SLOW_AFTER_MS } from '@/services/loading'
import { runRefresh } from '@/utils/pullToRefresh'

function deferred(): { promise: Promise<Response>; resolve: () => void; reject: () => void } {
  let resolve!: () => void
  let reject!: () => void
  const promise = new Promise<Response>((res, rej) => {
    resolve = () => res(new Response('{}'))
    reject = () => rej(new TypeError('Failed to fetch'))
  })
  return { promise, resolve, reject }
}

describe('indicateur de chargement lent', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetLoading()
  })
  afterEach(() => vi.useRealTimers())

  it("n'affiche rien pour une réponse rapide", async () => {
    const d = deferred()
    const f = createTrackedFetch(() => d.promise)
    const p = f('/api/clients')
    vi.advanceTimersByTime(SLOW_AFTER_MS - 50)
    d.resolve()
    await p
    vi.advanceTimersByTime(VERY_SLOW_AFTER_MS)
    expect(slowLoading.value).toBe(false)
    expect(verySlowLoading.value).toBe(false)
  })

  it('affiche la barre puis le message quand la réponse tarde, et les retire à la fin', async () => {
    const d = deferred()
    const f = createTrackedFetch(() => d.promise)
    const p = f('/api/clients')
    vi.advanceTimersByTime(SLOW_AFTER_MS)
    expect(slowLoading.value).toBe(true)
    expect(verySlowLoading.value).toBe(false)
    vi.advanceTimersByTime(VERY_SLOW_AFTER_MS)
    expect(verySlowLoading.value).toBe(true)
    d.resolve()
    await p
    expect(slowLoading.value).toBe(false)
    expect(verySlowLoading.value).toBe(false)
  })

  it('se retire aussi quand la lecture échoue (hors ligne)', async () => {
    const d = deferred()
    const f = createTrackedFetch(() => d.promise)
    const p = f('/api/clients')
    vi.advanceTimersByTime(SLOW_AFTER_MS)
    expect(slowLoading.value).toBe(true)
    d.reject()
    await expect(p).rejects.toThrow()
    expect(slowLoading.value).toBe(false)
  })

  it('reste affichée tant qu’une des lectures est en cours', async () => {
    const a = deferred()
    const b = deferred()
    const queue = [a.promise, b.promise]
    const f = createTrackedFetch(() => queue.shift()!)
    const pa = f('/api/a')
    const pb = f('/api/b')
    vi.advanceTimersByTime(SLOW_AFTER_MS)
    a.resolve()
    await pa
    expect(slowLoading.value).toBe(true)
    b.resolve()
    await pb
    expect(slowLoading.value).toBe(false)
  })

  it('ignore les envois (POST, PATCH…)', async () => {
    const d = deferred()
    const f = createTrackedFetch(() => d.promise)
    const p = f('/api/clients', { method: 'POST' })
    vi.advanceTimersByTime(VERY_SLOW_AFTER_MS)
    expect(slowLoading.value).toBe(false)
    d.resolve()
    await p
  })
})

describe('tirer pour actualiser', () => {
  it("hors ligne, ne demande rien au serveur", async () => {
    const refresh = vi.fn(async () => undefined)
    expect(await runRefresh(refresh, false)).toEqual({ kind: 'offline' })
    expect(refresh).not.toHaveBeenCalled()
  })

  it('actualise avec le réseau', async () => {
    const refresh = vi.fn(async () => undefined)
    expect(await runRefresh(refresh, true)).toEqual({ kind: 'done' })
    expect(refresh).toHaveBeenCalledOnce()
  })

  it("rend l'erreur sans la lever (le geste se referme toujours)", async () => {
    expect(await runRefresh(async () => { throw new Error('Serveur indisponible') }, true)).toEqual({ kind: 'error', message: 'Serveur indisponible' })
  })
})
