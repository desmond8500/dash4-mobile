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
  IonSearchbar,
  IonText,
  IonTitle,
  IonToolbar,
} from '@ionic/vue'
import { locationOutline } from 'ionicons/icons'
import { distanceMeters, formatDistance } from '@dash4/shared'
import { useProvidersStore } from '@/stores/providers'
import { useProximityStore } from '@/stores/proximity'
import { useProgressive } from '@/composables/useProgressive'
import LoadMore from '@/components/LoadMore.vue'
import PullToRefresh from '@/components/PullToRefresh.vue'

/** Fournisseurs : coordonnées, position, matériel à acheter. */
const store = useProvidersStore()
const proximity = useProximityStore()
const search = ref('')

const toBuy = computed(() => new Map(proximity.places.filter((p) => p.type === 'provider').map((p) => [p.id, p.count])))
const list = computed(() => store.search(search.value))
const distanceTo = (p: { latitude: number | null; longitude: number | null }) =>
  proximity.lastPosition && p.latitude !== null && p.longitude !== null
    ? formatDistance(distanceMeters(proximity.lastPosition, { latitude: p.latitude, longitude: p.longitude }))
    : null

onMounted(async () => {
  await Promise.all([store.load(), proximity.load()])
  void store.refresh().catch(() => undefined)
  void proximity.refresh().catch(() => undefined)
})

async function refreshPage(): Promise<void> {
  await Promise.all([store.refresh(), proximity.refresh()]).catch(() => undefined)
}

// Longue liste : la suite s'affiche au défilement
const { visible, hasMore, more } = useProgressive(list, () => search.value)
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar><IonTitle>Fournisseurs</IonTitle></IonToolbar>
      <IonToolbar><IonSearchbar v-model="search" placeholder="Nom, contact, téléphone, adresse" :debounce="150" /></IonToolbar>
    </IonHeader>
    <IonContent>
      <PullToRefresh :refresh="refreshPage" />
      <IonList>
        <IonItem v-for="p in visible" :key="p.id" :router-link="{ name: 'provider', params: { id: p.id } }" detail>
          <IonLabel class="ion-text-wrap">
            <h3>{{ p.name }}</h3>
            <p>{{ [p.contact_name, p.phone, p.address].filter(Boolean).join(' · ') }}</p>
            <p v-if="p.latitude !== null" class="located">
              <IonIcon :icon="locationOutline" aria-hidden="true" /> Position enregistrée<template v-if="distanceTo(p)"> · {{ distanceTo(p) }}</template>
            </p>
          </IonLabel>
          <IonBadge v-if="toBuy.get(p.id)" slot="end" color="warning">{{ toBuy.get(p.id) }} à acheter</IonBadge>
        </IonItem>
      </IonList>
      <LoadMore :has-more="hasMore" @more="more" />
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
