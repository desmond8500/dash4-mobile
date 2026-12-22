<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonFab,
  IonFabButton,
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
  IonTextarea,
  IonTitle,
  IonToolbar,
  alertController,
  toastController,
} from '@ionic/vue'
import {
  add,
  addCircleOutline,
  arrowDown,
  arrowUp,
  cloudUploadOutline,
  documentTextOutline,
  eyeOffOutline,
  eyeOutline,
  personOutline,
  trashOutline,
} from 'ionicons/icons'
import {
  SURVEY_COLORS,
  addSurveyNode,
  removeSurveyNode,
  shiftSurveyNode,
  surveyDescendants,
  surveySections,
  updateSurveyNode,
  type SiteSurvey,
  type SiteSurveyNode,
} from '@dash4/shared'
import { useAuthStore } from '@/stores/auth'
import { useSiteSurveysStore } from '@/stores/siteSurveys'
import { useStockStore } from '@/stores/stock'
import { useClientsStore } from '@/stores/clients'
import { useSyncStore } from '@/stores/sync'
import { pendingForSurvey, surveyClientLabel } from '@/utils/siteSurveys'
import SearchSelect, { type SearchOption } from '@/components/SearchSelect.vue'
import MindmapCanvas from '@/components/surveys/MindmapCanvas.vue'

/**
 * Carte d'une visite de chantier, au doigt et sans réseau : le titre au centre, une branche par besoin, les
 * équipements avec article et quantité. Gardée sur le téléphone à chaque changement, envoyée par la file d'attente.
 */
const props = defineProps<{ uuid: string }>()
const router = useRouter()
const auth = useAuthStore()
const store = useSiteSurveysStore()
const stock = useStockStore()
const clients = useClientsStore()
const sync = useSyncStore()

const ROOT = 'root'
const survey = ref<SiteSurvey | null>(null)
const dirty = ref(false)
const selected = ref<string | null>(null)
const collapsed = ref(new Set<string>())
const infoOpen = ref(false)
const canvas = ref<InstanceType<typeof MindmapCanvas> | null>(null)

const canEdit = computed(() => auth.can('site_surveys.update') || auth.can('site_surveys.create'))
const node = computed(() => (selected.value && selected.value !== ROOT ? survey.value?.nodes.find((n) => n.id === selected.value) ?? null : null))
const children = computed(() => (node.value ? survey.value!.nodes.filter((n) => n.parent_id === node.value!.id).length : 0))
const waiting = computed(() => (survey.value ? pendingForSurvey(sync.pending, survey.value.uuid).length > 0 : false))
const articleOptions = computed<SearchOption[]>(() =>
  stock.active.map((a) => ({ value: a.id, label: a.designation, detail: [a.reference, a.brand?.name].filter(Boolean).join(' · ') || null, image: a.image_url ?? null, imagePadding: a.image_padding })),
)
const clientOptions = computed<SearchOption[]>(() => clients.sortedClients.map((c) => ({ value: c.id, label: c.name })))

onMounted(async () => {
  await store.load()
  survey.value = store.find(props.uuid) ? (JSON.parse(JSON.stringify(store.find(props.uuid))) as SiteSurvey) : null
  if (!survey.value) {
    await store.refresh()
    const found = store.find(props.uuid)
    survey.value = found ? (JSON.parse(JSON.stringify(found)) as SiteSurvey) : null
  }
  if (survey.value && !survey.value.nodes.length) selected.value = ROOT
  void stock.load()
  void clients.load()
})

// Réponse du serveur (client créé, devis, fiches d'articles) : reprise tant que la carte n'a pas été retouchée
watch(
  () => store.items.find((s) => s.uuid === props.uuid),
  (server) => {
    if (!server || !survey.value || waiting.value || dirty.value) return
    survey.value = { ...survey.value, id: server.id, client: server.client, quote_id: server.quote_id, quote: server.quote, revision: server.revision }
  },
)

let timer: ReturnType<typeof setTimeout> | null = null
function touch(next: SiteSurvey): void {
  survey.value = next
  dirty.value = true
  void store.keep(next)
  if (timer) clearTimeout(timer)
  timer = setTimeout(flushSave, 1500)
}
function flushSave(): void {
  if (timer) clearTimeout(timer)
  timer = null
  if (survey.value && dirty.value) {
    void store.send(survey.value)
    dirty.value = false
  }
}
onBeforeRouteLeave(() => {
  flushSave()
  // Visite ouverte puis laissée vide, jamais envoyée : on l'oublie
  const s = survey.value
  if (s && !s.id && !s.nodes.length && !waiting.value) void store.remove(s)
})

function setNodes(nodes: SiteSurveyNode[]): void {
  if (survey.value) touch({ ...survey.value, nodes })
}
function addNode(parentId: string | null): void {
  if (!survey.value) return
  if (parentId) collapsed.value.delete(parentId)
  const { nodes, node: added } = addSurveyNode(survey.value.nodes, parentId)
  setNodes(nodes)
  selected.value = added.id
  setTimeout(() => canvas.value?.reveal(added.id), 50)
}
function change(fields: Partial<SiteSurveyNode>): void {
  if (survey.value && node.value) setNodes(updateSurveyNode(survey.value.nodes, node.value.id, fields))
}
function pickArticle(id: number | null): void {
  if (id === null) return change({ article_id: null, article: null })
  const a = stock.find(id)
  if (!a || !node.value) return
  change({
    article_id: a.id,
    article: { id: a.id, designation: a.designation, reference: a.reference, unit: a.unit },
    label: node.value.label || a.designation,
    unit: node.value.unit ?? a.unit ?? null,
    quantity: node.value.quantity ?? 1,
  })
}
function toggle(id: string): void {
  const next = new Set(collapsed.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  collapsed.value = next
}
async function removeNode(): Promise<void> {
  const n = node.value
  if (!n || !survey.value) return
  const count = surveyDescendants(survey.value.nodes, n.id).size - 1
  const go = () => {
    setNodes(removeSurveyNode(survey.value!.nodes, n.id))
    selected.value = null
  }
  if (!count) return go()
  const alert = await alertController.create({
    header: 'Supprimer la branche',
    message: `Supprimer « ${n.label || 'Sans titre'} » et ses ${count} élément(s) ?`,
    buttons: [{ text: 'Annuler', role: 'cancel' }, { text: 'Supprimer', role: 'destructive', handler: go }],
  })
  await alert.present()
}
function setField<K extends keyof SiteSurvey>(key: K, value: SiteSurvey[K]): void {
  if (survey.value) touch({ ...survey.value, [key]: value })
}
function setProspect(key: keyof SiteSurvey['prospect'], value: string | null | undefined): void {
  if (survey.value) touch({ ...survey.value, prospect: { ...survey.value.prospect, [key]: value?.trim() || null } })
}
function setClient(id: number | null): void {
  if (!survey.value) return
  const c = id ? clients.sortedClients.find((x) => x.id === id) : null
  touch({ ...survey.value, client_id: id, client: c ? { id: c.id, name: c.name } : null })
}

async function toast(message: string): Promise<void> {
  const t = await toastController.create({ message, duration: 3500, position: 'top' })
  await t.present()
}

async function askQuote(): Promise<void> {
  const s = survey.value
  if (!s) return
  const sections = surveySections(s.nodes)
  if (!sections.length) return toast('Donnez un article ou une quantité aux équipements à chiffrer.')
  if (!s.client_id && !s.prospect.name && !s.prospect.contact_name) return toast('Renseignez le client (Informations) avant de demander le devis.')
  const lines = sections.reduce((sum, x) => sum + x.lines.length, 0)
  const alert = await alertController.create({
    header: 'Générer le devis',
    message: `${sections.length} section(s), ${lines} ligne(s), pour ${surveyClientLabel(s)}.${s.quote ? ` Le devis ${s.quote.number} existe déjà : un nouveau brouillon sera créé.` : ''}`,
    buttons: [
      { text: 'Annuler', role: 'cancel' },
      {
        text: 'Créer le devis',
        handler: () => {
          dirty.value = false
          void store.requestQuote(s).then(() => toast(sync.online ? 'Demande de devis envoyée.' : 'Le devis sera créé dès le retour du réseau.'))
        },
      },
    ],
  })
  await alert.present()
}

async function removeSurvey(): Promise<void> {
  const s = survey.value
  if (!s) return
  const alert = await alertController.create({
    header: 'Supprimer la visite',
    message: `Supprimer « ${s.title} » et sa carte ?`,
    buttons: [
      { text: 'Annuler', role: 'cancel' },
      {
        text: 'Supprimer',
        role: 'destructive',
        handler: () => {
          if (timer) clearTimeout(timer)
          timer = null
          dirty.value = false
          infoOpen.value = false
          void store.remove(s).then(() => router.replace('/visites'))
        },
      },
    ],
  })
  await alert.present()
}
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonButtons slot="start"><IonBackButton default-href="/visites" text="" /></IonButtons>
        <IonTitle @click="infoOpen = true">{{ survey?.title ?? 'Visite' }}</IonTitle>
        <IonButtons slot="end">
          <IonIcon v-if="waiting" :icon="cloudUploadOutline" color="warning" class="pending" aria-label="À envoyer" />
          <IonButton aria-label="Informations" @click="infoOpen = true"><IonIcon slot="icon-only" :icon="personOutline" aria-hidden="true" /></IonButton>
          <IonButton v-if="auth.can('quotes.create')" aria-label="Générer le devis" :disabled="store.quotePending(uuid)" @click="askQuote">
            <IonIcon slot="icon-only" :icon="documentTextOutline" aria-hidden="true" />
          </IonButton>
        </IonButtons>
      </IonToolbar>
    </IonHeader>

    <IonContent :scroll-y="false">
      <div v-if="survey" class="canvas">
        <MindmapCanvas ref="canvas" :title="survey.title" :nodes="survey.nodes" :selected="selected" :collapsed="collapsed" @select="(id) => (selected = id)" @toggle="toggle" />
        <div v-if="survey.quote" class="quote-chip">Devis {{ survey.quote.number }}</div>
      </div>
      <div v-else class="ion-padding">
        <IonNote>Cette visite n'est pas sur le téléphone. Synchronisez avec du réseau puis réessayez.</IonNote>
      </div>

      <IonFab v-if="survey && canEdit" slot="fixed" vertical="bottom" horizontal="start">
        <IonFabButton aria-label="Ajouter une branche" @click="addNode(null)"><IonIcon :icon="add" aria-hidden="true" /></IonFabButton>
      </IonFab>

      <!-- Nœud choisi -->
      <IonModal :is-open="!!node && canEdit" :initial-breakpoint="0.55" :breakpoints="[0, 0.55, 0.95]" :backdrop-breakpoint="0.9" @did-dismiss="selected = null">
        <IonContent v-if="node" class="ion-padding">
          <IonList lines="full">
            <IonItem>
              <IonInput label="Libellé" label-placement="stacked" :value="node.label" placeholder="Vidéosurveillance, RDC, Hall…" :debounce="150" @ion-input="(e) => change({ label: String(e.detail.value ?? '') })" />
            </IonItem>
            <SearchSelect
              v-if="stock.allowed()"
              :model-value="node.article_id"
              :options="articleOptions"
              label="Article du catalogue"
              placeholder="Choisir un article"
              null-label="Aucun article"
              @select="pickArticle"
            />
            <IonItem v-else-if="node.article">
              <IonLabel><p>Article</p><h3>{{ node.article.designation }}</h3></IonLabel>
            </IonItem>
            <IonItem>
              <IonInput
                label="Quantité"
                label-placement="stacked"
                type="number"
                inputmode="decimal"
                :value="node.quantity ?? ''"
                placeholder="—"
                @ion-input="(e) => change({ quantity: e.detail.value === '' || e.detail.value == null ? null : Number(String(e.detail.value).replace(',', '.')) })"
              />
              <IonInput slot="end" class="unit" label="Unité" label-placement="stacked" :value="node.unit ?? ''" placeholder="u, m, j" @ion-input="(e) => change({ unit: String(e.detail.value ?? '') || null })" />
            </IonItem>
            <IonItem>
              <IonTextarea label="Notes" label-placement="stacked" :value="node.notes ?? ''" auto-grow placeholder="Contraintes, hauteur, accès, remarques du client…" @ion-input="(e) => change({ notes: String(e.detail.value ?? '') || null })" />
            </IonItem>
          </IonList>
          <IonNote class="hint">
            {{ node.article_id !== null || node.quantity !== null ? 'Ce nœud sera une ligne du devis.' : 'Sans article ni quantité : une branche, qui deviendra une section du devis.' }}
          </IonNote>
          <div class="colors">
            <button v-for="c in SURVEY_COLORS" :key="c" type="button" class="swatch" :class="{ on: node.color === c }" :style="{ background: c }" :aria-label="`Couleur ${c}`" @click="change({ color: c })" />
          </div>
          <div class="actions">
            <IonButton size="small" @click="addNode(node.id)"><IonIcon slot="start" :icon="add" aria-hidden="true" />Sous-branche</IonButton>
            <IonButton size="small" fill="outline" @click="addNode(node.parent_id)"><IonIcon slot="start" :icon="addCircleOutline" aria-hidden="true" />À côté</IonButton>
            <IonButton size="small" fill="clear" aria-label="Monter" @click="setNodes(shiftSurveyNode(survey!.nodes, node.id, -1))"><IonIcon slot="icon-only" :icon="arrowUp" aria-hidden="true" /></IonButton>
            <IonButton size="small" fill="clear" aria-label="Descendre" @click="setNodes(shiftSurveyNode(survey!.nodes, node.id, 1))"><IonIcon slot="icon-only" :icon="arrowDown" aria-hidden="true" /></IonButton>
            <IonButton v-if="children" size="small" fill="clear" :aria-label="collapsed.has(node.id) ? 'Déplier' : 'Replier'" @click="toggle(node.id)">
              <IonIcon slot="icon-only" :icon="collapsed.has(node.id) ? eyeOutline : eyeOffOutline" aria-hidden="true" />
            </IonButton>
            <IonButton size="small" fill="clear" color="danger" aria-label="Supprimer" @click="removeNode"><IonIcon slot="icon-only" :icon="trashOutline" aria-hidden="true" /></IonButton>
          </div>
        </IonContent>
      </IonModal>

      <!-- Informations de la visite -->
      <IonModal :is-open="infoOpen" @did-dismiss="infoOpen = false">
        <IonHeader>
          <IonToolbar>
            <IonTitle>Informations</IonTitle>
            <IonButtons slot="end"><IonButton @click="infoOpen = false">OK</IonButton></IonButtons>
          </IonToolbar>
        </IonHeader>
        <IonContent v-if="survey">
          <IonList>
            <IonItem>
              <IonInput label="Titre" label-placement="stacked" :value="survey.title" :disabled="!canEdit" @ion-input="(e) => setField('title', String(e.detail.value ?? ''))" />
            </IonItem>
            <IonItem>
              <IonInput label="Date de la visite" label-placement="stacked" type="date" :value="survey.visited_at ?? ''" :disabled="!canEdit" @ion-change="(e) => setField('visited_at', String(e.detail.value ?? '') || null)" />
            </IonItem>
            <IonItem>
              <IonInput label="Adresse du chantier" label-placement="stacked" :value="survey.address ?? ''" :disabled="!canEdit" @ion-input="(e) => setField('address', String(e.detail.value ?? '') || null)" />
            </IonItem>

            <IonListHeader><IonLabel>Client</IonLabel></IonListHeader>
            <SearchSelect
              v-if="clientOptions.length"
              :model-value="survey.client_id"
              :options="clientOptions"
              label="Client enregistré"
              null-label="Nouveau client (prospect)"
              :disabled="!canEdit"
              @select="setClient"
            />
            <template v-if="!survey.client_id">
              <IonItem>
                <IonInput label="Société ou nom du client" label-placement="stacked" :value="survey.prospect.name ?? ''" :disabled="!canEdit" @ion-input="(e) => setProspect('name', String(e.detail.value ?? ''))" />
              </IonItem>
              <IonItem>
                <IonInput label="Interlocuteur" label-placement="stacked" placeholder="Prénom Nom" :value="survey.prospect.contact_name ?? ''" :disabled="!canEdit" @ion-input="(e) => setProspect('contact_name', String(e.detail.value ?? ''))" />
              </IonItem>
              <IonItem>
                <IonInput label="Téléphone" label-placement="stacked" type="tel" :value="survey.prospect.phone ?? ''" :disabled="!canEdit" @ion-input="(e) => setProspect('phone', String(e.detail.value ?? ''))" />
              </IonItem>
              <IonItem>
                <IonInput label="E-mail" label-placement="stacked" type="email" :value="survey.prospect.email ?? ''" :disabled="!canEdit" @ion-input="(e) => setProspect('email', String(e.detail.value ?? ''))" />
              </IonItem>
              <IonNote class="ion-padding-horizontal hint">Sa fiche client sera créée avec le devis.</IonNote>
            </template>

            <IonItem>
              <IonTextarea label="Notes générales" label-placement="stacked" auto-grow :value="survey.notes ?? ''" :disabled="!canEdit" @ion-input="(e) => setField('notes', String(e.detail.value ?? '') || null)" />
            </IonItem>
          </IonList>
          <div class="ion-padding">
            <IonButton expand="block" fill="outline" color="danger" @click="removeSurvey"><IonIcon slot="start" :icon="trashOutline" aria-hidden="true" />Supprimer la visite</IonButton>
          </div>
        </IonContent>
      </IonModal>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.canvas {
  position: absolute;
  inset: 0;
}

.quote-chip {
  position: absolute;
  top: 0.5rem;
  left: 50%;
  transform: translateX(-50%);
  background: var(--ion-color-success);
  color: var(--ion-color-success-contrast);
  border-radius: 1rem;
  padding: 0.25rem 0.75rem;
  font-size: 0.85rem;
}

.pending {
  font-size: 1.25rem;
  margin-right: 0.25rem;
}

.unit {
  max-width: 5.5rem;
}

.hint {
  display: block;
  margin: 0.5rem 0;
  font-size: 0.85rem;
}

.colors {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0.5rem 0 0.75rem;
}

.swatch {
  width: 2rem;
  height: 2rem;
  border-radius: 50%;
  border: 2px solid transparent;
}

.swatch.on {
  border-color: var(--ion-text-color);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem;
}
</style>
