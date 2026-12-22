<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonPage,
  IonSearchbar,
  IonSegment,
  IonSelect,
  IonSelectOption,
  IonSegmentButton,
  IonText,
  IonThumbnail,
  IonTitle,
  IonToolbar,
  toastController,
} from '@ionic/vue'
import { barcodeOutline, cubeOutline } from 'ionicons/icons'
import { imagePaddingStyle } from '@dash4/shared'
import { useStockStore } from '@/stores/stock'
import { useToolsStore } from '@/stores/tools'
import BarcodeScanner from '@/components/BarcodeScanner.vue'
import { formatQty, inLocation, locationsOf, scannerSupported, stockBadge } from '@/utils/stock'
import { useProgressive } from '@/composables/useProgressive'
import LoadMore from '@/components/LoadMore.vue'
import PullToRefresh from '@/components/PullToRefresh.vue'

/** Stock : recherche et scan sans réseau, stock bas. */
const store = useStockStore()
const tools = useToolsStore()
const router = useRouter()
const segment = ref<'all' | 'low'>('all')
const search = ref('')
const scanOpen = ref(false)
const canScan = scannerSupported()

const locationPath = ref<string | null>(null)
const locations = computed(() => locationsOf(store.active))
const list = computed(() =>
  store
    .search(search.value, segment.value === 'low' ? store.low : store.active)
    .filter((a) => inLocation(a, locationPath.value)),
)

const syncedLabel = computed(() =>
  store.syncedAt
    ? `Mis à jour le ${new Date(store.syncedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}`
    : 'Pas encore synchronisé',
)

onMounted(async () => {
  await store.load()
  void store.refresh().catch(() => undefined)
})

async function refreshPage(): Promise<void> {
  await store.refresh().catch(() => undefined)
}

async function onCode(code: string): Promise<void> {
  // Étiquette QR d'un outil scannée depuis le stock
  const tool = tools.allowed() ? tools.byScan(code) : null
  if (tool) {
    void router.push({ name: 'tool', params: { id: tool.id } })
    return
  }
  const article = store.byCode(code)
  if (article) {
    void router.push({ name: 'stock-article', params: { id: article.id } })
    return
  }
  search.value = code
  const toast = await toastController.create({ message: `Aucun article avec le code ${code}.`, duration: 3000, color: 'warning' })
  await toast.present()
}

// Longue liste : la suite s'affiche au défilement
const { visible, hasMore, more } = useProgressive(list, () => [search.value, segment.value, locationPath.value])
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonTitle>Stock</IonTitle>
        <IonButtons v-if="canScan" slot="end">
          <IonButton aria-label="Scanner" @click="scanOpen = true"><IonIcon slot="icon-only" :icon="barcodeOutline" aria-hidden="true" /></IonButton>
        </IonButtons>
      </IonToolbar>
      <IonToolbar>
        <IonSearchbar v-model="search" placeholder="Nom, référence, code-barres, marque" :debounce="150" />
      </IonToolbar>
      <IonToolbar>
        <IonSegment v-model="segment">
          <IonSegmentButton value="all"><IonLabel>Tous</IonLabel></IonSegmentButton>
          <IonSegmentButton value="low"><IonLabel>Stock bas ({{ store.low.length }})</IonLabel></IonSegmentButton>
        </IonSegment>
      </IonToolbar>
      <IonToolbar v-if="locations.length">
        <IonSelect v-model="locationPath" label="Emplacement" interface="action-sheet" cancel-text="Annuler" class="ion-padding-horizontal">
          <IonSelectOption :value="null">Tous les emplacements</IonSelectOption>
          <IonSelectOption v-for="l in locations" :key="l.path" :value="l.path">{{ '\u2003'.repeat(l.depth) }}{{ l.name }} ({{ l.count }})</IonSelectOption>
        </IonSelect>
      </IonToolbar>
    </IonHeader>

    <IonContent>
      <PullToRefresh :refresh="refreshPage" />
      <div class="ion-padding-horizontal ion-padding-top"><IonNote>{{ syncedLabel }}</IonNote></div>

      <IonList>
        <IonItem v-for="a in visible" :key="a.id" :router-link="{ name: 'stock-article', params: { id: a.id } }" detail>
          <IonThumbnail slot="start">
            <img v-if="a.image_url" :src="a.image_url" :style="imagePaddingStyle(a.image_padding)" alt="" loading="lazy" />
            <IonIcon v-else :icon="cubeOutline" class="placeholder" aria-hidden="true" />
          </IonThumbnail>
          <IonLabel class="ion-text-wrap">
            <h3>{{ a.designation }}</h3>
            <p>{{ [a.reference, a.brand?.name, a.location].filter(Boolean).join(' · ') }}</p>
          </IonLabel>
          <div slot="end" class="qty">
            <strong>{{ formatQty(store.quantityOf(a)) }}</strong> <span>{{ a.unit ?? '' }}</span>
            <IonBadge v-if="stockBadge({ quantity: store.quantityOf(a), is_low: a.is_low }).color !== 'success'" :color="stockBadge({ quantity: store.quantityOf(a), is_low: a.is_low }).color">
              {{ stockBadge({ quantity: store.quantityOf(a), is_low: a.is_low }).label }}
            </IonBadge>
          </div>
        </IonItem>
      </IonList>
      <LoadMore :has-more="hasMore" @more="more" />
      <div v-if="!list.length" class="ion-padding ion-text-center">
        <IonText color="medium"><p>{{ store.items.length ? 'Aucun article trouvé.' : 'Aucun article sur le téléphone : tirez pour actualiser avec le réseau.' }}</p></IonText>
      </div>

      <BarcodeScanner v-model:open="scanOpen" @code="onCode" />
    </IonContent>
  </IonPage>
</template>

<style scoped>
.qty {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.25rem;
}

.placeholder {
  width: 100%;
  height: 100%;
  color: var(--ion-color-medium);
}

ion-thumbnail img {
  object-fit: contain;
}
</style>
