<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  IonButton,
  IonBackButton,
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
  IonSegment,
  IonSegmentButton,
  IonText,
  IonTitle,
  IonToolbar,
} from '@ionic/vue'
import { add, cloudOfflineOutline } from 'ionicons/icons'
import { formatMoney } from '@dash4/shared'
import { usePurchasesStore } from '@/stores/purchases'
import { filterPurchases, isPayable, paymentColor, purchaseColor, type PurchaseScope } from '@/utils/purchases'
import { formatDate } from '@/utils/projects'
import { useProgressive } from '@/composables/useProgressive'
import LoadMore from '@/components/LoadMore.vue'
import PullToRefresh from '@/components/PullToRefresh.vue'

/** Achats : à recevoir, brouillons et demandes de prix, tous ; nouveau brouillon. */
const store = usePurchasesStore()
const scope = ref<PurchaseScope>('open')
const search = ref('')
const list = computed(() => filterPurchases(store.visible, scope.value, search.value))

onMounted(() => void store.load().then(() => store.refresh()).catch(() => undefined))

async function refreshPage(): Promise<void> {
  await store.refresh().catch(() => undefined)
}

// Longue liste : la suite s'affiche au défilement
const { visible, hasMore, more } = useProgressive(list, () => [search.value, scope.value])
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonButtons slot="start"><IonBackButton default-href="/accueil" text="Retour" /></IonButtons>
        <IonTitle>Achats</IonTitle>
      <IonButtons slot="end"><IonButton v-if="store.canCreate()" :router-link="{ name: 'purchase-new' }" aria-label="Nouvel achat"><IonIcon slot="icon-only" :icon="add" aria-hidden="true" /></IonButton></IonButtons></IonToolbar>
      <IonToolbar>
        <IonSegment v-model="scope">
          <IonSegmentButton value="open"><IonLabel>À recevoir</IonLabel></IonSegmentButton>
          <IonSegmentButton value="draft"><IonLabel>Brouillons</IonLabel></IonSegmentButton>
          <IonSegmentButton value="all"><IonLabel>Tous</IonLabel></IonSegmentButton>
        </IonSegment>
      </IonToolbar>
      <IonToolbar><IonSearchbar v-model="search" placeholder="Numéro, fournisseur, objet, projet" :debounce="150" /></IonToolbar>
    </IonHeader>

    <IonContent>
      <PullToRefresh :refresh="refreshPage" />

      <IonList v-if="store.pending.length" inset>
        <IonListHeader><IonLabel>En attente d'envoi</IonLabel></IonListHeader>
        <IonItem v-for="p in store.pending" :key="p.id">
          <IonIcon slot="start" :icon="cloudOfflineOutline" color="medium" aria-hidden="true" />
          <IonLabel class="ion-text-wrap">
            <h3>{{ p.label }}</h3>
            <p v-if="p.lastError"><IonText color="danger">{{ p.lastError }}</IonText></p>
          </IonLabel>
        </IonItem>
      </IonList>

      <IonList>
        <IonItem v-for="p in visible" :key="p.id" :router-link="{ name: 'purchase', params: { id: p.id } }" detail>
          <IonLabel class="ion-text-wrap">
            <h3>{{ p.number }}<template v-if="p.price_request_number"> · {{ p.price_request_number }}</template> — {{ p.provider?.name }}</h3>
            <p>{{ [p.title, p.project?.name].filter(Boolean).join(' · ') }}</p>
            <p v-if="p.expected_at">
              <IonText :color="p.is_late ? 'danger' : 'medium'">Prévu le {{ formatDate(p.expected_at) }}</IonText>
            </p>
            <p v-if="p.total !== undefined">
              {{ formatMoney(p.total) }}
              <IonText v-if="p.payment_status && isPayable(p)" :color="paymentColor(p.payment_status.value)"> · {{ p.payment_status.label }}</IonText>
            </p>
          </IonLabel>
          <IonBadge slot="end" :color="p.is_late ? 'danger' : purchaseColor(p.status.value)">{{ p.is_late ? 'En retard' : p.status.label }}</IonBadge>
        </IonItem>
      </IonList>
      <LoadMore :has-more="hasMore" @more="more" />
      <div v-if="!list.length" class="ion-padding ion-text-center">
        <IonText color="medium">
          <p>{{ store.items.length ? 'Aucun achat dans cette liste.' : 'Aucun achat sur le téléphone : tirez pour actualiser avec le réseau.' }}</p>
        </IonText>
      </div>
      <IonNote v-if="list.length >= 300" class="ion-padding">Affinez la recherche pour voir les autres achats.</IonNote>

    </IonContent>
  </IonPage>
</template>
