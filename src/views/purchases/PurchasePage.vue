<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import {
  IonBackButton,
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonModal,
  IonNote,
  IonPage,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
  toastController,
} from '@ionic/vue'
import { cameraOutline, documentOutline, downloadOutline } from 'ionicons/icons'
import { formatMoney, type Document, type Purchase } from '@dash4/shared'
import { api } from '@/services/api'
import { cachedFetch } from '@/offline/cache'
import { openDocument as openKeptDocument } from '@/offline/files'
import { usePurchasesStore } from '@/stores/purchases'
import { useSyncStore } from '@/stores/sync'
import { formatDate } from '@/utils/projects'
import { isPayable, isReceivable, paymentColor, purchaseColor, receptionDraft, receptionLines } from '@/utils/purchases'
import CommentsSection from '@/components/CommentsSection.vue'
import PullToRefresh from '@/components/PullToRefresh.vue'

/**
 * Achat sur le téléphone : lignes, réceptions, paiements (avec les prix d'achat), documents.
 * Réceptionner et photographier la facture fournisseur marchent hors ligne (file d'attente).
 */
const props = defineProps<{ id: string }>()
const store = usePurchasesStore()
const sync = useSyncStore()

const purchase = ref<Purchase | null>(null)
const offline = ref(false)
const loading = ref(true)
const error = ref<string | null>(null)
const qty = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 2 })
const money = (v: number | undefined) => (v === undefined ? '' : formatMoney(v))
const dateTime = (v: string | null) => (v ? new Date(v).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '')
const canReceive = computed(() => !!purchase.value && isReceivable(purchase.value) && purchase.value.can.receive)
const canAddPhoto = computed(() => !!purchase.value && (purchase.value.can.update || purchase.value.can.receive))
const photosWaiting = computed(() => (purchase.value ? store.pendingPhotos(purchase.value.id) : 0))

async function loadPurchase(): Promise<void> {
  const result = await store.detail(Number(props.id))
  purchase.value = result.purchase
  offline.value = result.offline
  error.value = null
  void loadDocuments()
}

onMounted(async () => {
  try {
    await store.load()
    await loadPurchase()
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    loading.value = false
  }
})

// Documents (facture fournisseur)
const documents = ref<Document[] | null>(null)
const opening = ref<number | null>(null)
async function loadDocuments(): Promise<void> {
  try {
    documents.value = (await cachedFetch(`documents.purchases.${props.id}`, () => api.documents.list('purchases', Number(props.id)))).data ?? []
  } catch {
    documents.value = []
  }
}
async function openDocument(doc: Document): Promise<void> {
  opening.value = doc.id
  try {
    await openKeptDocument(doc)
  } catch (e) {
    await (await toastController.create({ message: (e as Error).message, duration: 3000, position: 'top', color: 'danger' })).present()
  } finally {
    opening.value = null
  }
}
async function onPhoto(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !purchase.value) return
  const sent = await store.addInvoicePhoto(purchase.value, file)
  await (
    await toastController.create({
      message: sent ? 'Photo de la facture jointe à l’achat.' : 'Photo gardée sur le téléphone, envoyée dès le retour du réseau.',
      duration: 2500,
      position: 'top',
    })
  ).present()
  if (sent) void loadDocuments()
}

// Réception
const receiveOpen = ref(false)
const reception = reactive({ quantities: {} as Record<number, number | null>, note: '', error: null as string | null })
function openReceive(): void {
  reception.quantities = receptionDraft(purchase.value?.lines ?? [])
  reception.note = ''
  reception.error = null
  receiveOpen.value = true
}
async function receive(): Promise<void> {
  if (!purchase.value) return
  const { lines, error: problem } = receptionLines(purchase.value.lines ?? [], reception.quantities)
  reception.error = problem
  if (problem) return
  purchase.value = await store.receive(purchase.value, lines, reception.note.trim() || null)
  receiveOpen.value = false
  await (
    await toastController.create({
      message: sync.online ? 'Réception enregistrée : le stock est à jour.' : 'Réception notée sur le téléphone, envoyée dès le retour du réseau.',
      duration: 2500,
      position: 'top',
    })
  ).present()
}
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonButtons slot="start"><IonBackButton default-href="/achats" text="Retour" /></IonButtons>
        <IonTitle>{{ purchase?.number ?? 'Achat' }}</IonTitle>
      </IonToolbar>
    </IonHeader>

    <IonContent>
      <PullToRefresh :refresh="loadPurchase" />
      <div v-if="loading" class="ion-padding ion-text-center"><IonSpinner /></div>
      <div v-else-if="!purchase" class="ion-padding ion-text-center">
        <IonText color="medium"><p>{{ error ?? "Cet achat n'a pas encore été ouvert avec le réseau : il n'est pas disponible hors ligne." }}</p></IonText>
      </div>

      <template v-else>
        <div v-if="offline" class="ion-padding-horizontal ion-padding-top"><IonNote>Hors ligne : dernière version consultée.</IonNote></div>

        <IonList inset>
          <IonItem>
            <IonLabel class="ion-text-wrap">
              <h1>{{ purchase.number }}</h1>
              <h2 v-if="purchase.title">{{ purchase.title }}</h2>
              <p>{{ purchase.provider?.name }}<template v-if="purchase.project"> · {{ purchase.project.name }}</template></p>
              <p v-if="purchase.price_request_number">Demande de prix {{ purchase.price_request_number }}<template v-if="purchase.price_requested_at"> du {{ formatDate(purchase.price_requested_at) }}</template></p>
            </IonLabel>
            <IonBadge slot="end" :color="purchase.is_late ? 'danger' : purchaseColor(purchase.status.value)">{{ purchase.is_late ? 'En retard' : purchase.status.label }}</IonBadge>
          </IonItem>
          <IonItem v-if="purchase.ordered_at"><IonLabel>Commandé le</IonLabel><IonNote slot="end">{{ formatDate(purchase.ordered_at) }}</IonNote></IonItem>
          <IonItem v-if="purchase.expected_at">
            <IonLabel>Livraison prévue</IonLabel>
            <IonNote slot="end" :color="purchase.is_late ? 'danger' : undefined">{{ formatDate(purchase.expected_at) }}</IonNote>
          </IonItem>
          <template v-if="purchase.total !== undefined">
            <IonItem><IonLabel><strong>{{ purchase.tax_mode.value === 'vat' ? 'Total TTC' : 'Total' }}</strong></IonLabel><IonNote slot="end" color="dark"><strong>{{ money(purchase.total) }}</strong></IonNote></IonItem>
            <template v-if="isPayable(purchase) && purchase.payment_status">
              <IonItem><IonLabel>Payé au fournisseur</IonLabel><IonNote slot="end">{{ money(purchase.paid_amount) }}</IonNote></IonItem>
              <IonItem>
                <IonLabel>Reste à payer</IonLabel>
                <IonBadge slot="end" :color="paymentColor(purchase.payment_status.value)">{{ purchase.payment_status.value === 'paid' ? 'Payé' : money(purchase.remaining_amount) }}</IonBadge>
              </IonItem>
            </template>
          </template>
        </IonList>

        <div v-if="canReceive" class="ion-padding-horizontal">
          <IonButton expand="block" color="success" @click="openReceive"><IonIcon slot="start" :icon="downloadOutline" aria-hidden="true" />Réceptionner</IonButton>
        </div>

        <IonList inset>
          <IonListHeader><IonLabel>Lignes</IonLabel></IonListHeader>
          <IonItem v-for="line in purchase.lines ?? []" :key="line.id" :router-link="line.article ? { name: 'stock-article', params: { id: line.article.id } } : undefined" :detail="!!line.article">
            <IonLabel class="ion-text-wrap">
              <h3>{{ line.designation }}</h3>
              <p>
                {{ qty(line.quantity) }} {{ line.unit ?? '' }} commandé(s)
                <template v-if="!['draft', 'price_request'].includes(purchase.status.value)"> · {{ qty(line.received_quantity) }} reçu(s)</template>
                <template v-if="line.unit_cost !== undefined"> · {{ money(line.unit_cost) }} l'unité</template>
              </p>
              <p v-if="!line.article_id"><IonText color="medium">Ligne libre (n'entre pas en stock)</IonText></p>
            </IonLabel>
            <IonBadge v-if="!['draft', 'price_request'].includes(purchase.status.value)" slot="end" :color="line.remaining_quantity <= 0 ? 'success' : 'medium'">
              {{ line.remaining_quantity <= 0 ? 'Reçu' : `Reste ${qty(line.remaining_quantity)}` }}
            </IonBadge>
          </IonItem>
          <IonItem v-if="!purchase.lines?.length"><IonLabel color="medium">Aucune ligne.</IonLabel></IonItem>
        </IonList>

        <IonList v-if="purchase.receptions?.length" inset>
          <IonListHeader><IonLabel>Réceptions</IonLabel></IonListHeader>
          <IonItem v-for="r in purchase.receptions" :key="r.id">
            <IonLabel class="ion-text-wrap">
              <h3>{{ dateTime(r.received_at) }}<template v-if="r.receiver"> · {{ r.receiver.full_name }}</template></h3>
              <p v-for="l in r.lines" :key="l.purchase_line_id">{{ qty(l.quantity) }} × {{ l.designation }}</p>
              <p v-if="r.note"><IonText color="medium">{{ r.note }}</IonText></p>
            </IonLabel>
          </IonItem>
        </IonList>

        <IonList v-if="purchase.payments?.length" inset>
          <IonListHeader><IonLabel>Paiements au fournisseur</IonLabel></IonListHeader>
          <IonItem v-for="p in purchase.payments" :key="p.id">
            <IonLabel class="ion-text-wrap">
              <h3>{{ p.method.label }}</h3>
              <p>{{ formatDate(p.paid_at) }}<template v-if="p.reference"> · {{ p.reference }}</template></p>
            </IonLabel>
            <IonNote slot="end">{{ money(p.amount) }}</IonNote>
          </IonItem>
        </IonList>

        <IonList inset>
          <IonListHeader><IonLabel>Documents (facture fournisseur)</IonLabel></IonListHeader>
          <IonItem v-for="doc in documents ?? []" :key="doc.id" button :disabled="opening === doc.id" @click="openDocument(doc)">
            <IonIcon slot="start" :icon="documentOutline" aria-hidden="true" />
            <IonLabel class="ion-text-wrap"><h3>{{ doc.name }}</h3></IonLabel>
            <IonSpinner v-if="opening === doc.id" slot="end" name="crescent" />
          </IonItem>
          <IonItem v-if="documents === null"><IonSpinner name="crescent" /></IonItem>
          <IonItem v-else-if="!documents.length && !photosWaiting"><IonLabel color="medium">Aucun document.</IonLabel></IonItem>
          <IonItem v-if="photosWaiting"><IonLabel color="medium">{{ photosWaiting }} photo(s) en attente d'envoi</IonLabel></IonItem>
          <IonItem v-if="canAddPhoto" lines="none">
            <label class="photo-button">
              <IonIcon :icon="cameraOutline" aria-hidden="true" /> Photographier la facture
              <input type="file" accept="image/*" capture="environment" hidden @change="onPhoto" />
            </label>
          </IonItem>
        </IonList>

        <CommentsSection type="purchases" :id="purchase.id" />
      </template>

      <IonModal :is-open="receiveOpen" @did-dismiss="receiveOpen = false">
        <IonHeader>
          <IonToolbar>
            <IonButtons slot="start"><IonButton @click="receiveOpen = false">Annuler</IonButton></IonButtons>
            <IonTitle>Réceptionner</IonTitle>
            <IonButtons slot="end"><IonButton strong @click="receive">Enregistrer</IonButton></IonButtons>
          </IonToolbar>
        </IonHeader>
        <IonContent>
          <IonList inset>
            <IonItem v-for="line in (purchase?.lines ?? []).filter((l) => l.remaining_quantity > 0)" :key="line.id">
              <IonInput
                v-model="reception.quantities[line.id]"
                type="number"
                inputmode="decimal"
                min="0"
                :max="line.remaining_quantity"
                label-placement="stacked"
                :label="`${line.designation} (reste ${qty(line.remaining_quantity)})`"
              />
            </IonItem>
          </IonList>
          <IonList inset>
            <IonItem><IonInput v-model="reception.note" label="Remarque" label-placement="stacked" placeholder="Carton abîmé, reliquat…" /></IonItem>
          </IonList>
          <div v-if="reception.error" class="ion-padding-horizontal"><IonText color="danger"><p>{{ reception.error }}</p></IonText></div>
          <div class="ion-padding"><IonButton expand="block" color="success" @click="receive">Enregistrer la réception</IonButton></div>
        </IonContent>
      </IonModal>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.photo-button {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--ion-color-primary);
  font-weight: 600;
  cursor: pointer;
}
</style>
