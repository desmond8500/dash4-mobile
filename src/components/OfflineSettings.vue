<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { IonButton, IonItem, IonLabel, IonList, IonListHeader, IonNote, IonProgressBar, IonSelect, IonSelectOption, IonToggle, alertController } from '@ionic/vue'
import { FILE_LIMITS_MB } from '@/offline/files'
import { usePreloadStore } from '@/stores/preload'
import { useSyncStore } from '@/stores/sync'
import { formatBytes } from '@/utils/preload'

/** Profil : préchargement hors ligne et place des documents gardés sur le téléphone. */
const store = usePreloadStore()
const sync = useSyncStore()

onMounted(() => void store.load())

const lastRun = computed(() =>
  store.lastRunAt ? new Date(store.lastRunAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'jamais',
)
const limitLabel = (mb: number) => (mb >= 1000 ? `${mb / 1000} Go` : `${mb} Mo`)

async function clear(): Promise<void> {
  const alert = await alertController.create({
    header: 'Vider les fichiers gardés',
    message: 'Les documents et photos gardés sur le téléphone seront effacés (les données restent). Ils seront de nouveau téléchargés au prochain préchargement.',
    buttons: [
      { text: 'Annuler', role: 'cancel' },
      { text: 'Vider', role: 'destructive', handler: () => void store.clearKeptFiles() },
    ],
  })
  await alert.present()
}
</script>

<template>
  <IonList inset>
    <IonListHeader><IonLabel>Hors ligne</IonLabel></IonListHeader>
    <IonItem>
      <IonToggle :checked="store.settings.preload" @ion-change="store.setSettings({ preload: $event.detail.checked })">
        Préchargement auto
      </IonToggle>
    </IonItem>
    <IonItem>
      <IonToggle :checked="store.settings.wifiOnly" @ion-change="store.setSettings({ wifiOnly: $event.detail.checked })">
        Fichiers en Wi-Fi seulement
      </IonToggle>
    </IonItem>
    <IonItem>
      <IonToggle :checked="store.settings.keepFiles" @ion-change="store.setSettings({ keepFiles: $event.detail.checked })">
        Garder documents et photos
      </IonToggle>
    </IonItem>
    <IonItem v-if="store.settings.keepFiles">
      <IonSelect :value="store.settings.filesLimitMb" label="Place maximale" interface="popover" @ion-change="store.setSettings({ filesLimitMb: Number($event.detail.value) })">
        <IonSelectOption v-for="mb in FILE_LIMITS_MB" :key="mb" :value="mb">{{ limitLabel(mb) }}</IonSelectOption>
      </IonSelect>
    </IonItem>
    <IonItem lines="full">
      <IonLabel class="ion-text-wrap">
        <p>Documents gardés : {{ store.usage.count }} · {{ formatBytes(store.usage.bytes) }} sur {{ limitLabel(store.settings.filesLimitMb) }}</p>
        <p>Dernier préchargement complet : {{ lastRun }}</p>
        <p v-if="store.waitingWifi">Listes à jour ; fiches et fichiers en attente du Wi-Fi.</p>
        <p v-if="store.lastError" class="error">{{ store.lastError }}</p>
      </IonLabel>
    </IonItem>
    <IonItem v-if="store.progress" lines="full">
      <IonLabel class="ion-text-wrap">
        <p>{{ store.progress.label }} — {{ store.progress.done }} / {{ store.progress.total }}</p>
        <IonProgressBar :value="store.progress.total ? store.progress.done / store.progress.total : 0" />
      </IonLabel>
    </IonItem>
    <IonItem lines="none">
      <IonButton :disabled="store.running || !sync.online" @click="store.run(true)">
        {{ store.running ? 'Téléchargement…' : 'Tout télécharger maintenant' }}
      </IonButton>
      <IonButton slot="end" fill="clear" color="medium" :disabled="store.running" @click="clear">Vider</IonButton>
    </IonItem>
    <IonItem lines="none">
      <IonNote class="ion-text-wrap">
        Copie sur le téléphone de tout ce que votre compte peut voir (listes, fiches, achats, chantiers, plans, notes, commentaires,
        contacts, fiches techniques des articles, conversations, documents dans la limite de place), pour travailler sans réseau. Le
        premier téléchargement complet peut être long : laissez l'application ouverte, de préférence en Wi-Fi. Ce que vous faites hors ligne part au retour du réseau. Tout est effacé à
        la déconnexion.
      </IonNote>
    </IonItem>
  </IonList>
</template>

<style scoped>
.error {
  color: var(--ion-color-danger);
}
</style>
