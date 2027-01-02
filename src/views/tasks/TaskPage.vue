<script setup lang="ts">
import MarkdownView from '@/components/MarkdownView.vue'
import { computed, onMounted, ref } from 'vue'
import {
  IonBackButton,
  IonBadge,
  IonButton,
  IonButtons,
  IonCheckbox,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonModal,
  IonItem,
  IonItemOption,
  IonItemOptions,
  IonItemSliding,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonPage,
  IonText,
  IonTextarea,
  IonTitle,
  IonToolbar,
  alertController,
  toastController,
} from '@ionic/vue'
import CommentsSection from '@/components/CommentsSection.vue'
import { addOutline, calendarOutline, cameraOutline, cloudOfflineOutline, navigateOutline } from 'ionicons/icons'
import type { Note, TaskStatus } from '@dash4/shared'
import { api } from '@/services/api'
import { useSyncStore } from '@/stores/sync'
import { useUploadsStore } from '@/stores/uploads'
import { useTasksStore } from '@/stores/tasks'
import { useAuthStore } from '@/stores/auth'
import { pendingCreations } from '@/offline/collection'
import { hours, taskColor, type PhoneSubtask, taskDatesError, taskDatesForm, taskDatesPayload, type TaskDatesForm } from '@/utils/tasks'
import { cachedFetch, cachedValue } from '@/offline/cache'
import PullToRefresh from '@/components/PullToRefresh.vue'

/** Fiche tâche : commencer, terminer, cocher, ajouter, renommer ou supprimer les sous-tâches, noter, photographier — même sans réseau. */
const props = defineProps<{ id: string }>()
const store = useTasksStore()
const sync = useSyncStore()
const uploads = useUploadsStore()
const auth = useAuthStore()

const task = computed(() => store.find(Number(props.id)) ?? null)
// Fiches projet et client : gestionnaires seulement (mêmes règles que les écrans)
const canOpenProject = computed(() => !auth.isTechnician && auth.canAny(['projects.view', 'projects.view.own']))
const canOpenClient = computed(() => !auth.isTechnician && auth.canAny(['clients.view', 'clients.view.own']))
const notes = ref<Note[]>([])
const note = ref('')
const uploading = ref(false)
const pendingNotes = computed(() => pendingCreations(sync.pending, `tasks/${props.id}/notes`))
const mapUrl = computed(() => {
  const p = task.value?.project
  if (p?.latitude != null) return `https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`
  const address = task.value?.location ?? p?.address ?? task.value?.client?.address
  return address ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}` : null
})
const actions = computed<Array<{ status: TaskStatus; label: string; color: string }>>(() => {
  switch (task.value?.status.value) {
    case 'todo':
      return [{ status: 'in_progress', label: 'Commencer', color: 'primary' }, { status: 'done', label: 'Terminer', color: 'success' }]
    case 'in_progress':
      return [{ status: 'done', label: 'Terminer', color: 'success' }, { status: 'blocked', label: 'Bloquée', color: 'danger' }]
    case 'blocked':
      return [{ status: 'in_progress', label: 'Reprendre', color: 'primary' }]
    default:
      return [{ status: 'in_progress', label: 'Rouvrir', color: 'medium' }]
  }
})
const day = computed(() => task.value?.starts_at?.slice(0, 10) ?? '')

/** « Tirer pour actualiser » : recharge les données de l'écran depuis le serveur. */
async function refreshPage(): Promise<void> {
  await store.refresh()
  notes.value = (await cachedFetch(`notes.tasks.${props.id}`, () => api.notes.list('tasks', Number(props.id))).catch(() => null))?.data ?? notes.value
}

onMounted(async () => {
  await store.load()
  if (!task.value) await store.refresh().catch(() => undefined)
  // Notes : copie du téléphone d'abord, puis la version à jour si le réseau est là
  notes.value = (await cachedValue<typeof notes.value>(`notes.tasks.${props.id}`)) ?? notes.value
  notes.value = (await cachedFetch(`notes.tasks.${props.id}`, () => api.notes.list('tasks', Number(props.id))).catch(() => null))?.data ?? notes.value
})

async function toast(message: string, color = 'success'): Promise<void> {
  const t = await toastController.create({ message, duration: 2500, color, position: 'top' })
  await t.present()
}

async function setStatus(status: TaskStatus): Promise<void> {
  if (!task.value) return
  await store.setStatus(task.value, status)
  if (status === 'done') await toast(sync.online ? 'Tâche terminée.' : 'Tâche terminée, envoyée dès le retour du réseau.')
}

// Dates (créneau et échéance) : comptes qui peuvent modifier la tâche, envoyées par la file d'attente
const datesOpen = ref(false)
const dates = ref<TaskDatesForm>({ starts: '', ends: '', due: '' })
const datesError = computed(() => taskDatesError(dates.value))

function editDates(): void {
  if (!task.value?.can.update) return
  dates.value = taskDatesForm(task.value)
  datesOpen.value = true
}

async function saveDates(): Promise<void> {
  if (!task.value || datesError.value) return
  await store.setDates(task.value, taskDatesPayload(task.value, dates.value))
  datesOpen.value = false
  await toast(sync.online ? 'Dates enregistrées.' : 'Dates enregistrées, envoyées dès le retour du réseau.')
}

// Sous-tâches : ajouter, renommer (glisser vers la gauche), supprimer — même sans réseau
const newSubtask = ref('')
const sliders: Record<string | number, InstanceType<typeof IonItemSliding> | undefined> = {}
const subtasks = computed(() => (task.value?.subtasks ?? []) as PhoneSubtask[])

async function addSubtask(): Promise<void> {
  const title = newSubtask.value.trim()
  if (!title || !task.value) return
  await store.addSubtask(task.value, title.slice(0, 255))
  newSubtask.value = ''
}

async function renameSubtask(sub: PhoneSubtask, sliding?: InstanceType<typeof IonItemSliding>): Promise<void> {
  await (sliding?.$el as HTMLIonItemSlidingElement | undefined)?.close()
  const alert = await alertController.create({
    header: 'Renommer la sous-tâche',
    inputs: [{ name: 'title', type: 'text', value: sub.title, attributes: { maxlength: 255, autocapitalize: 'sentences' } }],
    buttons: [
      { text: 'Annuler', role: 'cancel' },
      {
        text: 'Enregistrer',
        handler: (data: { title: string }) => {
          const title = data.title.trim()
          if (!title || !task.value) return false
          if (title !== sub.title) void store.renameSubtask(task.value, sub, title)
        },
      },
    ],
  })
  await alert.present()
}

async function removeSubtask(sub: PhoneSubtask, sliding?: InstanceType<typeof IonItemSliding>): Promise<void> {
  await (sliding?.$el as HTMLIonItemSlidingElement | undefined)?.close()
  const alert = await alertController.create({
    header: 'Supprimer la sous-tâche ?',
    message: sub.title,
    buttons: [
      { text: 'Annuler', role: 'cancel' },
      { text: 'Supprimer', role: 'destructive', handler: () => void store.removeSubtask(sub) },
    ],
  })
  await alert.present()
}

async function addNote(): Promise<void> {
  const body = note.value.trim()
  if (!body || !task.value) return
  await store.addNote(task.value, body)
  note.value = ''
}

/** Photo : gardée sur le téléphone et envoyée dès que possible, même prise sans réseau. */
async function onPhoto(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !task.value) return
  uploading.value = true
  try {
    const name = `Photo — ${task.value.title}`
    await uploads.keep(`tasks.photo.${globalThis.crypto.randomUUID()}`, file, name, { type: 'tasks', id: task.value.id, filename: 'photo.jpg', name })
    if (sync.online) await uploads.flushTargets().catch(() => undefined)
    await toast(uploads.pendingFor('tasks', task.value.id) ? "Photo gardée : elle partira dès que possible." : 'Photo ajoutée.')
  } catch (e) {
    await toast((e as Error).message, 'danger')
  } finally {
    uploading.value = false
  }
}
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonButtons slot="start"><IonBackButton default-href="/taches" text="Retour" /></IonButtons>
        <IonTitle>{{ task?.title ?? 'Tâche' }}</IonTitle>
      </IonToolbar>
    </IonHeader>

    <IonContent>
      <PullToRefresh :refresh="refreshPage" />
      <div v-if="!task" class="ion-padding ion-text-center">
        <IonText color="medium"><p>Cette tâche n'est pas sur le téléphone.</p></IonText>
      </div>

      <template v-else>
        <div class="ion-padding head">
          <h2>{{ task.title }}</h2>
          <IonBadge :color="taskColor(task.status.value)">{{ task.status.label }}</IonBadge>
          <IonBadge v-if="task.priority.value === 'high'" color="danger">Urgente</IonBadge>
          <IonBadge v-if="task.is_overdue" color="danger">En retard</IonBadge>
        </div>

        <div v-if="task.can.progress" class="ion-padding-horizontal actions">
          <IonButton v-for="a in actions" :key="a.status" :color="a.color" @click="setStatus(a.status)">{{ a.label }}</IonButton>
          <IonButton v-if="auth.can('journals.create')" fill="outline" :router-link="{ name: 'journal-new', query: { task_id: task.id } }">Rédiger le rapport</IonButton>
          <IonButton v-if="task.project_id && auth.canAny(['sites.view', 'sites.view.own'])" fill="outline" :router-link="{ name: 'site', params: { projectId: task.project_id } }">Équipements du chantier</IonButton>
        </div>

        <IonList inset>
          <IonItem v-if="task.starts_at" :button="task.can.update" :detail="false" @click="editDates">
            <IonLabel>Quand</IonLabel>
            <IonNote slot="end">
              {{ new Date(task.starts_at).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) }} {{ hours(task, day) }}
            </IonNote>
          </IonItem>
          <IonItem v-if="task.due_date" :button="task.can.update" :detail="false" @click="editDates">
            <IonLabel>Échéance</IonLabel>
            <IonNote slot="end" :color="task.is_overdue ? 'danger' : undefined">{{ new Date(`${task.due_date}T00:00:00`).toLocaleDateString('fr-FR') }}</IonNote>
          </IonItem>
          <IonItem v-if="task.can.update" button :detail="false" @click="editDates">
            <IonIcon slot="start" :icon="calendarOutline" color="primary" aria-hidden="true" />
            <IonLabel color="primary">{{ task.starts_at || task.due_date ? 'Modifier les dates' : 'Planifier ou ajouter une échéance' }}</IonLabel>
          </IonItem>
          <!-- Libellé au-dessus de la valeur : un nom long ne le cache pas -->
          <IonItem v-if="task.project" :router-link="canOpenProject ? { name: 'project', params: { id: task.project.id } } : undefined" :detail="canOpenProject">
            <IonLabel class="ion-text-wrap">
              <p>Projet</p>
              <h3>{{ task.project.name }}</h3>
            </IonLabel>
          </IonItem>
          <IonItem v-if="task.client" :router-link="canOpenClient ? { name: 'client', params: { id: task.client.id } } : undefined" :detail="canOpenClient">
            <IonLabel class="ion-text-wrap">
              <p>Client</p>
              <h3>{{ task.client.name }}</h3>
            </IonLabel>
          </IonItem>
          <IonItem v-if="task.location ?? task.project?.address ?? task.client?.address">
            <IonLabel class="ion-text-wrap">
              <p>Lieu</p>
              <h3>{{ task.location ?? task.project?.address ?? task.client?.address }}</h3>
            </IonLabel>
          </IonItem>
          <IonItem v-if="mapUrl" :href="mapUrl" target="_blank" detail>
            <IonIcon slot="start" :icon="navigateOutline" color="primary" aria-hidden="true" />
            <IonLabel>Itinéraire</IonLabel>
          </IonItem>
          <IonItem v-if="task.assignees?.length">
            <IonLabel class="ion-text-wrap">
              <p>Avec</p>
              <h3>{{ task.assignees.map((a) => a.full_name).join(', ') }}</h3>
            </IonLabel>
          </IonItem>
        </IonList>

        <IonList v-if="task.description" inset>
          <IonItem><IonLabel class="ion-text-wrap"><MarkdownView :text="task.description" /></IonLabel></IonItem>
        </IonList>

        <IonList v-if="subtasks.length || task.can.progress" inset>
          <IonListHeader><IonLabel>Sous-tâches<template v-if="task.subtasks_count"> {{ task.subtasks_done }}/{{ task.subtasks_count }}</template></IonLabel></IonListHeader>
          <IonItemSliding v-for="s in subtasks" :key="s.pendingId ?? s.id" :ref="(el) => (sliders[s.pendingId ?? s.id] = el as InstanceType<typeof IonItemSliding>)" :disabled="!task.can.progress">
            <IonItem>
              <IonCheckbox
                :checked="s.is_done"
                :disabled="!task.can.progress || !!s.pendingId"
                label-placement="end"
                justify="start"
                @ion-change="store.toggleSubtask(task!, s.id, $event.detail.checked)"
              >
                <span :class="{ done: s.is_done }">{{ s.title }}</span>
              </IonCheckbox>
              <IonIcon v-if="s.pendingId" slot="end" :icon="cloudOfflineOutline" color="medium" aria-label="Pas encore envoyée" />
            </IonItem>
            <IonItemOptions side="end">
              <IonItemOption color="medium" @click="renameSubtask(s, sliders[s.pendingId ?? s.id])">Renommer</IonItemOption>
              <IonItemOption color="danger" @click="removeSubtask(s, sliders[s.pendingId ?? s.id])">Supprimer</IonItemOption>
            </IonItemOptions>
          </IonItemSliding>
          <IonItem v-if="task.can.progress" lines="none">
            <IonIcon slot="start" :icon="addOutline" color="primary" aria-hidden="true" />
            <IonInput
              v-model="newSubtask"
              aria-label="Nouvelle sous-tâche"
              placeholder="Ajouter une sous-tâche"
              :maxlength="255"
              autocapitalize="sentences"
              enterkeyhint="done"
              @keyup.enter="addSubtask"
            />
            <IonButton slot="end" fill="clear" :disabled="!newSubtask.trim()" @click="addSubtask">Ajouter</IonButton>
          </IonItem>
          <IonItem v-if="task.can.progress && subtasks.length" lines="none">
            <IonNote class="hint">Glissez une sous-tâche vers la gauche pour la renommer ou la supprimer.</IonNote>
          </IonItem>
        </IonList>

        <IonList inset>
          <IonListHeader><IonLabel>Notes et photos</IonLabel></IonListHeader>
          <template v-if="task.can.progress">
            <IonItem>
              <IonTextarea v-model="note" placeholder="Ce qui a été fait, ce qui manque…" :auto-grow="true" autocapitalize="sentences" />
              <IonButton slot="end" fill="clear" :disabled="!note.trim()" @click="addNote">Ajouter</IonButton>
            </IonItem>
            <IonItem lines="none">
              <IonIcon slot="start" :icon="cameraOutline" color="primary" aria-hidden="true" />
              <label class="photo">
                {{ uploading ? 'Envoi…' : 'Prendre une photo' }}
                <input type="file" accept="image/*" capture="environment" hidden :disabled="uploading" @change="onPhoto" />
              </label>
            </IonItem>
          </template>
          <IonItem v-if="uploads.pendingFor('tasks', task.id)" lines="none">
            <IonIcon slot="start" :icon="cloudOfflineOutline" color="medium" aria-hidden="true" />
            <IonNote>{{ uploads.pendingFor('tasks', task.id) }} photo(s) en attente d'envoi</IonNote>
          </IonItem>
          <IonItem v-for="p in pendingNotes" :key="p.id">
            <IonIcon slot="start" :icon="cloudOfflineOutline" color="medium" aria-hidden="true" />
            <IonLabel class="ion-text-wrap"><p>{{ p.payload.body }}</p></IonLabel>
          </IonItem>
          <IonItem v-for="n in notes" :key="n.id">
            <IonLabel class="ion-text-wrap">
              <p>{{ n.body }}</p>
              <p><IonNote>{{ n.creator?.full_name }} · {{ n.created_at ? new Date(n.created_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '' }}</IonNote></p>
            </IonLabel>
          </IonItem>
        </IonList>
        <CommentsSection type="tasks" :id="task.id" />
      </template>

      <IonModal :is-open="datesOpen" :initial-breakpoint="0.75" :breakpoints="[0, 0.75, 1]" @did-dismiss="datesOpen = false">
        <IonContent class="ion-padding">
          <h3>Dates de la tâche</h3>
          <IonList>
            <IonItem>
              <IonInput v-model="dates.starts" type="datetime-local" label="Début" label-placement="stacked" />
              <IonButton v-if="dates.starts" slot="end" fill="clear" size="small" @click="dates.starts = ''; dates.ends = ''">Effacer</IonButton>
            </IonItem>
            <IonItem>
              <IonInput v-model="dates.ends" type="datetime-local" label="Fin" label-placement="stacked" :min="dates.starts || undefined" />
              <IonButton v-if="dates.ends" slot="end" fill="clear" size="small" @click="dates.ends = ''">Effacer</IonButton>
            </IonItem>
            <IonItem>
              <IonInput v-model="dates.due" type="date" label="Échéance" label-placement="stacked" />
              <IonButton v-if="dates.due" slot="end" fill="clear" size="small" @click="dates.due = ''">Effacer</IonButton>
            </IonItem>
          </IonList>
          <IonText v-if="datesError" color="danger"><p>{{ datesError }}</p></IonText>
          <IonButton expand="block" :disabled="!!datesError" @click="saveDates">Enregistrer</IonButton>
          <IonButton expand="block" fill="clear" color="medium" @click="datesOpen = false">Annuler</IonButton>
        </IonContent>
      </IonModal>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.head h2 {
  width: 100%;
  margin: 0;
}

.actions {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.done {
  text-decoration: line-through;
  color: var(--ion-color-medium);
}

.pre {
  white-space: pre-line;
}

.hint {
  font-size: 0.8rem;
}

.photo {
  color: var(--ion-color-primary);
  font-weight: 600;
  cursor: pointer;
}
</style>
