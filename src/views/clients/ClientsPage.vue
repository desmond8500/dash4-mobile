<script setup lang="ts">
import ViewModeButton from '@/components/ViewModeButton.vue'
import CardList from '@/components/CardList.vue'
import { useViewMode } from '@/composables/useViewMode'
import { computed, onMounted, ref } from 'vue'
import {
  IonButton,
  IonBadge,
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
  IonSearchbar,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
} from '@ionic/vue'
import { add, callOutline, cloudUploadOutline, locationOutline, mailOutline, star } from 'ionicons/icons'
import { useAuthStore } from '@/stores/auth'
import { useClientsStore } from '@/stores/clients'
import { matchesSearch } from '@/offline/collection'
import ClientLogo from '@/components/ClientLogo.vue'
import { useProgressive } from '@/composables/useProgressive'
import LoadMore from '@/components/LoadMore.vue'
import PullToRefresh from '@/components/PullToRefresh.vue'

const viewMode = useViewMode('clients')
const auth = useAuthStore()
const store = useClientsStore()
const search = ref('')

const filtered = computed(() =>
  store.sortedClients.filter((c) =>
    matchesSearch(search.value, [
      c.name,
      c.address,
      ...(c.phones ?? []).map((p) => p.number),
      ...(c.emails ?? []).map((e) => e.address),
    ]),
  ),
)

const syncedLabel = computed(() =>
  store.syncedAt
    ? `Mis à jour le ${new Date(store.syncedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}`
    : 'Pas encore synchronisé',
)

onMounted(async () => {
  await store.load()
  void store.refresh()
})

async function refreshPage(): Promise<void> {
  await store.refresh()
}

// Longue liste : la suite s'affiche au défilement
const { visible, hasMore, more } = useProgressive(filtered, () => search.value)
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonTitle>Clients</IonTitle>
        <IonButtons slot="end"><ViewModeButton v-model="viewMode" /><IonButton v-if="auth.can('clients.create')" :router-link="{ name: 'client-new' }" aria-label="Nouveau client"><IonIcon slot="icon-only" :icon="add" aria-hidden="true" /></IonButton></IonButtons>
      </IonToolbar>
      <IonToolbar>
        <IonSearchbar v-model="search" placeholder="Nom, téléphone, e-mail" :debounce="150" />
      </IonToolbar>
    </IonHeader>

    <IonContent>
      <PullToRefresh :refresh="refreshPage" />

      <IonList v-if="store.pendingClients.length">
        <IonListHeader>
          <IonLabel>En attente d'envoi</IonLabel>
        </IonListHeader>
        <IonItem v-for="item in store.pendingClients" :key="item.id">
          <IonIcon slot="start" :icon="cloudUploadOutline" color="warning" aria-hidden="true" />
          <IonLabel>
            <h2>{{ item.payload.name }}</h2>
            <p v-if="item.lastError" class="error">{{ item.lastError }}</p>
            <p v-else>Sera envoyé dès que le réseau est disponible</p>
          </IonLabel>
        </IonItem>
      </IonList>

      <CardList v-if="viewMode === 'cards'" :items="visible" :to="(c) => ({ name: 'client', params: { id: c.id } })">
        <template #card="{ item }">
          <div class="card-head">
            <ClientLogo :name="item.name" :url="item.logo_url" :size="44" />
            <div>
              <span class="card-title"><IonIcon v-if="item.is_favorite" :icon="star" color="warning" aria-label="Favori" /> {{ item.name }}</span>
              <span class="card-sub">{{ item.type.label }}</span>
            </div>
          </div>
          <div class="card-meta">
            <span v-if="item.address"><IonIcon :icon="locationOutline" aria-hidden="true" /> {{ item.address }}</span>
            <span v-if="item.phones?.[0]"><IonIcon :icon="callOutline" aria-hidden="true" /> {{ item.phones[0].number }}</span>
            <span v-if="item.emails?.[0]"><IonIcon :icon="mailOutline" aria-hidden="true" /> {{ item.emails[0].address }}</span>
          </div>
          <div class="card-foot">
            <IonBadge :color="item.status.value === 'active' ? 'success' : 'medium'">{{ item.status.label }}</IonBadge>
          </div>
        </template>
      </CardList>
      <IonList v-else>
        <IonItem
          v-for="client in visible"
          :key="client.id"
          :router-link="{ name: 'client', params: { id: client.id } }"
          detail
        >
          <ClientLogo slot="start" :name="client.name" :url="client.logo_url" :size="40" />
          <IonLabel>
            <h2>
              <IonIcon v-if="client.is_favorite" :icon="star" color="warning" aria-label="Favori" />
              {{ client.name }}
            </h2>
            <p>{{ client.phones?.[0]?.number || client.address || client.type.label }}</p>
          </IonLabel>
          <IonBadge v-if="client.status.value !== 'active'" slot="end" color="medium">
            {{ client.status.label }}
          </IonBadge>
        </IonItem>
      </IonList>
      <LoadMore :has-more="hasMore" @more="more" />

      <div v-if="!filtered.length" class="ion-padding ion-text-center">
        <IonSpinner v-if="store.syncing && !store.clients.length" />
        <IonText v-else color="medium">
          <p>{{ search ? 'Aucun client ne correspond.' : 'Aucun client pour le moment.' }}</p>
        </IonText>
      </div>

      <div class="ion-padding ion-text-center">
        <IonNote>{{ syncedLabel }}</IonNote>
        <IonText v-if="store.error" color="danger"><p>{{ store.error }}</p></IonText>
      </div>

    </IonContent>
  </IonPage>
</template>

<style scoped>
h2 ion-icon {
  vertical-align: -2px;
}

.error {
  color: var(--ion-color-danger);
}
</style>
