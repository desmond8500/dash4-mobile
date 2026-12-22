<script setup lang="ts">
import ViewModeButton from '@/components/ViewModeButton.vue'
import CardList from '@/components/CardList.vue'
import { useViewMode } from '@/composables/useViewMode'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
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
  IonNote,
  IonPage,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  IonText,
  IonThumbnail,
  IonTitle,
  IonToolbar,
  toastController,
} from '@ionic/vue'
import { constructOutline, locationOutline, personOutline, qrCodeOutline } from 'ionicons/icons'
import { loanDueText, TOOL_STATUS_LABELS, locationLabel } from '@dash4/shared'
import { useToolsStore } from '@/stores/tools'
import { useAuthStore } from '@/stores/auth'
import BarcodeScanner from '@/components/BarcodeScanner.vue'
import { matches } from '@/utils/home'
import { scannerSupported } from '@/utils/stock'
import { displayedStatus, toolColor } from '@/utils/tools'
import { useProgressive } from '@/composables/useProgressive'
import LoadMore from '@/components/LoadMore.vue'
import PullToRefresh from '@/components/PullToRefresh.vue'

/** Outillage : outils visibles par le compte (hors ligne), scan de l'étiquette QR pour ouvrir la fiche. */
const viewMode = useViewMode('tools')
const store = useToolsStore()
const auth = useAuthStore()
const router = useRouter()
const canScan = scannerSupported()
const scanOpen = ref(false)
const seeAll = auth.can('tools.view')
const segment = ref<'all' | 'available' | 'lent' | 'late' | 'mine'>(seeAll ? 'all' : 'mine')
const query = ref('')

onMounted(() => void store.load().then(() => store.refresh()).catch(() => undefined))

async function refreshPage(): Promise<void> {
  await store.refresh().catch(() => undefined)
}

const statusOf = (t: (typeof store.items)[number]) => displayedStatus(t, store.pendingFor(t.id))
const shown = computed(() =>
  store.visible
    .filter((t) => {
      const s = statusOf(t)
      if (segment.value === 'available') return s === 'available'
      if (segment.value === 'lent') return s === 'lent' || s === 'late'
      if (segment.value === 'late') return s === 'late'
      if (segment.value === 'mine') return t.current_loan?.borrower_id === auth.user?.id
      return true
    })
    .filter((t) => !query.value.trim() || matches(query.value, t.name, t.code, t.serial_number, t.article?.designation, t.current_loan?.borrower_label)),
)

async function onCode(code: string): Promise<void> {
  const found = store.byScan(code)
  if (found) {
    void router.push({ name: 'tool', params: { id: found.id } })
    return
  }
  query.value = code
  const toast = await toastController.create({ message: `Aucun outil avec le code ${code}.`, duration: 3000, color: 'warning' })
  await toast.present()
}

// Longue liste : la suite s'affiche au défilement
const { visible, hasMore, more } = useProgressive(shown, () => [query.value, segment.value])
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonButtons slot="start"><IonBackButton default-href="/accueil" text="Retour" /></IonButtons>
        <IonTitle>Outillage</IonTitle>
        <IonButtons slot="end">
          <ViewModeButton v-model="viewMode" />
          <IonButton v-if="canScan" aria-label="Scanner l'étiquette d'un outil" @click="scanOpen = true"><IonIcon slot="icon-only" :icon="qrCodeOutline" aria-hidden="true" /></IonButton>
        </IonButtons>
      </IonToolbar>
      <IonToolbar v-if="seeAll">
        <IonSegment v-model="segment" scrollable>
          <IonSegmentButton value="all"><IonLabel>Tous</IonLabel></IonSegmentButton>
          <IonSegmentButton value="available"><IonLabel>Disponibles</IonLabel></IonSegmentButton>
          <IonSegmentButton value="lent"><IonLabel>Prêtés</IonLabel></IonSegmentButton>
          <IonSegmentButton v-if="store.lateCount" value="late"><IonLabel>En retard ({{ store.lateCount }})</IonLabel></IonSegmentButton>
          <IonSegmentButton v-if="store.mine.length" value="mine"><IonLabel>Chez moi</IonLabel></IonSegmentButton>
        </IonSegment>
      </IonToolbar>
      <IonToolbar><IonSearchbar v-model="query" :debounce="150" placeholder="Outil, numéro, emprunteur…" aria-label="Rechercher un outil" /></IonToolbar>
    </IonHeader>
    <IonContent>
      <PullToRefresh :refresh="refreshPage" />
      <CardList v-if="viewMode === 'cards'" :items="visible" :to="(t) => ({ name: 'tool', params: { id: t.id } })">
        <template #card="{ item }">
          <div class="card-head">
            <IonThumbnail class="thumb">
              <img v-if="item.image_url" :src="item.image_url" alt="" loading="lazy" />
              <IonIcon v-else :icon="constructOutline" aria-hidden="true" />
            </IonThumbnail>
            <div>
              <span class="card-title">{{ item.name }}</span>
              <span class="card-sub">{{ [item.code, item.serial_number ? `S/N ${item.serial_number}` : null].filter(Boolean).join(' · ') }}</span>
            </div>
          </div>
          <div class="card-meta">
            <span><IonIcon :icon="locationOutline" aria-hidden="true" /> {{ item.storage_location ? locationLabel(item.storage_location) : 'Emplacement non indiqué' }}</span>
            <span v-if="item.current_loan"><IonIcon :icon="personOutline" aria-hidden="true" /> {{ item.current_loan.borrower_label }} ·&nbsp;<IonText :color="toolColor(item.current_loan.state)">{{ loanDueText(item.current_loan) }}</IonText></span>
          </div>
          <div class="card-foot"><IonNote :color="toolColor(statusOf(item))"><strong>{{ TOOL_STATUS_LABELS[statusOf(item)] }}</strong></IonNote></div>
        </template>
      </CardList>
      <IonList v-else>
        <IonItem v-for="t in visible" :key="t.id" button :router-link="{ name: 'tool', params: { id: t.id } }">
          <IonThumbnail slot="start" class="thumb">
            <img v-if="t.image_url" :src="t.image_url" alt="" loading="lazy" />
            <IonIcon v-else :icon="constructOutline" aria-hidden="true" />
          </IonThumbnail>
          <IonLabel class="ion-text-wrap">
            <h2>{{ t.name }}</h2>
            <p>{{ [t.code, t.storage_location ? locationLabel(t.storage_location) : null].filter(Boolean).join(' · ') }}</p>
            <p v-if="t.current_loan">
              Chez {{ t.current_loan.borrower_label }} ·
              <IonText :color="toolColor(t.current_loan.state)">{{ loanDueText(t.current_loan) }}</IonText>
            </p>
          </IonLabel>
          <IonNote slot="end" :color="toolColor(statusOf(t))">{{ TOOL_STATUS_LABELS[statusOf(t)] }}</IonNote>
        </IonItem>
      </IonList>
      <LoadMore :has-more="hasMore" @more="more" />
      <p v-if="store.loaded && !shown.length" class="ion-padding ion-text-center">
        <IonText color="medium">{{ seeAll ? 'Aucun outil ne correspond.' : 'Aucun outil en prêt chez vous.' }}</IonText>
      </p>
      <BarcodeScanner v-model:open="scanOpen" title="Scanner un outil" @code="onCode" />
    </IonContent>
  </IonPage>
</template>

<style scoped>
.thumb {
  --size: 52px;
  --border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #fff;
  color: var(--ion-color-medium);
  font-size: 1.5rem;
}
.thumb img {
  object-fit: contain;
}
</style>
