import { Capacitor, registerPlugin } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation'
import type { ProximityPosition } from '@dash4/shared'

/**
 * Position et notifications du téléphone.
 * - Application Android/iOS : suivi en arrière-plan (service de premier plan, avec une notification
 *   permanente « Dash4 suit votre position »), notifications locales.
 * - Navigateur (version web) : suivi seulement quand l'application est ouverte, notifications du navigateur.
 */
const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation')
export const isNative = () => Capacitor.isNativePlatform()

export type PositionListener = (position: ProximityPosition) => void
export type PositionError = 'denied' | 'unavailable'

let nativeWatcher: string | null = null
let webWatcher: number | null = null

/** Démarre le suivi ; `onError('denied')` si la localisation est refusée. */
export async function startWatching(onPosition: PositionListener, onError: (e: PositionError) => void): Promise<void> {
  await stopWatching()
  if (isNative()) {
    nativeWatcher = await BackgroundGeolocation.addWatcher(
      {
        backgroundTitle: 'Rappels de proximité',
        backgroundMessage: 'Dash4 vous prévient près de vos chantiers et fournisseurs.',
        requestPermissions: true,
        stale: false,
        distanceFilter: 50,
      },
      (location, error) => {
        if (error) return onError(error.code === 'NOT_AUTHORIZED' ? 'denied' : 'unavailable')
        if (location) onPosition({ latitude: location.latitude, longitude: location.longitude, accuracy: location.accuracy })
      },
    )
    return
  }
  if (!('geolocation' in navigator)) return onError('unavailable')
  webWatcher = navigator.geolocation.watchPosition(
    (p) => onPosition({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy }),
    (e) => onError(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable'),
    { enableHighAccuracy: true, maximumAge: 60_000 },
  )
}

export async function stopWatching(): Promise<void> {
  if (nativeWatcher) {
    const id = nativeWatcher
    nativeWatcher = null
    await BackgroundGeolocation.removeWatcher({ id }).catch(() => undefined)
  }
  if (webWatcher !== null) {
    navigator.geolocation.clearWatch(webWatcher)
    webWatcher = null
  }
}

/** Réglages de localisation du téléphone (après un refus). */
export async function openLocationSettings(): Promise<void> {
  if (isNative()) await BackgroundGeolocation.openSettings()
}

/** Position actuelle, une fois (enregistrer la position d'un fournisseur). */
export function currentPosition(): Promise<ProximityPosition> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error("La position n'est pas disponible sur ce téléphone."))
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => reject(new Error('Position refusée ou introuvable. Vérifiez que la localisation est activée.')),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 30_000 },
    )
  })
}

/** Autorisation d'afficher des notifications (demandée si besoin). */
export async function ensureNotificationPermission(): Promise<boolean> {
  try {
    let status = await LocalNotifications.checkPermissions()
    if (status.display === 'prompt' || status.display === 'prompt-with-rationale') status = await LocalNotifications.requestPermissions()
    return status.display === 'granted'
  } catch {
    return false
  }
}

export interface LocalNotice {
  id: number
  title: string
  body: string
  /** Écran à ouvrir quand on touche la notification. */
  route: string
}

export async function notify(notices: LocalNotice[]): Promise<void> {
  if (!notices.length) return
  await LocalNotifications.schedule({
    notifications: notices.map((n) => ({ id: n.id, title: n.title, body: n.body, largeBody: n.body, extra: { route: n.route }, channelId: isNative() ? 'proximity' : undefined })),
  })
}

/** Canal Android « Rappels de proximité » (son et bannière). */
export async function setupNotifications(onOpen: (route: string) => void): Promise<void> {
  if (isNative()) {
    await LocalNotifications.createChannel({
      id: 'proximity',
      name: 'Rappels de proximité',
      description: 'Chantiers et fournisseurs à proximité',
      importance: 4,
      visibility: 1,
    }).catch(() => undefined)
  }
  await LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
    const route = action.notification.extra?.route
    if (typeof route === 'string') onOpen(route)
  }).catch(() => undefined)
}
