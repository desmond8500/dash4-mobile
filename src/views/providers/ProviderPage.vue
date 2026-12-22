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
  IonText,
  IonTitle,
  IonToolbar,
  alertController,
  toastController,
} from '@ionic/vue'
import { callOutline, cartOutline, cubeOutline, locateOutline, mailOutline, navigateOutline, trashOutline } from 'ionicons/icons'
import { distanceMeters, formatDistance } from '@dash4/shared'
import { useProvidersStore } from '@/stores/providers'
import { useProximityStore } from '@/stores/proximity'
import { useSyncStore } from '@/stores/sync'
import { currentPosition } from '@/services/geo'
import { directionsUrl, roundCoordinate } from '@/utils/projects'
import PullToRefresh from '@/components/PullToRefresh.vue'

/** Fiche fournisseur : coordonnées, position (enregistrable sur place), matériel à acheter. */
const props = defineProps<{ id: string }>()
const store = useProvidersStore()
const proximity = useProximityStore()
const sync = useSyncStore()
const locating = ref(false)

const provider = computed(() => store.byId(Number(props.id)))
const place = computed(() => proximity.places.find((p) => p.type === 'provider' && p.id === Number(props.id)) ?? null)
const hasGps = computed(() => provider.value?.latitude != null && provider.value.longitude != null)
const directions = computed(() => (provider.value ? directionsUrl(provider.value.latitude, provider.value.longitude, provider.value.address) : null))
const distance = computed(() =>
  hasGps.value && proximity.lastPosition
    ? formatDistance(distanceMeters(proximity.lastPosition, { latitude: provider.value!.latitude!, longitude: provider.value!.longitude! }))
    : null,
)
const pending = computed(() => sync.pending.some((i) => i.path === `providers/${props.id}` && i.method === 'PATCH'))

/** « Tirer pour actualiser » : recharge les données de l'écran depuis le serveur. */
async function refreshPage(): Promise<void> {
  await Promise.all([store.refresh(), proximity.refresh()])
}

onMounted(async () => {
  await Promise.all([store.load(), proximity.load()])
  if (!provider.value) await store.refresh().catch(() => undefined)
  void proximity.refresh().catch(() => undefined)
})

async function say(message: string, color = 'success'): Promise<void> {
  const t = await toastController.create({ message, duration: 3000, position: 'top', color })
  await t.present()
}

async function capturePosition(): Promise<void> {
  const p = provider.value
  if (!p) return
  locating.value = true
  try {
    const pos = await currentPosition()
    const latitude = roundCoordinate(pos.latitude)
    const longitude = roundCoordinate(pos.longitude)
    const accuracy = Math.round(pos.accuracy ?? 0)
    const alert = await alertController.create({
      header: 'Position du fournisseur',
      message: `${latitude}, ${longitude} (précision ± ${accuracy} m). ${hasGps.value ? 'Remplacer la position enregistrée ?' : 'Enregistrer ici la position de ce fournisseur ?'}`,
      buttons: [
        { text: 'Annuler', role: 'cancel' },
        {
          text: 'Enregistrer',
          handler: () =>
            void store.setPosition(p, { latitude, longitude }).then(() => say(sync.online ? 'Position enregistrée.' : 'Position enregistrée : envoyée au retour du réseau.')),
        },
      ],
    })
    await alert.present()
  } catch (e) {
    void say((e as Error).message, 'warning')
  } finally {
    locating.value = false
  }
}

async function clearPosition(): Promise<void> {
  const p = provider.value
  if (!p) return
  const alert = await alertController.create({
    header: 'Retirer la position',
    message: "La position du fournisseur sera effacée (l'adresse reste). Plus de rappel à proximité.",
    buttons: [
      { text: 'Annuler', role: 'cancel' },
      { text: 'Retirer', role: 'destructive', handler: () => void store.setPosition(p, null).then(() => say('Position retirée.')) },
    ],
  })
  await alert.present()
}
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonButtons slot="start"><IonBackButton default-href="/fournisseurs" text="" /></IonButtons>
        <IonTitle>{{ provider?.name ?? 'Fournisseur' }}</IonTitle>
      </IonToolbar>
    </IonHeader>
    <IonContent>
      <PullToRefresh :refresh="refreshPage" />
      <div v-if="!provider" class="ion-padding ion-text-center">
        <IonText color="medium"><p>Fournisseur introuvable sur le téléphone.</p></IonText>
      </div>
      <template v-else>
        <IonList inset>
          <IonItem lines="none">
            <IonLabel class="ion-text-wrap">
              <h2>{{ provider.name }}</h2>
              <p v-if="provider.contact_name">{{ provider.contact_name }}</p>
              <p v-if="provider.description">{{ provider.description }}</p>
            </IonLabel>
          </IonItem>
          <IonItem v-if="provider.phone" :href="`tel:${provider.phone}`" detail>
            <IonIcon slot="start" :icon="callOutline" aria-hidden="true" />
            <IonLabel>{{ provider.phone }}</IonLabel>
          </IonItem>
          <IonItem v-if="provider.email" :href="`mailto:${provider.email}`" detail>
            <IonIcon slot="start" :icon="mailOutline" aria-hidden="true" />
            <IonLabel class="ion-text-wrap">{{ provider.email }}</IonLabel>
          </IonItem>
        </IonList>

        <IonList inset>
          <IonListHeader><IonLabel>Localisation</IonLabel></IonListHeader>
          <IonItem v-if="provider.address" lines="full">
            <IonLabel class="ion-text-wrap"><p>{{ provider.address }}</p></IonLabel>
          </IonItem>
          <IonItem lines="full">
            <IonLabel class="ion-text-wrap">
              <h3>{{ hasGps ? 'Position enregistrée' : 'Pas de position' }}</h3>
              <p v-if="hasGps">{{ provider.latitude }}, {{ provider.longitude }}<template v-if="distance"> · à {{ distance }}</template></p>
              <p v-else>Enregistrez-la quand vous êtes sur place pour être prévenu en passant à proximité.</p>
              <p v-if="pending"><IonText color="warning">En attente d'envoi</IonText></p>
            </IonLabel>
          </IonItem>
          <IonItem v-if="provider.can.update" button :detail="false" :disabled="locating" @click="capturePosition">
            <IonIcon slot="start" :icon="locateOutline" color="primary" aria-hidden="true" />
            <IonLabel color="primary">{{ locating ? 'Recherche de la position…' : hasGps ? 'Remplacer par ma position actuelle' : 'Je suis chez ce fournisseur : enregistrer ma position' }}</IonLabel>
          </IonItem>
          <IonItem v-if="directions" :href="directions" target="_blank" detail>
            <IonIcon slot="start" :icon="navigateOutline" aria-hidden="true" />
            <IonLabel>Itinéraire</IonLabel>
          </IonItem>
          <IonItem v-if="hasGps && provider.can.update" button :detail="false" @click="clearPosition">
            <IonIcon slot="start" :icon="trashOutline" color="medium" aria-hidden="true" />
            <IonLabel color="medium">Retirer la position</IonLabel>
          </IonItem>
        </IonList>

        <IonList inset>
          <IonListHeader><IonLabel>À acheter</IonLabel></IonListHeader>
          <IonItem v-for="item in place?.items ?? []" :key="`${item.kind}-${item.id}`" :router-link="item.kind === 'article' ? { name: 'stock-article', params: { id: item.id } } : undefined" :detail="item.kind === 'article'">
            <IonIcon slot="start" :icon="item.kind === 'purchase' ? cartOutline : cubeOutline" aria-hidden="true" />
            <IonLabel class="ion-text-wrap">
              <h3>{{ item.title }}</h3>
              <p>{{ item.detail }}</p>
            </IonLabel>
          </IonItem>
          <IonItem v-if="!place?.items.length" lines="none">
            <IonNote>Rien à acheter chez ce fournisseur pour l'instant.</IonNote>
          </IonItem>
          <IonItem v-else-if="place && place.count > place.items.length" lines="none">
            <IonNote>Et {{ place.count - place.items.length }} autre(s) : voir les achats sur l'application web.</IonNote>
          </IonItem>
        </IonList>
      </template>
    </IonContent>
  </IonPage>
</template>
