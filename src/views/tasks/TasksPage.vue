<script setup lang="ts">
import ViewModeButton from '@/components/ViewModeButton.vue'
import { useViewMode } from '@/composables/useViewMode'
import { matches } from '@/utils/home'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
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
  IonPopover,
  IonSearchbar,
  IonText,
  IonTitle,
  IonToolbar,
  toastController,
  useIonRouter,
} from '@ionic/vue'
import {
  add,
  alertCircle,
  checkmarkCircle,
  checkmarkDoneOutline,
  ellipseOutline,
  ellipsisHorizontalCircleOutline,
  eyeOffOutline,
  eyeOutline,
  funnelOutline,
  notificationsOutline,
  peopleOutline,
  personOutline,
} from 'ionicons/icons'
import type { Task, TaskStatus } from '@dash4/shared'
import { useAuthStore } from '@/stores/auth'
import { useSyncStore } from '@/stores/sync'
import { useTasksStore } from '@/stores/tasks'
import { groupTasks, isoDay, taskPill, type TaskSort } from '@/utils/tasks'
import { useProgressive } from '@/composables/useProgressive'
import LoadMore from '@/components/LoadMore.vue'
import PullToRefresh from '@/components/PullToRefresh.vue'

/**
 * Tâches groupées par jour (en retard, aujourd'hui, demain, la semaine, plus tard, sans date), en cartes
 * avec une case ronde pour terminer (ou rouvrir) et une pastille d'heure colorée. Le menu « … » règle
 * le tri, les terminées et, pour un gestionnaire, mes tâches ou toute l'équipe.
 */
const viewMode = useViewMode('tasks')
const store = useTasksStore()
const auth = useAuthStore()
const sync = useSyncStore()
const router = useIonRouter()
const today = isoDay(new Date())

const query = ref('')
const sort = ref<TaskSort>('time')
const showDone = ref(false)
// Un gestionnaire qui voit toutes les tâches regarde d'abord les siennes
const canSeeAll = computed(() => !auth.isTechnician && auth.can('tasks.view'))
const scope = ref<'mine' | 'all'>('mine')
const source = computed(() => (canSeeAll.value && scope.value === 'mine' ? store.mine : store.all))
const base = computed(() =>
  query.value.trim()
    ? source.value.filter((t) => matches(query.value, t.title, t.project?.name, t.client?.name, t.location, t.status.label, ...(t.assignees ?? []).map((a) => a.full_name)))
    : source.value,
)
const groups = computed(() => groupTasks(base.value, today, { sort: sort.value, showDone: showDone.value }))
const flat = computed(() => groups.value.flatMap((g) => g.tasks))
// Longue liste : la suite s'affiche au défilement
const { visible, hasMore, more } = useProgressive(flat, () => [query.value, sort.value, showDone.value, scope.value])
const shownGroups = computed(() => {
  const ids = new Set(visible.value.map((t) => t.id))
  return groups.value.map((g) => ({ ...g, total: g.tasks.length, tasks: g.tasks.filter((t) => ids.has(t.id)) })).filter((g) => g.tasks.length)
})
const openCount = computed(() => groups.value.filter((g) => g.key !== 'done').reduce((n, g) => n + g.tasks.length, 0))

const subtitle = (t: Task) =>
  [t.location ?? t.project?.name ?? t.client?.name, t.subtasks_count ? `${t.subtasks_done}/${t.subtasks_count} sous-tâches` : null].filter(Boolean).join(' · ')

async function toggleDone(task: Task): Promise<void> {
  const previous = task.status.value
  await store.setStatus(task, previous === 'done' ? 'todo' : 'done')
  if (previous !== 'done') await offerUndo(task, previous)
}

/** Case touchée par erreur : « Annuler » remet la tâche dans l'état où elle était. Un seul message à la fois. */
let undoToast: HTMLIonToastElement | null = null
async function offerUndo(task: Task, previous: TaskStatus): Promise<void> {
  void undoToast?.dismiss()
  const toast = await toastController.create({
    message: `« ${task.title} » terminée.`,
    duration: 6000,
    position: 'top',
    buttons: [{ text: 'Annuler', role: 'cancel', handler: () => void store.setStatus(task, previous) }],
  })
  undoToast = toast
  await toast.present()
}
onBeforeUnmount(() => void undoToast?.dismiss())

onMounted(async () => {
  await store.load()
  void store.refresh().catch(() => undefined)
})

async function refreshPage(): Promise<void> {
  await store.refresh().catch(() => undefined)
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
</script>

<template>
  <IonPage>
    <IonHeader class="ion-no-border">
      <IonToolbar>
        <IonTitle>Tâches</IonTitle>
        <IonButtons slot="end">
          <ViewModeButton v-model="viewMode" />
          <IonButton id="tasks-menu" aria-label="Options">
            <IonIcon slot="icon-only" :icon="ellipsisHorizontalCircleOutline" aria-hidden="true" />
          </IonButton>
        <IonButton v-if="auth.can('tasks.create')" aria-label="Nouvelle tâche" :router-link="{ name: 'task-new' }"><IonIcon slot="icon-only" :icon="add" aria-hidden="true" /></IonButton></IonButtons>
      </IonToolbar>
      <IonToolbar>
        <IonSearchbar v-model="query" :debounce="150" placeholder="Tâche, projet, personne…" aria-label="Rechercher" />
      </IonToolbar>
    </IonHeader>

    <IonPopover trigger="tasks-menu" trigger-action="click" :dismiss-on-select="true" alignment="end" class="tasks-menu">
      <IonList lines="none">
        <IonItem button :detail="false" @click="sort = sort === 'time' ? 'priority' : 'time'">
          <IonIcon slot="start" :icon="funnelOutline" color="primary" aria-hidden="true" />
          <IonLabel>Trier par</IonLabel>
          <IonNote slot="end" color="primary">{{ sort === 'time' ? 'Heure' : 'Priorité' }}</IonNote>
        </IonItem>
        <IonItem button :detail="false" @click="showDone = !showDone">
          <IonIcon slot="start" :icon="showDone ? eyeOffOutline : eyeOutline" color="primary" aria-hidden="true" />
          <IonLabel>{{ showDone ? 'Masquer les terminées' : 'Afficher les terminées' }}</IonLabel>
        </IonItem>
        <IonItem v-if="canSeeAll" button :detail="false" @click="scope = scope === 'mine' ? 'all' : 'mine'">
          <IonIcon slot="start" :icon="scope === 'mine' ? peopleOutline : personOutline" color="primary" aria-hidden="true" />
          <IonLabel>{{ scope === 'mine' ? "Toute l'équipe" : 'Seulement les miennes' }}</IonLabel>
        </IonItem>
        <IonItem button :detail="false" @click="router.push({ name: 'home' })">
          <IonIcon slot="start" :icon="checkmarkDoneOutline" color="primary" aria-hidden="true" />
          <IonLabel>Planning de la semaine</IonLabel>
        </IonItem>
        <IonItem button :detail="false" @click="router.push({ name: 'notifications' })">
          <IonIcon slot="start" :icon="notificationsOutline" color="primary" aria-hidden="true" />
          <IonLabel>Notifications</IonLabel>
        </IonItem>
      </IonList>
    </IonPopover>

    <IonContent class="tasks-content">
      <PullToRefresh :refresh="refreshPage" />

      <p class="summary">
        {{ openCount }} tâche{{ openCount > 1 ? 's' : '' }} à faire<template v-if="canSeeAll"> · {{ scope === 'mine' ? 'les miennes' : "toute l'équipe" }}</template>
        <template v-if="sort === 'priority'"> · par priorité</template>
      </p>

      <section v-for="g in shownGroups" :key="g.key" class="group">
        <h2 class="group-title" :class="{ late: g.key === 'late', done: g.key === 'done' }">
          {{ g.label }} <span class="group-count">{{ g.total }}</span>
        </h2>
        <div class="task-grid" :class="{ grid: viewMode === 'cards' }">
          <article
            v-for="t in g.tasks"
            :key="t.id"
            class="task-card"
            :class="{ finished: t.status.value === 'done', late: g.key === 'late', urgent: t.priority.value === 'high' && t.status.value !== 'done', [`st-${t.status.value}`]: true }"
            role="link"
            tabindex="0"
            @click="router.push({ name: 'task', params: { id: t.id } })"
            @keydown.enter.self="router.push({ name: 'task', params: { id: t.id } })"
          >
            <button
              type="button"
              class="check"
              :aria-label="t.status.value === 'done' ? `Rouvrir « ${t.title} »` : `Terminer « ${t.title} »`"
              @click.stop="toggleDone(t)"
            >
              <IonIcon :icon="t.status.value === 'done' ? checkmarkCircle : ellipseOutline" aria-hidden="true" />
            </button>
            <div class="task-body">
              <span class="task-title">
                <IonIcon v-if="t.priority.value === 'high' && t.status.value !== 'done'" :icon="alertCircle" color="danger" aria-label="Urgente" />
                {{ t.title }}
              </span>
              <span v-if="subtitle(t)" class="task-sub">{{ subtitle(t) }}</span>
              <span class="task-meta">
                <span class="status-chip">{{ t.status.label }}</span>
                <span v-if="t.assignees?.length" class="avatars" :aria-label="t.assignees.map((a) => a.full_name).join(', ')">
                  <span v-for="a in t.assignees.slice(0, 3)" :key="a.id" class="avatar">{{ initials(a.full_name) }}</span>
                </span>
              </span>
            </div>
            <span v-if="taskPill(t, g.day, today)" class="pill" :class="`pill-${taskPill(t, g.day, today)!.tone}`">
              {{ taskPill(t, g.day, today)!.text }}
            </span>
          </article>
        </div>
      </section>
      <LoadMore :has-more="hasMore" @more="more" />

      <div v-if="!groups.length" class="ion-padding ion-text-center">
        <IonText color="medium">
          <p>{{ query ? 'Aucune tâche ne correspond.' : store.syncing ? 'Chargement…' : 'Rien à faire pour le moment.' }}</p>
        </IonText>
      </div>
      <p v-if="!sync.online" class="ion-text-center offline-note"><IonText color="medium">Hors ligne : les tâches terminées partiront au retour du réseau.</IonText></p>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.summary {
  margin: 0.25rem 1rem 0;
  color: var(--ion-color-medium);
  font-size: 0.85rem;
}
.group {
  padding: 0 1rem;
}
.group-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 1.1rem 0 0.6rem;
  font-size: 1.15rem;
  font-weight: 700;
  color: var(--ion-color-primary);
}
.group-title.late {
  color: var(--ion-color-danger);
}
.group-title.done {
  color: var(--ion-color-medium);
}
.group-count {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--ion-color-medium);
}
.task-grid {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
.task-grid.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(16rem, 100%), 1fr));
}
.task-card {
  /* Carte TYTO : coins ronds, trait de couleur à gauche selon l'état */
  --accent: var(--ion-color-step-200, #d8dfdb);
  display: flex;
  align-items: flex-start;
  gap: 0.7rem;
  padding: 0.85rem 0.9rem;
  border: 1px solid var(--ion-color-step-150, #e5e7eb);
  border-left: 4px solid var(--accent);
  border-radius: 14px;
  background: var(--ion-card-background, #fff);
  box-shadow: 0 1px 2px rgba(13, 40, 28, 0.05);
  cursor: pointer;
}
.task-card.st-in_progress {
  --accent: #0284c7;
}
.task-card.st-blocked {
  --accent: var(--ion-color-danger);
}
.task-card.urgent {
  --accent: var(--tyto-gold);
}
.task-card.late {
  --accent: var(--ion-color-danger);
}
.task-card.finished {
  --accent: var(--ion-color-primary);
}
.task-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.35rem;
}
.status-chip {
  padding: 0.05rem 0.5rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 16%, transparent);
  font-size: 0.75rem;
  font-weight: 700;
}
.avatars {
  display: inline-flex;
  margin-left: auto;
}
.avatar {
  display: grid;
  place-items: center;
  width: 1.65rem;
  height: 1.65rem;
  margin-left: -0.35rem;
  border: 2px solid var(--ion-card-background, #fff);
  border-radius: 50%;
  background: var(--ion-color-primary);
  color: var(--ion-color-primary-contrast);
  font-size: 0.75rem;
  font-weight: 800;
}
.task-card:active {
  border-color: var(--ion-color-primary);
}
.task-card:focus-visible {
  outline: 2px solid var(--ion-color-primary);
  outline-offset: 2px;
}
.check {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  /* Zone à toucher de 44 px au moins, sans déplacer le rond */
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
  margin: -0.575rem -0.625rem -0.625rem;
  border: none;
  background: none;
  font-size: 1.5rem;
  color: var(--ion-color-primary);
}
.finished .check {
  color: var(--ion-color-medium-tint);
}
.task-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}
.task-title {
  font-size: 1rem;
  font-weight: 700;
  color: var(--ion-text-color);
}
.task-title ion-icon {
  vertical-align: -2px;
}
.task-sub {
  font-size: 0.82rem;
  color: var(--ion-color-medium);
}
.finished .task-title,
.finished .task-sub {
  color: var(--ion-color-medium-tint);
}
.finished .task-title {
  text-decoration: line-through;
}
.offline-note {
  font-size: 0.85rem;
}
</style>
