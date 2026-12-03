<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonCheckbox,
  IonContent,
  IonHeader,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonPage,
  IonSegment,
  IonSegmentButton,
  IonTextarea,
  IonTitle,
  IonToolbar,
  toastController,
  useIonRouter,
} from '@ionic/vue'
import { PRIORITY_LABELS, type Assignee } from '@dash4/shared'
import { useAuthStore } from '@/stores/auth'
import { useTasksStore } from '@/stores/tasks'
import { useProjectsStore } from '@/stores/projects'
import { useJournalsStore } from '@/stores/journals'
import { useSyncStore } from '@/stores/sync'
import { buildTaskPayload, emptyTaskForm } from '@/utils/tasks'
import SearchSelect, { type SearchOption } from '@/components/SearchSelect.vue'

/**
 * Nouvelle tâche, depuis un projet (`?project_id=`) ou la liste des tâches : titre, détails, priorité, échéance,
 * lieu, personnes (avec `tasks.assign`), sous-tâches. Enregistrée sur le téléphone, envoyée par la file d'attente.
 */
const route = useRoute()
const ionRouter = useIonRouter()
const auth = useAuthStore()
const tasks = useTasksStore()
const projects = useProjectsStore()
const journals = useJournalsStore()
const sync = useSyncStore()

const form = ref(emptyTaskForm(Number(route.query.project_id) || null))
const team = ref<Assignee[]>([])
const saving = ref(false)
const canAssign = computed(() => auth.can('tasks.assign'))
const projectOptions = computed<SearchOption[]>(() => projects.sorted.map((p) => ({ value: p.id, label: p.name, detail: p.client?.name ?? null })))
const priorities = Object.entries(PRIORITY_LABELS) as Array<['low' | 'normal' | 'high', string]>

onMounted(async () => {
  void projects.load()
  if (canAssign.value) {
    team.value = journals.team.length ? journals.team : await journals.loadTeam()
    if (!team.value.length) team.value = await journals.loadTeam()
  }
})

function toggleAssignee(id: number, on: boolean): void {
  const ids = form.value.assigneeIds.filter((x) => x !== id)
  form.value.assigneeIds = on ? [...ids, id] : ids
}

async function save(): Promise<void> {
  if (!form.value.title.trim()) {
    const t = await toastController.create({ message: 'Donnez un titre à la tâche.', duration: 2500, position: 'top', color: 'warning' })
    return t.present()
  }
  saving.value = true
  try {
    await tasks.create(buildTaskPayload(form.value, canAssign.value))
    const t = await toastController.create({
      message: sync.online ? 'Tâche créée.' : 'Tâche enregistrée sur le téléphone, envoyée dès le retour du réseau.',
      duration: 2500,
      position: 'top',
    })
    await t.present()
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
        <IonButtons slot="start"><IonBackButton default-href="/taches" text="Annuler" /></IonButtons>
        <IonTitle>Nouvelle tâche</IonTitle>
        <IonButtons slot="end"><IonButton strong :disabled="saving" @click="save">Créer</IonButton></IonButtons>
      </IonToolbar>
    </IonHeader>
    <IonContent>
      <IonList inset>
        <IonItem>
          <IonInput v-model="form.title" label="Titre" label-placement="stacked" placeholder="Ex. Poser les détecteurs du R+1" :maxlength="255" />
        </IonItem>
        <IonItem>
          <IonTextarea v-model="form.description" label="Détails" label-placement="stacked" auto-grow placeholder="Ce qu'il faut faire, matériel, contacts sur place…" />
        </IonItem>
        <SearchSelect v-model="form.projectId" :options="projectOptions" label="Projet" null-label="Aucun projet" />
      </IonList>

      <IonList inset>
        <IonListHeader><IonLabel>Priorité</IonLabel></IonListHeader>
        <IonItem lines="none">
          <IonSegment v-model="form.priority">
            <IonSegmentButton v-for="[value, label] in priorities" :key="value" :value="value"><IonLabel>{{ label }}</IonLabel></IonSegmentButton>
          </IonSegment>
        </IonItem>
        <IonItem>
          <IonInput v-model="form.dueDate" type="date" label="Échéance" label-placement="stacked" />
        </IonItem>
        <IonItem>
          <IonInput v-model="form.location" label="Lieu" label-placement="stacked" placeholder="Bâtiment, étage, adresse…" />
        </IonItem>
      </IonList>

      <IonList v-if="canAssign" inset>
        <IonListHeader><IonLabel>Personnes</IonLabel></IonListHeader>
        <IonItem v-for="p in team" :key="p.id">
          <IonCheckbox :checked="form.assigneeIds.includes(p.id)" justify="space-between" @ion-change="(e) => toggleAssignee(p.id, e.detail.checked)">
            {{ p.full_name }}<IonNote v-if="p.job_title"> · {{ p.job_title }}</IonNote>
          </IonCheckbox>
        </IonItem>
        <IonItem v-if="!team.length">
          <IonLabel color="medium" class="ion-text-wrap">Liste de l'équipe indisponible hors ligne : les personnes s'affecteront depuis le web.</IonLabel>
        </IonItem>
      </IonList>

      <IonList inset>
        <IonListHeader><IonLabel>Sous-tâches</IonLabel></IonListHeader>
        <IonItem>
          <IonTextarea v-model="form.subtasks" auto-grow aria-label="Sous-tâches" placeholder="Une par ligne" />
        </IonItem>
      </IonList>
    </IonContent>
  </IonPage>
</template>
