<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonPage,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
  alertController,
} from '@ionic/vue'
import { alertCircleOutline, checkmarkCircleOutline, cloudUploadOutline, imageOutline } from 'ionicons/icons'
import type { OutboxItem } from '@/offline/outbox'
import { useSyncStore } from '@/stores/sync'
import { useUploadsStore, type UploadItem } from '@/stores/uploads'
import { editableFields, editedPayload } from '@/utils/syncEdit'
import PullToRefresh from '@/components/PullToRefresh.vue'

/**
 * Synchronisation : tout ce qui n'est pas encore sur le serveur (actions et photos), avec la raison d'un échec.
 * Rien n'est supprimé sans l'accord de l'utilisateur.
 */
const sync = useSyncStore()
const uploads = useUploadsStore()
const sending = ref(false)

onMounted(() => void Promise.all([sync.refreshPending(), uploads.load()]))

const waiting = computed(() => sync.pending.filter((i) => !i.lastError))
const waitingPhotos = computed(() => uploads.list.filter((i) => !i.error))
const when = (ms: number) => new Date(ms).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
const lastSync = computed(() => (sync.lastSync ? when(sync.lastSync) : 'pas encore depuis l’ouverture'))

async function sendAll(): Promise<void> {
  sending.value = true
  try {
    await sync.flush()
    await uploads.retry()
  } finally {
    sending.value = false
  }
}

async function retryAll(): Promise<void> {
  sending.value = true
  try {
    for (const item of [...sync.failedItems]) await sync.retry(item.id)
    for (const item of [...uploads.failed]) await uploads.retry(item.key)
  } finally {
    sending.value = false
  }
}

async function edit(item: OutboxItem): Promise<void> {
  const alert = await alertController.create({
    header: 'Corriger',
    subHeader: item.label,
    message: item.lastError,
    inputs: editableFields(item).map((f) => ({ name: f.key, type: f.type, value: f.value, placeholder: f.label, attributes: { 'aria-label': f.label } })),
    buttons: [
      { text: 'Annuler', role: 'cancel' },
      { text: 'Enregistrer et renvoyer', role: 'confirm' },
    ],
  })
  await alert.present()
  const { role, data } = await alert.onDidDismiss()
  if (role === 'confirm') await sync.retry(item.id, editedPayload(item, (data?.values ?? {}) as Record<string, string>))
}

async function confirmRemoval(label: string): Promise<boolean> {
  const alert = await alertController.create({
    header: 'Supprimer définitivement ?',
    message: `« ${label} » ne sera jamais envoyé.`,
    buttons: [
      { text: 'Garder', role: 'cancel' },
      { text: 'Supprimer', role: 'destructive' },
    ],
  })
  await alert.present()
  return (await alert.onDidDismiss()).role === 'destructive'
}

async function removeAction(item: OutboxItem): Promise<void> {
  if (await confirmRemoval(item.label)) await sync.discard(item.id)
}
async function removePhoto(item: UploadItem): Promise<void> {
  if (await confirmRemoval(item.label)) await uploads.discard(item.key)
}
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonButtons slot="start"><IonBackButton default-href="/profil" text="Retour" /></IonButtons>
        <IonTitle>Synchronisation</IonTitle>
      </IonToolbar>
    </IonHeader>
    <IonContent>
      <PullToRefresh :refresh="sendAll" />

      <div class="state" role="status">
        <IonIcon
          :icon="sync.problemCount ? alertCircleOutline : sync.unsentCount ? cloudUploadOutline : checkmarkCircleOutline"
          :color="sync.problemCount ? 'danger' : sync.unsentCount ? 'medium' : 'success'"
          aria-hidden="true"
        />
        <h2 v-if="sync.problemCount">{{ sync.problemCount }} envoi{{ sync.problemCount > 1 ? 's' : '' }} à vérifier</h2>
        <h2 v-else-if="sync.unsentCount">{{ sync.unsentCount }} envoi{{ sync.unsentCount > 1 ? 's' : '' }} en attente</h2>
        <h2 v-else>Tout est sur le serveur</h2>
        <p class="muted">{{ sync.online ? 'Connecté' : 'Hors ligne' }} · dernier envoi : {{ lastSync }}</p>
        <IonButton v-if="sync.unsentCount" :disabled="!sync.online || sending || sync.syncing" @click="sendAll">
          <IonSpinner v-if="sending || sync.syncing" name="crescent" />
          <span v-else>Envoyer maintenant</span>
        </IonButton>
      </div>

      <IonList v-if="sync.problemCount" inset>
        <IonListHeader>
          <IonLabel>À vérifier</IonLabel>
          <IonButton :disabled="!sync.online || sending" @click="retryAll">Tout réessayer</IonButton>
        </IonListHeader>
        <IonItem v-for="item in sync.failedItems" :key="item.id">
          <IonLabel class="ion-text-wrap">
            <h3>{{ item.label }}</h3>
            <p><IonText color="danger">{{ item.lastError }}</IonText></p>
            <p>{{ when(item.createdAt) }}</p>
            <div class="actions">
              <IonButton size="small" fill="outline" :disabled="!sync.online || sending" @click="sync.retry(item.id)">Réessayer</IonButton>
              <IonButton v-if="editableFields(item).length" size="small" fill="outline" @click="edit(item)">Modifier</IonButton>
              <IonButton size="small" fill="clear" color="danger" @click="removeAction(item)">Supprimer</IonButton>
            </div>
          </IonLabel>
        </IonItem>
        <IonItem v-for="item in uploads.failed" :key="item.key">
          <IonIcon slot="start" :icon="imageOutline" aria-hidden="true" />
          <IonLabel class="ion-text-wrap">
            <h3>{{ item.label }}</h3>
            <p><IonText color="danger">{{ item.error }}</IonText></p>
            <p>{{ when(item.createdAt) }}</p>
            <div class="actions">
              <IonButton size="small" fill="outline" :disabled="!sync.online || sending" @click="uploads.retry(item.key)">Réessayer</IonButton>
              <IonButton size="small" fill="clear" color="danger" @click="removePhoto(item)">Supprimer</IonButton>
            </div>
          </IonLabel>
        </IonItem>
      </IonList>

      <IonList v-if="waiting.length || waitingPhotos.length" inset>
        <IonListHeader><IonLabel>En attente</IonLabel></IonListHeader>
        <IonItem v-for="item in waiting" :key="item.id">
          <IonIcon slot="start" :icon="cloudUploadOutline" aria-hidden="true" />
          <IonLabel class="ion-text-wrap"><h3>{{ item.label }}</h3></IonLabel>
          <IonNote slot="end">{{ when(item.createdAt) }}</IonNote>
        </IonItem>
        <IonItem v-for="item in waitingPhotos" :key="item.key">
          <IonIcon slot="start" :icon="imageOutline" aria-hidden="true" />
          <IonLabel class="ion-text-wrap"><h3>{{ item.label }}</h3></IonLabel>
          <IonNote slot="end">{{ when(item.createdAt) }}</IonNote>
        </IonItem>
      </IonList>
      <p v-if="sync.unsentCount" class="ion-padding-horizontal muted">Ces éléments restent sur ce téléphone jusqu'à leur envoi. Une déconnexion les efface.</p>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  padding: 1.5rem 1rem 0.5rem;
  text-align: center;
}
.state ion-icon {
  font-size: 2.5rem;
}
.state h2,
.state p {
  margin: 0;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin-top: 0.35rem;
}
</style>
