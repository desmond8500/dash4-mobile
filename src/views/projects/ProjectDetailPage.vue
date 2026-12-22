<script setup lang="ts">
import LinkedContacts from '@/components/LinkedContacts.vue'
import ProgressRing from '@/components/ProgressRing.vue'
import siteArt from '@/assets/site.webp'
import { useSitesStore } from '@/stores/sites'
import { checkmarkCircle, ellipseOutline, gitNetworkOutline, idCardOutline } from 'ionicons/icons'
import MarkdownView from '@/components/MarkdownView.vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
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
  IonSpinner,
  IonText,
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
  actionSheetController,
  useBackButton,
  alertController,
  toastController,
} from '@ionic/vue'
import { useAuthStore } from '@/stores/auth'
import CommentsSection from '@/components/CommentsSection.vue'
import {
  add,
  arrowBack,
  bookOutline,
  chatbubblesOutline,
  documentTextOutline,
  folderOpenOutline,
  informationCircleOutline,
  readerOutline,
  receiptOutline,
  businessOutline,
  checkboxOutline,
  chevronDown,
  chevronUp,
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
  cameraOutline,
  trashOutline,
} from 'ionicons/icons'
import { PROJECT_STATUS_LABELS, parentProjectOptions, type Document, type ProjectStatus } from '@dash4/shared'
import SearchSelect, { type SearchOption } from '@/components/SearchSelect.vue'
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
import { PROJECT_TAB_SLUGS, directCreate, projectActions, projectTabFromSlug, projectTabs, type ProjectAction, type ProjectTab } from '@/utils/projectTabs'
import { directionsUrl, fileSize, mapUrl, periodLabel, projectStatusColor, roundCoordinate } from '@/utils/projects'
import { openDocument as openKeptDocument } from '@/offline/files'
import { cachedFetch } from '@/offline/cache'
import PullToRefresh from '@/components/PullToRefresh.vue'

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
// Dans une rubrique, le retour (flèche ou bouton du téléphone) revient à la fiche du projet
useBackButton(20, (next) => {
  // Seulement quand cette fiche est à l'écran (les pages précédentes restent en mémoire)
  if (currentRoute.name === 'project' && tab.value !== 'info') tab.value = 'info'
  else next()
})
// Rubriques de la fiche (boutons sous les actions rapides)
const sections = computed(() => tabs.value.filter((t) => t.value !== 'info'))
const SECTION_ICONS: Record<ProjectTab, string> = {
  info: informationCircleOutline,
  notes: readerOutline,
  journals: bookOutline,
  tasks: checkboxOutline,
  quotes: documentTextOutline,
  invoices: receiptOutline,
  documents: folderOpenOutline,
  comments: chatbubblesOutline,
}
const currentSection = computed(() => tabs.value.find((t) => t.value === tab.value))
// Localisation du chantier : position du téléphone ou adresse, envoyées par la file d'attente
const locating = ref(false)
const locationPending = computed(() => sync.pending.some((p) => p.method === 'PATCH' && p.path === `projects/${projectId.value}`))
const canAddEquipment = computed(() => auth.canAny(['sites.update', 'sites.update.own']))

async function say(message: string, color?: string): Promise<void> {
  const t = await toastController.create({ message, duration: 3000, position: 'top', color })
  await t.present()
}
// Photo principale du chantier : prise ou choisie sur le téléphone, envoyée dès que le réseau est là
const photoInput = ref<HTMLInputElement | null>(null)
const localPhotoUrl = ref<string | null>(null)
const photoPending = computed(() => store.pendingPhotos.some((p) => p.projectId === projectId.value))
const photoUrl = computed(() => localPhotoUrl.value ?? project.value?.photo_url ?? null)

async function showPendingPhoto(): Promise<void> {
  if (localPhotoUrl.value) URL.revokeObjectURL(localPhotoUrl.value)
  const blob = photoPending.value ? await store.pendingPhoto(projectId.value) : null
  localPhotoUrl.value = blob ? URL.createObjectURL(blob) : null
}
watch(photoPending, () => void showPendingPhoto())
onBeforeUnmount(() => localPhotoUrl.value && URL.revokeObjectURL(localPhotoUrl.value))

async function onPhoto(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !project.value?.can_update) return
  if (!file.type.startsWith('image/')) return say('Choisissez une image (JPEG, PNG, WebP ou HEIC).', 'warning')
  if (file.size > 10 * 1024 * 1024) return say('Photo trop lourde (10 Mo au plus).', 'warning')
  await store.setPhoto(project.value, file)
  await showPendingPhoto()
  await say(sync.online ? 'Photo du projet enregistrée.' : 'Photo enregistrée, envoyée dès le retour du réseau.', 'success')
}

async function removePhoto(): Promise<void> {
  if (!project.value) return
  const alert = await alertController.create({
    header: 'Retirer la photo du projet ?',
    buttons: [
      { text: 'Annuler', role: 'cancel' },
      { text: 'Retirer', role: 'destructive', handler: () => void store.removePhoto(project.value!).then(showPendingPhoto) },
    ],
  })
  await alert.present()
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

// Actions rapides (onglet Infos) et bouton « + » (tous les onglets)
const actions = computed(() =>
  project.value
    ? projectActions({
        route: !!route.value,
        journal: auth.can('journals.create'),
        task: auth.can('tasks.create'),
        equipment: canAddEquipment.value,
        site: auth.canAny(['sites.view', 'sites.view.own']),
        note: project.value.can_update,
      })
    : [],
)
const ACTION_LABELS: Record<ProjectAction, string> = {
  route: 'Itinéraire',
  journal: 'Rapport',
  task: 'Tâche',
  equipment: 'Équipement',
  site: 'Chantier',
  note: 'Note',
}
const ACTION_ICONS: Record<ProjectAction, string> = {
  route: navigateOutline,
  journal: bookOutline,
  task: checkboxOutline,
  equipment: constructOutline,
  site: businessOutline,
  note: createOutline,
}
const creations = computed(() => actions.value.filter((a) => a === 'journal' || a === 'task' || a === 'equipment' || a === 'note'))
const noteInput = ref<InstanceType<typeof IonTextarea> | null>(null)

function run(action: ProjectAction): void {
  const p = project.value
  if (!p) return
  if (action === 'route' && route.value) window.open(route.value, '_blank')
  else if (action === 'journal') void router.push({ name: 'journal-new', query: { project_id: p.id } })
  else if (action === 'task') void router.push({ name: 'task-new', query: { project_id: p.id } })
  else if (action === 'equipment') void router.push({ name: 'equipment-new', params: { projectId: p.id } })
  else if (action === 'site') void router.push({ name: 'site', params: { projectId: p.id } })
  else if (action === 'note') {
    tab.value = 'notes'
    setTimeout(() => (noteInput.value as unknown as { $el?: { setFocus?: () => void } } | null)?.$el?.setFocus?.(), 300)
  }
}
const NEW_LABELS: Partial<Record<ProjectAction, string>> = {
  journal: "Nouveau rapport d'intervention",
  task: 'Nouvelle tâche',
  equipment: 'Ajouter un équipement au chantier',
  note: 'Nouvelle note',
}
async function onFab(): Promise<void> {
  const direct = directCreate(tab.value, creations.value)
  if (direct) return run(direct)
  const sheet = await actionSheetController.create({
    header: 'Ajouter au projet',
    buttons: [
      ...creations.value.map((a) => ({ text: NEW_LABELS[a]!, icon: ACTION_ICONS[a], handler: () => run(a) })),
      { text: 'Annuler', role: 'cancel' },
    ],
  })
  await sheet.present()
}

// Statut : changé depuis le badge, envoyé par la file d'attente (même hors ligne)
async function changeStatus(): Promise<void> {
  const current = project.value
  if (!current?.can_update) return
  const sheet = await actionSheetController.create({
    header: 'Statut du projet',
    buttons: [
      ...(Object.entries(PROJECT_STATUS_LABELS) as Array<[ProjectStatus, string]>).map(([value, label]) => ({
        text: value === current.status.value ? `${label} (actuel)` : label,
        role: value === 'cancelled' ? 'destructive' : undefined,
        handler: () => {
          if (value !== current.status.value) void store.setStatus(current, value)
        },
      })),
      { text: 'Annuler', role: 'cancel' },
    ],
  })
  await sheet.present()
}

// Sous-projets : un seul niveau ; bascule et retour envoyés par la file d'attente (même hors ligne)
const children = computed(() => (project.value ? store.childrenOf(project.value.id) : []))
const parentChoices = computed<SearchOption[]>(() =>
  project.value ? parentProjectOptions(store.sorted, { id: project.value.id, children_count: children.value.length }).map((p) => ({ value: p.id, label: p.name, detail: p.client?.name ?? null })) : [],
)
const parentPending = computed(() => !!project.value && sync.pending.some((i) => i.method === 'PATCH' && i.path === `projects/${project.value!.id}` && 'parent_id' in i.payload))

async function becomeSubProject(parentId: number | null): Promise<void> {
  const current = project.value
  if (!current?.can_update || !parentId) return
  const parent = store.find(parentId)
  const alert = await alertController.create({
    header: 'Basculer en sous-projet',
    message: `« ${current.name} » deviendra un sous-projet de « ${parent?.name ?? 'ce projet'} ».`,
    inputs: [{ type: 'checkbox', label: `Documents au nom de ${parent?.client?.name ?? 'son client'}`, value: 'branding', checked: false }],
    buttons: [
      { text: 'Annuler', role: 'cancel' },
      { text: 'Basculer', role: 'confirm' },
    ],
  })
  await alert.present()
  const { role, data } = await alert.onDidDismiss<{ values: string[] }>()
  if (role !== 'confirm') return
  await store.setParent(current, parentId, (data?.values ?? []).includes('branding'))
}

async function toggleBranding(on: boolean): Promise<void> {
  const current = project.value
  if (!current?.can_update || !current.parent_id || on === current.client_branding) return
  await store.setParent(current, current.parent_id, on)
}

async function detachFromParent(): Promise<void> {
  const current = project.value
  if (!current?.can_update || !current.parent_id) return
  const alert = await alertController.create({
    header: 'Redevenir un projet principal',
    message: `« ${current.name} » ne sera plus un sous-projet ; ses documents seront au nom de l'entreprise.`,
    buttons: [
      { text: 'Annuler', role: 'cancel' },
      { text: 'Confirmer', role: 'confirm' },
    ],
  })
  await alert.present()
  const { role } = await alert.onDidDismiss()
  if (role === 'confirm') await store.setParent(current, null, false)
}

// Description longue repliée
const descriptionOpen = ref(false)
const longDescription = computed(() => (project.value?.description ?? '').length > 220 || (project.value?.description ?? '').split('\n').length > 4)

const shortDate = (iso: string | null | undefined) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('fr-FR') : '')

const route = computed(() =>
  project.value ? directionsUrl(project.value.latitude, project.value.longitude, project.value.address) : null,
)

const newNote = ref('')
const saving = ref(false)

// Documents : liste gardée sur le téléphone ; fichiers gardés une fois ouverts (ou préchargés)
const documents = ref<Document[] | null>(null)
const documentsError = ref<string | null>(null)
const opening = ref<number | null>(null)

async function loadDocuments(): Promise<void> {
  documentsError.value = null
  try {
    const { data, offline } = await cachedFetch(`documents.projects.${projectId.value}`, () => api.documents.list('projects', projectId.value))
    documents.value = data
    if (offline && data === null) documentsError.value = 'Documents pas encore sur le téléphone : ouvrez cet onglet une fois avec le réseau.'
  } catch (e) {
    documentsError.value = (e as Error).message
  }
}

async function openDocument(doc: Document): Promise<void> {
  opening.value = doc.id
  try {
    await openKeptDocument(doc)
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

// Chantier (avancement et étapes), gardé sur le téléphone
const sitesStore = useSitesStore()
const site = computed(() => sitesStore.sites[projectId.value] ?? null)

/** « Tirer pour actualiser » : recharge les données de l'écran depuis le serveur. */
async function refreshPage(): Promise<void> {
  await Promise.all([
    store.refresh(),
    sitesStore.allowed() ? sitesStore.refresh(projectId.value) : undefined,
    quotes.refresh(),
    invoices.refresh(),
    journals.refresh(),
    tasks.refresh(),
    project.value ? loadDocuments() : undefined,
  ])
}

onMounted(async () => {
  if (sitesStore.allowed()) void sitesStore.load(projectId.value).then(() => sitesStore.refresh(projectId.value)).catch(() => undefined)
  await store.load()
  if (project.value) void loadDocuments()
  void quotes.load().then(() => quotes.refresh()).catch(() => undefined)
  void invoices.load().then(() => invoices.refresh()).catch(() => undefined)
  void journals.load()
  void tasks.load()
  void showPendingPhoto()
})
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonButtons slot="start">
          <IonButton v-if="tab !== 'info'" aria-label="Retour au projet" @click="tab = 'info'">
            <IonIcon slot="icon-only" :icon="arrowBack" aria-hidden="true" />
          </IonButton>
          <IonBackButton v-else default-href="/projets" text="Projets" />
        </IonButtons>
        <IonTitle>
          <template v-if="tab !== 'info' && currentSection">
            {{ currentSection.label }}
            <div class="subtitle">{{ project?.name }}</div>
          </template>
          <template v-else>{{ project?.name ?? 'Projet' }}</template>
        </IonTitle>
        <IonButtons slot="end"><IonButton v-if="project && creations.length" aria-label="Ajouter au projet" @click="onFab"><IonIcon slot="icon-only" :icon="add" aria-hidden="true" /></IonButton></IonButtons>
      </IonToolbar>
    </IonHeader>

    <IonContent>
      <PullToRefresh :refresh="refreshPage" />
      <div v-if="!project" class="ion-padding ion-text-center">
        <IonText color="medium"><p>Ce projet n'est pas disponible sur le téléphone.</p></IonText>
      </div>

      <template v-else>
        <template v-if="tab === 'info'">
          <div class="cover" :class="{ illus: !photoUrl }">
            <img :src="photoUrl || siteArt" :alt="photoUrl ? `Photo du projet ${project.name}` : ''" loading="lazy" />
            <IonBadge v-if="photoPending" color="warning" class="cover-pending">
              <IonIcon :icon="cloudOfflineOutline" aria-hidden="true" /> En attente d'envoi
            </IonBadge>
            <div v-if="project.can_update" class="cover-actions">
              <IonButton size="small" color="light" @click="photoInput?.click()">
                <IonIcon slot="start" :icon="cameraOutline" aria-hidden="true" />{{ photoUrl ? 'Changer la photo' : 'Ajouter une photo' }}
              </IonButton>
              <IonButton v-if="photoUrl" size="small" color="light" aria-label="Retirer la photo" @click="removePhoto">
                <IonIcon slot="icon-only" :icon="trashOutline" aria-hidden="true" />
              </IonButton>
            </div>
            <input ref="photoInput" type="file" accept="image/*" capture="environment" hidden @change="onPhoto" />
          </div>
          <div class="summary">
            <ClientLogo :name="project.name" :url="project.logo_url" :size="52" />
            <div class="summary-text">
              <h1>{{ project.name }}</h1>
              <RouterLink v-if="project.client" :to="{ name: 'client', params: { id: project.client.id } }" class="client">{{ project.client.name }}</RouterLink>
              <RouterLink v-if="project.parent" :to="{ name: 'project', params: { id: project.parent.id } }" class="parent-link">
                <IonIcon :icon="gitNetworkOutline" aria-hidden="true" /> Sous-projet de {{ project.parent.name }}
              </RouterLink>
              <p class="facts">
                <button v-if="project.can_update" type="button" class="status-btn" aria-label="Changer le statut du projet" @click="changeStatus">
                  <IonBadge :color="projectStatusColor(project.status.value)">{{ project.status.label }} <IonIcon :icon="chevronDown" aria-hidden="true" /></IonBadge>
                </button>
                <IonBadge v-else :color="projectStatusColor(project.status.value)">{{ project.status.label }}</IonBadge>
                <span v-if="project.manager">{{ project.manager.full_name }}</span>
                <span v-if="project.start_date || project.end_date">{{ periodLabel(project.start_date, project.end_date) }}</span>
              </p>
            </div>
            <ProgressRing v-if="site" :value="site.progress" :size="66" class="summary-ring" />
          </div>

          <div v-if="actions.length" class="quick">
            <button v-for="a in actions" :key="a" type="button" class="quick-btn" @click="run(a)">
              <IonIcon :icon="ACTION_ICONS[a]" aria-hidden="true" />
              <span>{{ ACTION_LABELS[a] }}</span>
            </button>
          </div>

          <!-- Étapes du projet : avancement de chaque système du chantier -->
          <section v-if="site && site.systems.length" class="steps">
            <div class="steps-head">
              <h2>Étapes du projet</h2>
              <IonButton fill="clear" size="small" :router-link="{ name: 'site', params: { projectId: project.id } }">Chantier</IonButton>
            </div>
            <div v-for="sys in [...site.systems].sort((a, b) => a.position - b.position)" :key="sys.id" class="step" :class="{ done: sys.progress >= 100 }">
              <IonIcon :icon="sys.progress >= 100 ? checkmarkCircle : ellipseOutline" class="step-icon" aria-hidden="true" />
              <div class="step-body">
                <div class="step-row"><span>{{ sys.name }}</span><b>{{ sys.progress }} %</b></div>
                <span class="step-bar"><span :style="{ width: `${sys.progress}%` }" /></span>
              </div>
            </div>
          </section>

          <div v-if="project.description" class="description-block">
            <div class="description" :class="{ clamped: longDescription && !descriptionOpen }"><MarkdownView :text="project.description" /></div>
            <IonButton v-if="longDescription" size="small" fill="clear" @click="descriptionOpen = !descriptionOpen">
              <IonIcon slot="end" :icon="descriptionOpen ? chevronUp : chevronDown" aria-hidden="true" />
              {{ descriptionOpen ? 'Réduire' : 'Voir tout' }}
            </IonButton>
          </div>
          <div v-if="sections.length" class="quick sections">
            <button v-for="sec in sections" :key="sec.value" type="button" class="quick-btn" @click="tab = sec.value">
              <IonIcon :icon="SECTION_ICONS[sec.value]" aria-hidden="true" />
              <span>{{ sec.label }}</span>
              <span v-if="sec.count" class="badge">{{ sec.count }}</span>
            </button>
          </div>
        </template>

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
          <IonItem v-if="project.can_update" lines="none">
            <IonButton size="small" :disabled="locating" @click="capturePosition">
              <IonSpinner v-if="locating" slot="start" name="crescent" />
              <IonIcon v-else slot="start" :icon="locateOutline" aria-hidden="true" />
              {{ project.latitude !== null ? 'Remplacer par ma position' : 'Enregistrer ma position' }}
            </IonButton>
            <IonButton v-if="project.latitude !== null" size="small" fill="clear" color="danger" @click="clearPosition">Retirer</IonButton>
          </IonItem>
          <IonItem v-if="project.can_update && project.latitude === null" lines="none">
            <IonNote class="ion-text-wrap">Sur le chantier, touchez « Enregistrer ma position » : l'itinéraire mènera directement au bon endroit.</IonNote>
          </IonItem>
        </IonList>

        <LinkedContacts v-if="tab === 'info'" type="projects" :id="project.id" />

        <IonList v-if="tab === 'info' && (project.parent || children.length || project.can_update || auth.can('projects.create'))" inset>
          <IonListHeader>
            <IonLabel>{{ project.parent ? 'Projet parent' : 'Sous-projets' }}</IonLabel>
            <IonIcon v-if="parentPending" :icon="cloudUploadOutline" color="warning" class="pending-icon" aria-label="En attente d'envoi" />
          </IonListHeader>
          <template v-if="project.parent">
            <IonItem :router-link="{ name: 'project', params: { id: project.parent.id } }" detail>
              <IonIcon slot="start" :icon="gitNetworkOutline" aria-hidden="true" />
              <IonLabel class="ion-text-wrap">
                {{ project.parent.name }}
                <p v-if="project.parent.client">{{ project.parent.client.name }}</p>
              </IonLabel>
            </IonItem>
            <IonItem>
              <IonIcon slot="start" :icon="idCardOutline" aria-hidden="true" />
              <IonToggle :checked="project.client_branding" :disabled="!project.can_update" justify="space-between" @ion-change="toggleBranding($event.detail.checked)">
                <span class="ion-text-wrap">Documents au nom de {{ project.parent.client?.name ?? 'client du parent' }}</span>
              </IonToggle>
            </IonItem>
            <IonItem v-if="project.can_update" button :detail="false" @click="detachFromParent">
              <IonLabel color="primary">Redevenir un projet principal</IonLabel>
            </IonItem>
          </template>
          <template v-else>
            <IonItem v-for="c in children" :key="c.id" :router-link="{ name: 'project', params: { id: c.id } }" detail>
              <IonIcon slot="start" :icon="gitNetworkOutline" aria-hidden="true" />
              <IonLabel class="ion-text-wrap">{{ c.name }}<p>{{ c.status.label }}<template v-if="c.client_branding"> · documents au nom du client</template></p></IonLabel>
            </IonItem>
            <IonItem v-if="auth.can('projects.create')" button :detail="false" :router-link="{ name: 'project-new', query: { parent: project.id } }">
              <IonIcon slot="start" :icon="add" color="primary" aria-hidden="true" />
              <IonLabel color="primary">Nouveau sous-projet</IonLabel>
            </IonItem>
            <SearchSelect
              v-if="project.can_update && !children.length && parentChoices.length"
              :model-value="null"
              :options="parentChoices"
              label="Basculer en sous-projet de…"
              placeholder="Choisir le projet parent"
              action
              @select="becomeSubProject"
            />
          </template>
        </IonList>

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
            <IonLabel color="medium" class="ion-text-wrap">Aucun rapport. Touchez « + » pour noter une intervention sur ce projet, même sans réseau.</IonLabel>
          </IonItem>
        </IonList>

        <IonList v-if="tab === 'tasks'" inset>
          <IonListHeader>
            <IonLabel>Tâches</IonLabel>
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
              <IonTextarea ref="noteInput" v-model="newNote" placeholder="Ajouter une note (même sans réseau)" :auto-grow="true" />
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
.cover {
  position: relative;
  height: 170px;
  margin: 0.75rem 0.75rem 0;
  border-radius: 18px;
  background: color-mix(in srgb, var(--ion-color-primary) 10%, var(--ion-card-background, #fff));
  overflow: hidden;
}
.cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.cover.illus img {
  object-position: center 30%;
}
.cover-pending {
  position: absolute;
  top: 0.5rem;
  left: 0.5rem;
}
.cover-actions {
  position: absolute;
  right: 0.5rem;
  bottom: 0.5rem;
  display: flex;
  gap: 0.25rem;
}
.summary-ring {
  margin-left: auto;
}
.steps {
  margin: 0.5rem 0.75rem;
  padding: 0.35rem 0.9rem 0.75rem;
  border: 1px solid var(--tyto-border, rgba(0, 0, 0, 0.06));
  border-radius: 16px;
  background: var(--ion-card-background, #fff);
}
.steps-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.steps-head h2 {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
}
.step {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  padding: 0.4rem 0;
}
.step-icon {
  margin-top: 0.1rem;
  font-size: 1.15rem;
  color: var(--ion-color-medium);
}
.step.done .step-icon,
.step.done .step-row b {
  color: var(--ion-color-primary);
}
.step-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}
.step-row {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.86rem;
}
.step-bar {
  display: block;
  height: 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ion-color-primary) 14%, transparent);
  overflow: hidden;
}
.step-bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--ion-color-primary);
}
.summary {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  padding: 1rem 1rem 0.5rem;
}

.summary-text {
  min-width: 0;
}

.summary h1 {
  font-size: 1.2rem;
  margin: 0;
}

.parent-link {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.85rem;
  color: var(--ion-color-medium);
  text-decoration: none;
}

.client {
  display: inline-block;
  margin-top: 0.15rem;
  color: var(--ion-color-primary);
  text-decoration: none;
}

.status-btn {
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}
.status-btn ion-icon {
  vertical-align: middle;
  font-size: 0.85em;
}
.facts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.6rem;
  margin: 0.35rem 0 0;
  font-size: 0.85rem;
  color: var(--ion-color-medium);
}

.quick {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(5.5rem, 1fr));
  gap: 0.5rem;
  padding: 0.5rem 1rem;
}

.quick-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.3rem;
  padding: 0.7rem 0.25rem;
  border: 1px solid var(--ion-color-light-shade, #d7d8da);
  border-radius: 0.75rem;
  background: var(--ion-item-background, var(--ion-background-color));
  color: var(--ion-text-color);
  font-size: 0.8rem;
}

.quick-btn {
  position: relative;
}

.quick-btn .badge {
  position: absolute;
  top: 0.35rem;
  right: 0.45rem;
  min-width: 1.2rem;
  padding: 0 0.3rem;
  border-radius: 0.6rem;
  background: var(--ion-color-primary);
  color: var(--ion-color-primary-contrast);
  font-size: 0.75rem;
  line-height: 1.2rem;
}

.sections {
  padding-top: 0.25rem;
}

.subtitle {
  font-size: 0.75rem;
  font-weight: normal;
  color: var(--ion-color-medium);
}

.quick-btn ion-icon {
  font-size: 1.4rem;
  color: var(--ion-color-primary);
}

.description-block {
  padding: 0 1rem;
}

.description.clamped {
  max-height: 6.5em;
  overflow: hidden;
  mask-image: linear-gradient(to bottom, #000 55%, transparent);
}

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
