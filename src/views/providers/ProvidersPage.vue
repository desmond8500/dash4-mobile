<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  IonBadge,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonPage,
  IonRefresher,
  IonRefresherContent,
  IonSearchbar,
  IonText,
  IonTitle,
  IonToolbar,
  type RefresherCustomEvent,
} from '@ionic/vue'
import { locationOutline } from 'ionicons/icons'
import { distanceMeters, formatDistance } from '@dash4/shared'
import { useProvidersStore } from '@/stores/providers'
import { useProximityStore } from '@/stores/proximity'

/** Fournisseurs : coordonnées, position, matériel à acheter. */
const store = useProvidersStore()
const proximity = useProximityStore()
const search = ref('')

const toBuy = computed(() => new Map(proximity.places.filter((p) => p.type === 'provider').map((p) => [p.id, p.count])))
const list = computed(() => store.search(search.value).slice(0, 300))
const distanceTo = (p: { latitude: number | null; longitude: number | null }) =>
  proximity.lastPosition && p.latitude !== null && p.longitude !== null
    ? formatDistance(distanceMeters(proximity.lastPosition, { latitude: p.latitude, longitude: p.longitude }))
    : null

onMounted(async () => {
  await Promise.all([store.load(), proximity.load()])
  void store.refresh().catch(() => undefined)
  void proximity.refresh().catch(() => undefined)
})

async function onRefresh(event: RefresherCustomEvent): Promise<void> {
  await Promise.all([store.refresh(), proximity.refresh()]).catch(() => undefined)
  await event.target.complete()
}
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar><IonTitle>Fournisseurs</IonTitle></IonToolbar>
      <IonToolbar><IonSearchbar v-model="search" placeholder="Nom, contact, téléphone, adresse" :debounce="150" /></IonToolbar>
    </IonHeader>
    <IonContent>
      <IonRefresher slot="fixed" @ion-refresh="onRefresh">
        <IonRefresherContent pulling-text="Tirer pour actualiser" refreshing-spinner="crescent" />
      </IonRefresher>
      <IonList>
        <IonItem v-for="p in list" :key="p.id" :router-link="{ name: 'provider', params: { id: p.id } }" detail>
          <IonLabel class="ion-text-wrap">
            <h3>{{ p.name }}</h3>
            <p>{{ [p.contact_name, p.phone, p.address].filter(Boolean).join(' · ') }}</p>
            <p v-if="p.latitude !== null" class="located">
              <IonIcon :icon="locationOutline" /> Position enregistrée<template v-if="distanceTo(p)"> · {{ distanceTo(p) }}</template>
            </p>
          </IonLabel>
          <IonBadge v-if="toBuy.get(p.id)" slot="end" color="warning">{{ toBuy.get(p.id) }} à acheter</IonBadge>
        </IonItem>
      </IonList>
      <div v-if="!list.length" class="ion-padding ion-text-center">
        <IonText color="medium"><p>{{ store.items.length ? 'Aucun fournisseur trouvé.' : 'Aucun fournisseur sur le téléphone : tirez pour actualiser avec le réseau.' }}</p></IonText>
      </div>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.located {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--ion-color-success);
}
</style>
