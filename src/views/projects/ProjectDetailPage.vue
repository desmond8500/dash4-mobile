<script setup lang="ts">
import LinkedContacts from '@/components/LinkedContacts.vue'
import MarkdownView from '@/components/MarkdownView.vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  IonBackButton,
  IonBadge,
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
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  IonText,
  IonTextarea,
  IonTitle,
  IonToolbar,
  alertController,
  toastController,
} from '@ionic/vue'
import { useAuthStore } from '@/stores/auth'
import CommentsSection from '@/components/CommentsSection.vue'
import {
  addCircleOutline,
  constructOutline,
  createOutline,
  locateOutline,
  mapOutline,
  cloudOfflineOutline,
  cloudUploadOutline,
  documentOutline,
  linkOutline,
  navigateOutline,
  pinOutline,
} from 'ionicons/icons'
import type { Document } from '@dash4/shared'
import { api } from '@/services/api'
import { useProjectsStore } from '@/stores/projects'
import { useSyncStore } from '@/stores/sync'
import ClientLogo from '@/components/ClientLogo.vue'
import QuoteList from '@/components/QuoteList.vue'
import { useQuotesStore } from '@/stores/quotes'
import InvoiceList from '@/components/InvoiceList.vue'
import { useInvoicesStore } from '@/stores/invoices'
import { useJournalsStore } from '@/stores/journals'
import { useTasksStore } from '@/stores/tasks'
import { PROJECT_TAB_SLUGS, projectTabFromSlug, projectTabs, type ProjectTab } from '@/utils/projectTabs'
import { directionsUrl, fileSize, mapUrl, periodLabel, projectStatusColor, roundCoordinate } from '@/utils/projects'

const props = defineProps<{ id: string }>()
const auth = useAuthStore()
const store = useProjectsStore()
const sync = useSyncStore()

const projectId = computed(() => Number(props.id))
const project = computed(() => store.find(projectId.value))
const pendingNotes = computed(() => store.pendingNotes(projectId.value))
const quotes = useQuotesStore()
const projectQuotes = computed(() => quotes.ofProject(projectId.value))
const invoices = useInvoicesStore()
const projectInvoices = computed(() => invoices.ofProject(projectId.value))
const journals = useJournalsStore()
const projectJournals = computed(() => journals.sorted.filter((j) => j.project_id === projectId.value))
const pendingJournals = computed(() => journals.pending.filter((p) => Number(p.payload.project_id) === projectId.value))
const tasks = useTasksStore()
const projectTasks = computed(() => tasks.all.filter((t) => t.project_id === projectId.value))
const pendingTasks = computed(() => tasks.pendingCreated.filter((p) => Number(p.payload.project_id) === projectId.value))

const currentRoute = useRoute()
const router = useRouter()
const tabs = computed(() =>
  projectTabs(
    { journals: journals.allowed(), tasks: tasks.allowed(), quotes: quotes.allowed(), invoices: invoices.allowed() },
    {
      notes: (project.value?.notes ?? []).length + pendingNotes.value.length,
      journals: projectJournals.value.length + pendingJournals.value.length,
      tasks: projectTasks.value.length + pendingTasks.value.length,
      quotes: projectQuotes.value.length,
      invoices: projectInvoices.value.length,
      documents: documents.value?.length ?? null,
    },
  ),
)
// Onglet gardé dans l'adresse (`?onglet=rapports`) : le retour depuis un rapport rouvre le bon onglet
const tab = computed<ProjectTab>({
  get: () => projectTabFromSlug(currentRoute.query.onglet, tabs.value),
  set: (value) => void router.replace({ query: { ...currentRoute.query, onglet: value === 'info' ? undefined : PROJECT_TAB_SLUGS[value] } }),
})
// Localisation du chantier : position du téléphone ou adresse, envoyées par la file d'attente
const locating = ref(false)
const locationPending = computed(() => sync.pending.some((p) => p.method === 'PATCH' && p.path === `projects/${projectId.value}`))
const canAddEquipment = computed(() => auth.canAny(['sites.update', 'sites.update.own']))

async function say(message: string, color?: string): Promise<void> {
  const t = await toastController.create({ message, duration: 3000, position: 'top', color })
  await t.present()
}
async function savedLocation(): Promise<void> {
  await say(sync.online ? 'Localisation enregistrée.' : 'Localisation gardée sur le téléphone, envoyée dès le retour du réseau.')
}

function capturePosition(): void {
  const p = project.value
  if (!p) return
  if (!navigator.geolocation) {
    void say("La position n'est pas disponible sur ce téléphone.", 'warning')
    return
  }
  locating.value = true
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      locating.value = false
      const latitude = roundCoordinate(pos.coords.latitude)
      const longitude = roundCoordinate(pos.coords.longitude)
      const accuracy = Math.round(pos.coords.accuracy)
      const apply = async () => {
        await store.setLocation(p, { latitude, longitude })
        await savedLocation()
      }
      const alert = await alertController.create({
        header: 'Position du chantier',
        message: `${latitude}, ${longitude} (précision ± ${accuracy} m). ${p.latitude !== null ? 'Remplacer la position enregistrée ?' : 'Enregistrer cette position pour le projet ?'}`,
        buttons: [{ text: 'Annuler', role: 'cancel' }, { text: 'Enregistrer', handler: () => void apply() }],
      })
      await alert.present()
    },
    () => {
      locating.value = false
      void say('Position refusée ou introuvable. Vérifiez que la localisation est activée.', 'warning')
    },
    { enableHighAccuracy: true, timeout: 20000 },
  )
}

async function editAddress(): Promise<void> {
  const p = project.value
  if (!p) return
  const alert = await alertController.create({
    header: 'Adresse du chantier',
    inputs: [{ name: 'address', type: 'textarea', value: p.address ?? '', placeholder: 'Quartier, rue, ville…', attributes: { maxlength: 255 } }],
    buttons: [
      { text: 'Annuler', role: 'cancel' },
      {
        text: 'Enregistrer',
        handler: (data: { address: string }) => {
          void store.setLocation(p, { address: data.address.trim() || null }).then(savedLocation)
        },
      },
    ],
  })
  await alert.present()
}

async function clearPosition(): Promise<void> {
  const p = project.value
  if (!p) return
  const alert = await alertController.create({
    header: 'Retirer la position',
    message: "La position GPS du chantier sera effacée (l'adresse reste).",
    buttons: [
      { text: 'Annuler', role: 'cancel' },
      { text: 'Retirer', role: 'destructive', handler: () => void store.setLocation(p, { latitude: null, longitude: null }).then(savedLocation) },
    ],
  })
  await alert.present()
}

const shortDate = (iso: string | null | undefined) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('fr-FR') : '')

const route = computed(() =>
  project.value ? directionsUrl(project.value.latitude, project.value.longitude, project.value.address) : null,
)

const newNote = ref('')
const saving = ref(false)

// Documents : seulement avec le réseau (fichiers privés, non copiés sur le téléphone)
const documents = ref<Document[] | null>(null)
const documentsError = ref<string | null>(null)
const opening = ref<number | null>(null)

async function loadDocuments(): Promise<void> {
  documentsError.value = null
  try {
    documents.value = await api.documents.list('projects', projectId.value)
  } catch {
    documentsError.value = 'Documents disponibles seulement avec le réseau.'
  }
}

async function openDocument(doc: Document): Promise<void> {
  opening.value = doc.id
  try {
    const blob = await api.documents.download(doc)
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    const toast = await toastController.create({ message: (e as Error).message, duration: 3000, position: 'top', color: 'danger' })
    await toast.present()
  } finally {
    opening.value = null
  }
}

async function addNote(): Promise<void> {
  const body = newNote.value.trim()
  if (!body) return
  saving.value = true
  try {
    await store.addNote(projectId.value, body)
    newNote.value = ''
    const toast = await toastController.create({
      message: sync.online ? 'Note ajoutée.' : 'Note enregistrée sur le téléphone, envoyée dès le retour du réseau.',
      duration: 2000,
      position: 'top',
    })
    await toast.present()
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  await store.load()
  if (project.value) void loadDocuments()
  void quotes.load().then(() => quotes.refresh()).catch(() => undefined)
  void invoices.load().then(() => invoices.refresh()).catch(() => undefined)
  void journals.load()
  void tasks.load()
})
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonButtons slot="start">
          <IonBackButton default-href="/projets" text="Projets" />
        </IonButtons>
        <IonTitle>{{ project?.name ?? 'Projet' }}</IonTitle>
      </IonToolbar>
      <IonToolbar v-if="project">
        <IonSegment :value="tab" scrollable @ion-change="(e) => (tab = e.detail.value as ProjectTab)">
          <IonSegmentButton v-for="t in tabs" :key="t.value" :value="t.value">
            <IonLabel>{{ t.label }}<span v-if="t.count" class="count">{{ t.count }}</span></IonLabel>
          </IonSegmentButton>
        </IonSegment>
      </IonToolbar>
    </IonHeader>

    <IonContent>
      <div v-if="!project" class="ion-padding ion-text-center">
        <IonText color="medium"><p>Ce projet n'est pas disponible sur le téléphone.</p></IonText>
      </div>

      <template v-else>
        <IonList v-if="tab === 'info'" inset>
          <IonItem>
            <ClientLogo slot="start" :name="project.name" :url="project.logo_url" :size="56" />
            <IonLabel class="ion-text-wrap">
              <h1>{{ project.name }}</h1>
              <p>{{ project.client?.name }}</p>
            </IonLabel>
            <IonBadge slot="end" :color="projectStatusColor(project.status.value)">{{ project.status.label }}</IonBadge>
          </IonItem>
          <IonItem v-if="auth.canAny(['sites.view', 'sites.view.own'])" :router-link="{ name: 'site', params: { projectId: project.id } }" detail>
            <IonLabel>Chantier : systèmes et équipements</IonLabel>
          </IonItem>
          <IonItem v-if="canAddEquipment" :router-link="{ name: 'equipment-new', params: { projectId: project.id } }" detail>
            <IonIcon slot="start" :icon="constructOutline" color="primary" aria-hidden="true" />
            <IonLabel>Ajouter un équipement au chantier</IonLabel>
          </IonItem>
          <IonItem v-if="project.client" :router-link="{ name: 'client', params: { id: project.client.id } }" detail>
            <IonLabel>Fiche du client</IonLabel>
          </IonItem>
          <IonItem v-if="project.manager">
            <IonLabel>Chef de projet</IonLabel>
            <IonNote slot="end">{{ project.manager.full_name }}</IonNote>
          </IonItem>
          <IonItem v-if="project.start_date || project.end_date">
            <IonLabel>Période</IonLabel>
            <IonNote slot="end">{{ periodLabel(project.start_date, project.end_date) }}</IonNote>
          </IonItem>
          <IonItem v-if="project.description">
            <IonLabel class="ion-text-wrap"><MarkdownView :text="project.description" /></IonLabel>
          </IonItem>
        </IonList>

        <IonList v-if="tab === 'info'" inset>
          <IonListHeader>
            <IonLabel>Localisation</IonLabel>
            <IonIcon v-if="locationPending" :icon="cloudUploadOutline" color="warning" class="pending-icon" aria-label="En attente d'envoi" />
          </IonListHeader>
          <IonItem :button="project.can_update" :detail="false" @click="project.can_update && editAddress()">
            <IonIcon slot="start" :icon="createOutline" aria-hidden="true" />
            <IonLabel class="ion-text-wrap">
              <p>Adresse</p>
              <h3>{{ project.address || 'Aucune adresse' }}</h3>
            </IonLabel>
          </IonItem>
          <IonItem v-if="project.latitude !== null && project.longitude !== null" :href="mapUrl(project.latitude, project.longitude) ?? undefined" target="_blank" detail>
            <IonIcon slot="start" :icon="mapOutline" aria-hidden="true" />
            <IonLabel>
              <p>Position GPS</p>
              <h3>{{ project.latitude }}, {{ project.longitude }}</h3>
            </IonLabel>
          </IonItem>
          <IonItem v-if="route" :href="route" target="_blank" detail>
            <IonIcon slot="start" :icon="navigateOutline" color="primary" aria-hidden="true" />
            <IonLabel>Itinéraire vers le chantier</IonLabel>
          </IonItem>
          <IonItem v-if="project.can_update" lines="none">
            <IonButton size="small" :disabled="locating" @click="capturePosition">
              <IonSpinner v-if="locating" slot="start" name="crescent" />
              <IonIcon v-else slot="start" :icon="locateOutline" />
              {{ project.latitude !== null ? 'Remplacer par ma position' : 'Enregistrer ma position' }}
            </IonButton>
            <IonButton v-if="project.latitude !== null" size="small" fill="clear" color="danger" @click="clearPosition">Retirer</IonButton>
          </IonItem>
          <IonItem v-if="project.can_update && project.latitude === null" lines="none">
            <IonNote class="ion-text-wrap">Sur le chantier, touchez « Enregistrer ma position » : l'itinéraire mènera directement au bon endroit.</IonNote>
          </IonItem>
        </IonList>

        <LinkedContacts v-if="tab === 'info'" type="projects" :id="project.id" />

        <IonList v-if="tab === 'info' && (project.links ?? []).length" inset>
          <IonListHeader><IonLabel>Liens</IonLabel></IonListHeader>
          <IonItem v-for="link in project.links" :key="link.id" :href="link.url" target="_blank" rel="noopener noreferrer" detail>
            <IonIcon slot="start" :icon="linkOutline" aria-hidden="true" />
            <IonLabel class="ion-text-wrap">{{ link.label || link.url }}</IonLabel>
          </IonItem>
        </IonList>

        <IonList v-if="tab === 'journals'" inset>
          <IonListHeader>
            <IonLabel>Rapports d'intervention</IonLabel>
            <IonButton v-if="auth.can('journals.create')" :router-link="{ name: 'journal-new', query: { project_id: project.id } }">
              <IonIcon slot="start" :icon="addCircleOutline" />
              Nouveau
            </IonButton>
          </IonListHeader>
          <IonItem v-for="p in pendingJournals" :key="p.id">
            <IonIcon slot="start" :icon="cloudOfflineOutline" color="medium" aria-hidden="true" />
            <IonLabel class="ion-text-wrap">
              <h3>{{ p.payload.title }}</h3>
              <p>
                <IonText v-if="p.lastError" color="danger">{{ p.lastError }}</IonText>
                <template v-else>En attente d'envoi</template>
              </p>
            </IonLabel>
          </IonItem>
          <IonItem v-for="j in projectJournals" :key="j.id" :router-link="{ name: 'journal', params: { id: j.id } }" detail>
            <IonLabel class="ion-text-wrap">
              <h3>{{ j.title }}</h3>
              <p>{{ shortDate(j.date) }}</p>
            </IonLabel>
            <IonBadge slot="end" color="medium">{{ j.type.label }}</IonBadge>
          </IonItem>
          <IonItem v-if="!projectJournals.length && !pendingJournals.length">
            <IonLabel color="medium" class="ion-text-wrap">Aucun rapport. Touchez « Nouveau » pour noter une intervention sur ce projet, même sans réseau.</IonLabel>
          </IonItem>
        </IonList>

        <IonList v-if="tab === 'tasks'" inset>
          <IonListHeader>
            <IonLabel>Tâches</IonLabel>
            <IonButton v-if="auth.can('tasks.create')" :router-link="{ name: 'task-new', query: { project_id: project.id } }">
              <IonIcon slot="start" :icon="addCircleOutline" />
              Nouvelle
            </IonButton>
          </IonListHeader>
          <IonItem v-for="p in pendingTasks" :key="p.id">
            <IonIcon slot="start" :icon="cloudOfflineOutline" color="medium" aria-hidden="true" />
            <IonLabel class="ion-text-wrap">
              <h3>{{ p.payload.title }}</h3>
              <p>
                <IonText v-if="p.lastError" color="danger">{{ p.lastError }}</IonText>
                <template v-else>En attente d'envoi</template>
              </p>
            </IonLabel>
          </IonItem>
          <IonItem v-for="t in projectTasks" :key="t.id" :router-link="{ name: 'task', params: { id: t.id } }" detail>
            <IonLabel class="ion-text-wrap">
              <h3>{{ t.title }}</h3>
              <p>{{ [t.status.label, shortDate(t.due_date)].filter(Boolean).join(' · ') }}</p>
            </IonLabel>
          </IonItem>
          <IonItem v-if="!projectTasks.length && !pendingTasks.length">
            <IonLabel color="medium">Aucune tâche sur ce projet.</IonLabel>
          </IonItem>
        </IonList>

        <template v-if="tab === 'invoices'">
          <InvoiceList :invoices="projectInvoices" />
          <p v-if="!projectInvoices.length" class="empty">Aucune facture pour ce projet.</p>
        </template>

        <IonList v-if="tab === 'notes'" inset>
          <IonListHeader><IonLabel>Notes</IonLabel></IonListHeader>
          <template v-if="project.can_update">
            <IonItem>
              <IonTextarea v-model="newNote" placeholder="Ajouter une note (même sans réseau)" :auto-grow="true" />
            </IonItem>
            <IonItem v-if="newNote.trim()" lines="none">
              <IonButton slot="end" :disabled="saving" @click="addNote">Ajouter</IonButton>
            </IonItem>
          </template>
          <IonItem v-for="item in pendingNotes" :key="item.id">
            <IonIcon slot="start" :icon="cloudUploadOutline" color="warning" aria-hidden="true" />
            <IonLabel class="ion-text-wrap">
              <MarkdownView class="body" :text="String(item.payload.body ?? '')" />
              <p>{{ item.lastError ?? "En attente d'envoi" }}</p>
            </IonLabel>
          </IonItem>
          <IonItem v-for="note in project.notes ?? []" :key="note.id">
            <IonIcon v-if="note.is_pinned" slot="start" :icon="pinOutline" color="primary" aria-label="Épinglée" />
            <IonLabel class="ion-text-wrap">
              <MarkdownView class="body" :text="note.body" />
              <p>
                {{ note.creator?.full_name ?? '—' }} ·
                {{ note.created_at ? new Date(note.created_at).toLocaleDateString('fr-FR') : '' }}
              </p>
            </IonLabel>
          </IonItem>
          <IonItem v-if="!(project.notes ?? []).length && !pendingNotes.length">
            <IonLabel color="medium">Aucune note.</IonLabel>
          </IonItem>
        </IonList>

        <template v-if="tab === 'quotes'">
          <QuoteList :quotes="projectQuotes" />
          <p v-if="!projectQuotes.length" class="empty">Aucun devis pour ce projet.</p>
        </template>

        <IonList v-if="tab === 'documents'" inset>
          <IonListHeader><IonLabel>Documents</IonLabel></IonListHeader>
          <IonItem v-if="documentsError">
            <IonLabel color="medium" class="ion-text-wrap">{{ documentsError }}</IonLabel>
            <IonButton slot="end" fill="clear" @click="loadDocuments">Réessayer</IonButton>
          </IonItem>
          <IonItem v-else-if="documents === null">
            <IonSpinner name="crescent" />
          </IonItem>
          <template v-else>
            <IonItem v-for="doc in documents" :key="doc.id" button :disabled="opening === doc.id" @click="openDocument(doc)">
              <IonIcon slot="start" :icon="documentOutline" aria-hidden="true" />
              <IonLabel class="ion-text-wrap">
                <h3>{{ doc.name }}</h3>
                <p>{{ fileSize(doc.size) }}</p>
              </IonLabel>
              <IonSpinner v-if="opening === doc.id" slot="end" name="crescent" />
            </IonItem>
            <IonItem v-if="!documents.length">
              <IonLabel color="medium">Aucun document.</IonLabel>
            </IonItem>
          </template>
        </IonList>
        <CommentsSection v-if="tab === 'comments'" type="projects" :id="project.id" />
      </template>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.count {
  margin-left: 0.35rem;
  padding: 0 0.4rem;
  border-radius: 0.6rem;
  font-size: 0.75em;
  background: var(--ion-color-light-shade, #d7d8da);
  color: var(--ion-text-color);
}

.pending-icon {
  margin-right: 1rem;
  font-size: 1.1rem;
}

.empty {
  text-align: center;
  color: var(--ion-color-medium);
  padding: 1rem;
}

.pre {
  white-space: pre-line;
}

.body {
  color: var(--ion-text-color);
}
</style>
