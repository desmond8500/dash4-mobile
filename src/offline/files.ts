import type { Document } from '@dash4/shared'
import { api } from '@/services/api'
import { kv } from './db'
import { isNetworkError } from './cache'

/**
 * Fichiers gardés sur le téléphone (documents joints) : ouverts une fois avec le réseau ou préchargés,
 * puis lisibles hors ligne. Taille limitée : au-delà, les moins récemment ouverts sont effacés.
 */

export interface OfflineSettings {
  /** Précharger automatiquement tout ce que le compte peut voir. */
  preload: boolean
  /** Le préchargement complet (fiches, fichiers) seulement en Wi-Fi. */
  wifiOnly: boolean
  /** Garder les documents (et les photos des pages) sur le téléphone. */
  keepFiles: boolean
  /** Place maximale des documents gardés, en Mo. */
  filesLimitMb: number
}

export const DEFAULT_OFFLINE_SETTINGS: OfflineSettings = { preload: true, wifiOnly: true, keepFiles: true, filesLimitMb: 300 }
export const FILE_LIMITS_MB = [100, 300, 1000, 3000] as const
/** Un document plus gros n'est pas gardé automatiquement (seulement ouvert). */
export const MAX_FILE_BYTES = 50 * 1024 * 1024

const SETTINGS_KEY = 'offline.settings'
const INDEX_KEY = 'files.index'
const blobKey = (key: string) => `files.blob.${key}`

export async function offlineSettings(): Promise<OfflineSettings> {
  return { ...DEFAULT_OFFLINE_SETTINGS, ...((await kv.get<OfflineSettings>(SETTINGS_KEY)) ?? {}) }
}

export async function saveOfflineSettings(settings: OfflineSettings): Promise<void> {
  await kv.set(SETTINGS_KEY, { ...settings })
}

export interface FileEntry {
  key: string
  name: string
  size: number
  savedAt: number
  usedAt: number
}

export type FileIndex = Record<string, FileEntry>

/** Clés à effacer pour que `incoming` octets tiennent sous la limite (les moins récemment utilisés d'abord). */
export function evictionPlan(index: FileIndex, limitBytes: number, incoming = 0): string[] {
  let total = Object.values(index).reduce((n, f) => n + f.size, 0) + incoming
  const out: string[] = []
  for (const f of Object.values(index).sort((a, b) => a.usedAt - b.usedAt)) {
    if (total <= limitBytes) break
    out.push(f.key)
    total -= f.size
  }
  return out
}

async function readIndex(): Promise<FileIndex> {
  return (await kv.get<FileIndex>(INDEX_KEY)) ?? {}
}

export async function filesUsage(): Promise<{ count: number; bytes: number }> {
  const files = Object.values(await readIndex())
  return { count: files.length, bytes: files.reduce((n, f) => n + f.size, 0) }
}

export async function isFileKept(key: string): Promise<boolean> {
  return !!(await readIndex())[key]
}

/** Garde un fichier (en respectant la limite) ; faux s'il n'est pas gardé. */
export async function keepFile(key: string, name: string, blob: Blob): Promise<boolean> {
  const settings = await offlineSettings()
  const limit = settings.filesLimitMb * 1024 * 1024
  if (!settings.keepFiles || blob.size > MAX_FILE_BYTES || blob.size > limit) return false
  const index = await readIndex()
  delete index[key]
  for (const k of evictionPlan(index, limit, blob.size)) {
    await kv.delete(blobKey(k))
    delete index[k]
  }
  await kv.set(blobKey(key), blob)
  const now = Date.now()
  index[key] = { key, name, size: blob.size, savedAt: now, usedAt: now }
  await kv.set(INDEX_KEY, index)
  return true
}

export async function keptFile(key: string): Promise<Blob | null> {
  const blob = (await kv.get<Blob>(blobKey(key))) ?? null
  if (blob) {
    const index = await readIndex()
    if (index[key]) {
      index[key] = { ...index[key]!, usedAt: Date.now() }
      await kv.set(INDEX_KEY, index)
    }
  }
  return blob
}

export async function clearFiles(): Promise<void> {
  for (const key of Object.keys(await readIndex())) await kv.delete(blobKey(key))
  await kv.set(INDEX_KEY, {})
}

/** Réduit les fichiers gardés à la limite (après un changement de réglage). */
export async function enforceLimit(): Promise<void> {
  const settings = await offlineSettings()
  if (!settings.keepFiles) return clearFiles()
  const index = await readIndex()
  for (const k of evictionPlan(index, settings.filesLimitMb * 1024 * 1024)) {
    await kv.delete(blobKey(k))
    delete index[k]
  }
  await kv.set(INDEX_KEY, index)
}

/** Document téléchargeable (fiche complète ou référence d'un justificatif). */
export type DocumentRef = Pick<Document, 'id' | 'name' | 'download_path'> & { size?: number }

export const documentKey = (doc: Pick<Document, 'id'>) => `doc-${doc.id}`

/** Contenu d'un document : copie du téléphone, sinon téléchargé (et gardé). */
export async function documentBlob(doc: DocumentRef): Promise<Blob> {
  const kept = await keptFile(documentKey(doc))
  if (kept) return kept
  try {
    const blob = await api.documents.download(doc)
    await keepFile(documentKey(doc), doc.name, blob).catch(() => false)
    return blob
  } catch (e) {
    if (isNetworkError(e)) throw new Error(`« ${doc.name} » n'est pas encore sur le téléphone : ouvrez-le une fois avec le réseau.`)
    throw e
  }
}

/** Télécharge et garde un document s'il ne l'est pas déjà (préchargement). */
export async function prefetchDocument(doc: DocumentRef): Promise<void> {
  if ((doc.size ?? 0) > MAX_FILE_BYTES || (await isFileKept(documentKey(doc)))) return
  const blob = await api.documents.download(doc)
  await keepFile(documentKey(doc), doc.name, blob)
}

/** Ouvre un document (copie du téléphone si possible). */
export async function openDocument(doc: DocumentRef): Promise<void> {
  const blob = await documentBlob(doc)
  const url = URL.createObjectURL(blob)
  window.open(url, '_blank')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
