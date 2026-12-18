<script setup lang="ts">
import { IonRefresher, IonRefresherContent, toastController, type RefresherCustomEvent } from '@ionic/vue'
import { useSyncStore } from '@/stores/sync'
import { runRefresh } from '@/utils/pullToRefresh'

/**
 * « Tirer pour actualiser » : à placer en premier dans un IonContent.
 * `refresh` recharge les données de l'écran ; hors ligne, un message rappelle que
 * l'écran montre la copie gardée sur le téléphone.
 */
const props = defineProps<{ refresh: () => Promise<unknown> }>()
const sync = useSyncStore()

async function toast(message: string, color?: string): Promise<void> {
  const t = await toastController.create({ message, duration: 2500, position: 'top', color })
  await t.present()
}

async function onRefresh(event: RefresherCustomEvent): Promise<void> {
  const result = await runRefresh(props.refresh, sync.online)
  await event.target.complete()
  if (result.kind === 'offline') await toast('Hors ligne : données gardées sur le téléphone.')
  else if (result.kind === 'error') await toast(`Actualisation impossible : ${result.message}`, 'danger')
}
</script>

<template>
  <IonRefresher slot="fixed" @ion-refresh="onRefresh">
    <IonRefresherContent pulling-text="Tirer pour actualiser" refreshing-text="Actualisation…" refreshing-spinner="crescent" />
  </IonRefresher>
</template>
