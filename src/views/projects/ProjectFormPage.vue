<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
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
  IonNote,
  IonPage,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonText,
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
  toastController,
  useIonRouter,
} from '@ionic/vue'
import { closeCircle, locateOutline } from 'ionicons/icons'
import { PROJECT_STATUS_LABELS, parentProjectOptions, type ProjectStatus } from '@dash4/shared'
import SearchSelect, { type SearchOption } from '@/components/SearchSelect.vue'
import { useClientsStore } from '@/stores/clients'
import { useProjectsStore } from '@/stores/projects'
import { useSyncStore } from '@/stores/sync'
import { buildProjectPayload, projectFormError } from '@/utils/forms'
import { roundCoordinate } from '@/utils/projects'

/**
 * Nouveau projet, même sans réseau : gardé dans la file d'attente et envoyé dès que possible.
 * `?client=ID` choisit le client d'avance (depuis la fiche client).
 */
const route = useRoute()
const ionRouter = useIonRouter()
const clients = useClientsStore()
const projects = useProjectsStore()
const sync = useSyncStore()

const form = reactive({
  name: '',
  clientId: route.query.client ? Number(route.query.client) : (null as number | null),
  status: 'planned' as ProjectStatus,
  startDate: '',
  endDate: '',
  address: '',
  description: '',
  latitude: null as number | null,
  longitude: null as number | null,
  // Sous-projet (?parent=ID depuis la fiche d'un projet)
  parentId: route.query.parent ? Number(route.query.parent) : (null as number | null),
  clientBranding: false,
})
const error = ref<string | null>(null)
const saving = ref(false)
const locating = ref(false)

onMounted(() => {
  void clients.load()
  void projects.load()
})

/** Projets principaux, candidats comme parent. */
const parentOptions = computed<SearchOption[]>(() =>
  parentProjectOptions(projects.sorted).map((p) => ({ value: p.id, label: p.name, detail: p.client?.name ?? null })),
)
const parentProject = computed(() => projects.sorted.find((p) => p.id === form.parentId) ?? null)
// Sous-projet : même client que le parent, s'il n'est pas encore choisi
watch(
  parentProject,
  (parent) => {
    if (parent?.client_id && !form.clientId) form.clientId = parent.client_id
  },
  { immediate: true },
)

const clientOptions = computed<SearchOption[]>(() =>
  clients.sortedClients.map((c) => ({ value: c.id, label: c.name, detail: c.address ?? null })),
)
const statuses = (Object.entries(PROJECT_STATUS_LABELS) as Array<[ProjectStatus, string]>).filter(([value]) => value !== 'cancelled')

// Adresse du client proposée comme adresse du chantier, si elle n'a pas été saisie
function useClientAddress(): void {
  const client = clients.sortedClients.find((c) => c.id === form.clientId)
  if (client?.address) form.address = client.address
}
const clientAddress = computed(() => clients.sortedClients.find((c) => c.id === form.clientId)?.address ?? null)

async function say(message: string, color = 'dark'): Promise<void> {
  const toast = await toastController.create({ message, duration: 2500, position: 'top', color })
  await toast.present()
}

function capturePosition(): void {
  if (!navigator.geolocation) {
    void say("La position n'est pas disponible sur ce téléphone.", 'warning')
    return
  }
  locating.value = true
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      locating.value = false
      form.latitude = roundCoordinate(pos.coords.latitude)
      form.longitude = roundCoordinate(pos.coords.longitude)
    },
    () => {
      locating.value = false
      void say('Position refusée ou introuvable. Vérifiez que la localisation est activée.', 'warning')
    },
    { enableHighAccuracy: true, timeout: 20000 },
  )
}

async function save(): Promise<void> {
  error.value = projectFormError(form)
  if (error.value) return
  saving.value = true
  try {
    await projects.createProject(buildProjectPayload(form))
    await say(sync.online ? 'Projet enregistré.' : 'Projet enregistré sur le téléphone, envoyé dès le retour du réseau.')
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
        <IonButtons slot="start">
          <IonBackButton default-href="/projets" text="Annuler" />
        </IonButtons>
        <IonTitle>{{ form.parentId ? 'Nouveau sous-projet' : 'Nouveau projet' }}</IonTitle>
        <IonButtons slot="end">
          <IonButton strong :disabled="saving" @click="save">Enregistrer</IonButton>
        </IonButtons>
      </IonToolbar>
    </IonHeader>

    <IonContent>
      <form @submit.prevent="save">
        <IonList inset>
          <IonItem>
            <IonInput v-model="form.name" label="Nom du projet" label-placement="stacked" required autocapitalize="sentences" placeholder="Vidéosurveillance entrepôt…" />
          </IonItem>
          <SearchSelect v-model="form.clientId" :options="clientOptions" label="Client" placeholder="Choisir le client" :null-label="null" />
          <SearchSelect v-model="form.parentId" :options="parentOptions" label="Projet parent" placeholder="Aucun (projet principal)" null-label="Aucun (projet principal)" />
          <IonItem v-if="form.parentId">
            <IonToggle v-model="form.clientBranding" justify="space-between">
              Documents au nom de {{ parentProject?.client?.name ?? 'client du parent' }}
              <IonNote class="toggle-note">à la place de l'entreprise</IonNote>
            </IonToggle>
          </IonItem>
          <IonItem>
            <IonSelect v-model="form.status" label="Statut" interface="action-sheet" cancel-text="Annuler">
              <IonSelectOption v-for="[value, label] in statuses" :key="value" :value="value">{{ label }}</IonSelectOption>
            </IonSelect>
          </IonItem>
        </IonList>

        <IonList inset>
          <IonItem>
            <IonInput v-model="form.startDate" type="date" label="Début" label-placement="stacked" />
          </IonItem>
          <IonItem>
            <IonInput v-model="form.endDate" type="date" label="Fin prévue" label-placement="stacked" :min="form.startDate || undefined" />
          </IonItem>
        </IonList>

        <IonList inset>
          <IonItem>
            <IonInput v-model="form.address" label="Adresse du chantier" label-placement="stacked" autocapitalize="sentences" />
          </IonItem>
          <IonItem v-if="clientAddress && !form.address" button :detail="false" @click="useClientAddress">
            <IonLabel color="primary">Reprendre l'adresse du client</IonLabel>
            <IonNote slot="end">{{ clientAddress }}</IonNote>
          </IonItem>
          <IonItem v-if="form.latitude === null" button :detail="false" :disabled="locating" @click="capturePosition">
            <IonIcon slot="start" :icon="locateOutline" color="primary" aria-hidden="true" />
            <IonLabel color="primary">Je suis sur le chantier : prendre la position GPS</IonLabel>
            <IonSpinner v-if="locating" slot="end" name="crescent" />
          </IonItem>
          <IonItem v-else>
            <IonIcon slot="start" :icon="locateOutline" color="success" aria-hidden="true" />
            <IonLabel>
              <p>Position GPS</p>
              <h3>{{ form.latitude }}, {{ form.longitude }}</h3>
            </IonLabel>
            <IonButton slot="end" fill="clear" color="medium" aria-label="Retirer la position" @click="(form.latitude = null), (form.longitude = null)">
              <IonIcon slot="icon-only" :icon="closeCircle" aria-hidden="true" />
            </IonButton>
          </IonItem>
        </IonList>

        <IonList inset>
          <IonItem>
            <IonTextarea v-model="form.description" label="Description" label-placement="stacked" :auto-grow="true" />
          </IonItem>
        </IonList>

        <div class="ion-padding">
          <IonText v-if="error" color="danger"><p>{{ error }}</p></IonText>
          <IonButton expand="block" type="submit" :disabled="saving">Enregistrer le projet</IonButton>
          <IonNote v-if="!sync.online" class="offline">Hors ligne : le projet partira dès le retour du réseau.</IonNote>
        </div>
      </form>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.toggle-note {
  display: block;
  font-size: 0.8rem;
}

.offline {
  display: block;
  margin-top: 0.75rem;
  text-align: center;
}
</style>
