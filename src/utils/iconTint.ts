import { tintPixels } from '@dash4/shared'

/**
 * Icônes image à couleur modifiable : l'image est redessinée dans la couleur choisie (teinte et saturation),
 * en gardant les écarts de clarté de l'original (ombres, reflets). Résultats gardés en cache.
 */

const SIZE = 256
const canvases = new WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>()
const urls = new Map<string, Promise<string>>()

/** Image recolorée sur un canevas (aperçu PDF, et base des URL ci-dessous). */
export function tintCanvas(img: HTMLImageElement, color: string): HTMLCanvasElement {
  let byColor = canvases.get(img)
  if (!byColor) canvases.set(img, (byColor = new Map()))
  const cached = byColor.get(color)
  if (cached) return cached
  const w0 = img.naturalWidth || SIZE
  const h0 = img.naturalHeight || SIZE
  const scale = SIZE / Math.max(w0, h0)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w0 * scale))
  canvas.height = Math.max(1, Math.round(h0 * scale))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
  tintPixels(data.data, color)
  ctx.putImageData(data, 0, 0)
  byColor.set(color, canvas)
  return canvas
}

function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image()
  img.src = src
  return img.decode().then(() => img)
}

/** URL d'objet de l'image recolorée, pour une balise <img>. */
export function tintedImageUrl(src: string, color: string): Promise<string> {
  const key = `${src}|${color}`
  let promise = urls.get(key)
  if (!promise) {
    promise = loadImage(src).then(
      (img) =>
        new Promise<string>((resolve, reject) =>
          tintCanvas(img, color).toBlob((b) => (b ? resolve(URL.createObjectURL(b)) : reject(new Error('Icône impossible à recolorer.'))), 'image/png'),
        ),
    )
    urls.set(key, promise)
    promise.catch(() => urls.delete(key))
  }
  return promise
}
