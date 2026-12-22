/** Plus grand côté d'une photo envoyée : assez pour lire une plaque ou une étiquette, 5 à 10 fois plus léger que l'original. */
export const PHOTO_MAX_SIDE = 2000
export const PHOTO_QUALITY = 0.8
/** En dessous, la photo part telle quelle. */
export const PHOTO_LIGHT_BYTES = 600 * 1024

/** Dimensions réduites pour tenir dans `max`, sans jamais agrandir. */
export function fitWithin(width: number, height: number, max = PHOTO_MAX_SIDE): { width: number; height: number } {
  const ratio = Math.min(1, max / Math.max(width, height, 1))
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) }
}

/**
 * Photo réduite avant d'être gardée sur le téléphone puis envoyée (JPEG, orientation respectée).
 * L'original est gardé s'il est déjà léger, si ce n'est pas une photo ou si le téléphone ne sait pas la lire.
 */
export async function reducePhoto(photo: Blob): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(photo.type) || photo.size <= PHOTO_LIGHT_BYTES || typeof createImageBitmap === 'undefined') return photo
  try {
    const bitmap = await createImageBitmap(photo, { imageOrientation: 'from-image' })
    const size = fitWithin(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const context = canvas.getContext('2d')
    if (!context) return photo
    // Un PNG transparent deviendrait noir en JPEG
    context.fillStyle = '#fff'
    context.fillRect(0, 0, size.width, size.height)
    context.drawImage(bitmap, 0, 0, size.width, size.height)
    bitmap.close()
    const reduced = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', PHOTO_QUALITY))
    return reduced && reduced.size < photo.size ? reduced : photo
  } catch {
    return photo
  }
}
