<script setup lang="ts">
import SearchSelect from '@/components/SearchSelect.vue'
import { computed, onMounted, reactive, ref } from 'vue'
import {
  IonBackButton,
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
  IonPage,
  IonText,
  IonTitle,
  IonToolbar,
  toastController,
  useIonRouter,
} from '@ionic/vue'
import { addOutline, trashOutline } from 'ionicons/icons'
import { useRoute } from 'vue-router'
import { usePurchasesStore } from '@/stores/purchases'
import { useProvidersStore } from '@/stores/providers'
import { useProjectsStore } from '@/stores/projects'
import { useStockStore } from '@/stores/stock'
import { useSyncStore } from '@/stores/sync'
import { buildDraftPayload, type DraftForm } from '@/utils/purchases'

/**
 * Nouveau brouillon d'achat, même sans réseau : fournisseur, projet, articles du stock ou lignes libres,
 * quantités. Pas de prix : le comptable les complète et passe la commande sur le web.
 */
const store = usePurchasesStore()
const providers = useProvidersStore()
const projects = useProjectsStore()
const stock = useStockStore()
const sync = useSyncStore()
const ionRouter = useIonRouter()
const route = useRoute()

const form = reactive<DraftForm>({ providerId: null, projectId: null, title: '', lines: [] })
const freeLine = ref('')
const error = ref<string | null>(null)
const saving = ref(false)

const providerOptions = computed(() => providers.sorted.map((p) => ({ value: p.id, label: p.name, detail: p.contact_name })))
const projectOptions = computed(() => projects.items.filter((p) => !p.deleted_at).map((p) => ({ value: p.id, label: p.name })))
// Articles du fournisseur choisi d'abord
const articleOptions = computed(() =>
  [...stock.active]
    .sort((a, b) => Number(b.provider_id === form.providerId) - Number(a.provider_id === form.providerId))
    .map((a) => ({ value: a.id, label: a.designation, detail: [a.reference, `En stock : ${a.quantity}`].filter(Boolean).join(' · '), image: a.image_url ?? null, imagePadding: a.image_padding })),
)
const articleName = (id: number | null) => stock.find(id ?? 0)?.designation ?? ''

onMounted(async () => {
  await Promise.all([providers.load(), projects.load().catch(() => undefined), stock.load().catch(() => undefined)])
  const providerId = Number(route.query.provider_id)
  if (providerId) form.providerId = providerId
})

function addArticle(id: number | null): void {
  if (!id) return
  const existing = form.lines.find((l) => l.articleId === id)
  if (existing) existing.quantity = (existing.quantity ?? 0) + 1
  else form.lines.push({ articleId: id, designation: '', quantity: 1 })
}
function addFree(): void {
  if (!freeLine.value.trim()) return
  form.lines.push({ articleId: null, designation: freeLine.value.trim(), quantity: 1 })
  freeLine.value = ''
}

async function save(): Promise<void> {
  const { payload, error: problem } = buildDraftPayload(form)
  error.value = problem
  if (!payload) return
  saving.value = true
  try {
    await store.create(payload, providers.byId(payload.provider_id)?.name ?? 'fournisseur')
    await (
      await toastController.create({
        message: sync.online ? 'Brouillon d’achat envoyé : le comptable complète les prix.' : 'Brouillon noté sur le téléphone, envoyé dès le retour du réseau.',
        duration: 2500,
        position: 'top',
      })
    ).present()
    ionRouter.back()
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonButtons slot="start"><IonBackButton default-href="/achats" text="Annuler" /></IonButtons>
        <IonTitle>Nouvel achat</IonTitle>
        <IonButtons slot="end"><IonButton strong :disabled="saving" @click="save">Enregistrer</IonButton></IonButtons>
      </IonToolbar>
    </IonHeader>

    <IonContent>
      <form @submit.prevent="save">
        <IonList inset>
          <SearchSelect v-model="form.providerId" label="Fournisseur *" placeholder="Choisir le fournisseur" :options="providerOptions" />
          <SearchSelect v-model="form.projectId" label="Projet" placeholder="Aucun" null-label="Aucun projet" :options="projectOptions" />
          <IonItem><IonInput v-model="form.title" label="Objet" label-placement="stacked" placeholder="Réassort caméras, chantier…" autocapitalize="sentences" /></IonItem>
          <IonItem v-if="!providerOptions.length" lines="none">
            <IonText color="medium"><p>Aucun fournisseur sur le téléphone : ouvrez Fournisseurs une fois avec le réseau.</p></IonText>
          </IonItem>
        </IonList>

        <IonList inset>
          <IonListHeader><IonLabel>Lignes</IonLabel></IonListHeader>
          <IonItem v-for="(line, i) in form.lines" :key="i">
            <IonInput
              v-model="line.quantity"
              type="number"
              inputmode="decimal"
              min="0.01"
              label-placement="stacked"
              :label="line.articleId ? articleName(line.articleId) : line.designation"
            />
            <IonButton slot="end" fill="clear" color="danger" aria-label="Retirer la ligne" @click="form.lines.splice(i, 1)"><IonIcon :icon="trashOutline" aria-hidden="true" /></IonButton>
          </IonItem>
          <SearchSelect v-if="stock.allowed()" :model-value="null" label="Ajouter un article du stock" placeholder="Rechercher un article" :options="articleOptions" action @select="addArticle" />
          <IonItem>
            <IonInput v-model="freeLine" label="… ou une ligne libre" label-placement="stacked" placeholder="Transport, frais…" @keyup.enter="addFree" />
            <IonButton slot="end" fill="clear" :disabled="!freeLine.trim()" aria-label="Ajouter la ligne" @click="addFree"><IonIcon :icon="addOutline" aria-hidden="true" /></IonButton>
          </IonItem>
        </IonList>

        <div v-if="error" class="ion-padding-horizontal"><IonText color="danger"><p>{{ error }}</p></IonText></div>
        <div class="ion-padding">
          <IonButton expand="block" type="submit" :disabled="saving">Enregistrer le brouillon</IonButton>
          <IonText color="medium"><p class="hint">Sans prix : le comptable complète les prix et passe la commande.</p></IonText>
        </div>
      </form>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.hint {
  font-size: 0.85rem;
  text-align: center;
}
</style>
