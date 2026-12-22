import { Capacitor } from '@capacitor/core'

/** Dossier temporaire des fichiers ouverts avec une autre application : vidé à chaque ouverture et au démarrage. */
const FOLDER = 'dash4-ouverture'

const EXTENSIONS: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'text/plain': 'txt', 'text/csv': 'csv' }

/** Nom de fichier accepté partout, avec une extension (Android choisit l'application d'après elle). */
export function safeFileName(name: string, type: string): string {
  const clean = name.replace(/[\\/:*?"<>|#%\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(-120) || 'document'
  const extension = EXTENSIONS[type.split(';')[0]!.trim()]
  return /\.[a-z0-9]{2,5}$/i.test(clean) || !extension ? clean : `${clean}.${extension}`
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

/** Retire les copies laissées par la dernière ouverture (un fichier temporaire peut avoir expiré). */
export async function clearOpenedFiles(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  const { Directory, Filesystem } = await import('@capacitor/filesystem')
  await Filesystem.rmdir({ path: FOLDER, directory: Directory.Cache, recursive: true }).catch(() => undefined)
}

/**
 * Ouvre un PDF ou un document. Dans l'application Android, l'écran intégré ne sait pas afficher un PDF :
 * le fichier est confié au lecteur du téléphone. Dans un navigateur : nouvel onglet.
 */
export async function openBlob(blob: Blob, name = 'document'): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    return
  }
  const fileName = safeFileName(typeof File !== 'undefined' && blob instanceof File && blob.name ? blob.name : name, blob.type)
  const [{ Directory, Filesystem }, { FileViewer }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/file-viewer')])
  await clearOpenedFiles()
  const { uri } = await Filesystem.writeFile({ path: `${FOLDER}/${fileName}`, data: await toBase64(blob), directory: Directory.Cache, recursive: true })
  try {
    await FileViewer.openDocumentFromLocalPath({ path: uri })
  } catch {
    throw new Error("Aucune application de ce téléphone ne sait ouvrir ce fichier. Installez un lecteur PDF, puis réessayez.")
  }
}
