<script setup lang="ts">
import ViewModeButton from '@/components/ViewModeButton.vue'
import CardList from '@/components/CardList.vue'
import { useViewMode } from '@/composables/useViewMode'
import { matches } from '@/utils/home'
import { computed, onMounted, ref } from 'vue'
import {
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
  IonText,
  IonTitle,
  IonToolbar,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  alertController,
} from '@ionic/vue'
import { JOURNAL_TYPES, type JournalType } from '@dash4/shared'
import { filterJournals, groupJournalsByMonth, journalProjectOptions } from '@/utils/journals'
import { add, calendarOutline, cloudOfflineOutline, createOutline, imagesOutline, peopleOutline, trashOutline } from 'ionicons/icons'
import { useAuthStore } from '@/stores/auth'
import { useJournalsStore } from '@/stores/journals'
import { useDraftsStore, type FormDraft } from '@/stores/drafts'
import { useProgressive } from '@/composables/useProgressive'
import LoadMore from '@/components/LoadMore.vue'
import PullToRefresh from '@/components/PullToRefresh.vue'

/** Rapports d'intervention : les miens, ceux en attente d'envoi. */
const viewMode = useViewMode('journals')
const store = useJournalsStore()
const auth = useAuthStore()

// Rapports commencés et pas enregistrés (sur ce téléphone seulement)
const drafts = useDraftsStore()
const journalDrafts = computed(() => drafts.list.filter((d) => d.kind === 'journal'))
const draftRoute = (d: FormDraft) => (d.recordId ? { name: 'journal-edit', params: { id: d.recordId } } : { name: 'journal-new', query: { draft: d.id } })
const draftInfo = (d: FormDraft) =>
  [
    d.recordId ? 'Modification' : null,
    new Date(d.updatedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }),
    d.photos.length ? `${d.photos.length} photo${d.photos.length > 1 ? 's' : ''}` : null,
  ].filter(Boolean).join(' · ')
async function removeDraft(d: FormDraft): Promise<void> {
  const alert = await alertController.create({
    header: 'Supprimer le brouillon ?',
    message: `« ${d.title} » et ses photos seront effacés du téléphone.`,
    buttons: [{ text: 'Garder', role: 'cancel' }, { text: 'Supprimer', role: 'destructive', handler: () => void drafts.remove(d.id) }],
  })
  await alert.present()
}

onMounted(async () => {
  void drafts.load().catch(() => undefined)
  await store.load()
  void store.refresh().catch(() => undefined)
})
async function refreshPage(): Promise<void> {
  await store.refresh().catch(() => undefined)
}
const date = (iso: string | null) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) : '')

// Filtres : les miens (auteur ou intervenant), type, projet, recherche
const query = ref('')
const mine = ref(false)
const type = ref<JournalType | null>(null)
const projectId = ref<number | null>(null)
const projects = computed(() => journalProjectOptions([store.sorted.map((j) => j.project)]))
const shown = computed(() => filterJournals(store.sorted, { mine: mine.value, type: type.value, projectId: projectId.value, query: query.value }, auth.user?.id ?? null, matches))
// Longue liste : la suite s'affiche au défilement
const { visible, hasMore, more } = useProgressive(shown, () => [query.value, mine.value, type.value, projectId.value])
const months = computed(() => groupJournalsByMonth(visible.value))
const filtered = computed(() => mine.value || !!type.value || !!projectId.value || !!query.value.trim())
function clearFilters(): void {
  mine.value = false
  type.value = null
  projectId.value = null
  query.value = ''
}
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar><IonTitle>Rapports</IonTitle>
        <IonButtons slot="end"><ViewModeButton v-model="viewMode" /><IonButton v-if="auth.can('journals.create')" :router-link="{ name: 'journal-new' }" aria-label="Nouveau rapport"><IonIcon slot="icon-only" :icon="add" aria-hidden="true" /></IonButton></IonButtons></IonToolbar>
      <IonToolbar><IonSearchbar v-model="query" :debounce="150" placeholder="Titre, projet, client, intervenant…" aria-label="Rechercher" /></IonToolbar>
      <IonToolbar>
        <IonSegment :value="mine ? 'mine' : 'all'" @ion-change="mine = $event.detail.value === 'mine'">
          <IonSegmentButton value="all"><IonLabel>Tous</IonLabel></IonSegmentButton>
          <IonSegmentButton value="mine"><IonLabel>Les miens</IonLabel></IonSegmentButton>
        </IonSegment>
      </IonToolbar>
      <IonToolbar class="filters">
        <IonSelect v-model="type" aria-label="Type" interface="action-sheet" cancel-text="Annuler" placeholder="Tous les types" class="filter">
          <IonSelectOption :value="null">Tous les types</IonSelectOption>
          <IonSelectOption v-for="t in JOURNAL_TYPES" :key="t.value" :value="t.value">{{ t.label }}</IonSelectOption>
        </IonSelect>
        <IonSelect v-if="projects.length > 1" v-model="projectId" aria-label="Projet" interface="action-sheet" cancel-text="Annuler" placeholder="Tous les projets" class="filter">
          <IonSelectOption :value="null">Tous les projets</IonSelectOption>
          <IonSelectOption v-for="p in projects" :key="p.id" :value="p.id">{{ p.name }}</IonSelectOption>
        </IonSelect>
      </IonToolbar>
    </IonHeader>
    <IonContent>
      <PullToRefresh :refresh="refreshPage" />

      <IonList v-if="journalDrafts.length" inset>
        <IonListHeader><IonLabel>Brouillons</IonLabel></IonListHeader>
        <IonItem v-for="d in journalDrafts" :key="d.id">
          <IonIcon slot="start" :icon="createOutline" color="medium" aria-hidden="true" />
          <IonLabel class="ion-text-wrap">
            <RouterLink :to="draftRoute(d)" class="draft-link">{{ d.title }}</RouterLink>
            <p>{{ draftInfo(d) }}</p>
          </IonLabel>
          <IonButton slot="end" fill="clear" color="medium" class="draft-remove" :aria-label="`Supprimer le brouillon « ${d.title} »`" @click="removeDraft(d)"><IonIcon slot="icon-only" :icon="trashOutline" aria-hidden="true" /></IonButton>
        </IonItem>
      </IonList>

      <IonList v-if="store.pending.length" inset>
        <IonListHeader><IonLabel>En attente d'envoi</IonLabel></IonListHeader>
        <IonItem v-for="p in store.pending" :key="p.id">
          <IonIcon slot="start" :icon="cloudOfflineOutline" color="medium" aria-hidden="true" />
          <IonLabel class="ion-text-wrap">
            <h3>{{ p.payload.title }}</h3>
            <p v-if="store.photosWaiting(p.id)">{{ store.photosWaiting(p.id) }} photo(s)</p>
            <p v-if="p.lastError"><IonText color="danger">{{ p.lastError }}</IonText></p>
          </IonLabel>
        </IonItem>
      </IonList>

      <CardList v-if="viewMode === 'cards'" :items="visible" :to="(j) => ({ name: 'journal', params: { id: j.id } })">
        <template #card="{ item }">
          <div class="card-head">
            <div>
              <span class="card-title">{{ item.title }}</span>
              <span class="card-sub">{{ [item.project?.name, item.client?.name].filter(Boolean).join(' · ') }}</span>
            </div>
          </div>
          <div class="card-meta">
            <span><IonIcon :icon="calendarOutline" aria-hidden="true" /> {{ date(item.date) }}</span>
            <span v-if="item.participants?.length"><IonIcon :icon="peopleOutline" aria-hidden="true" /> {{ item.participants.map((p) => p.name).join(', ') }}</span>
            <span v-if="item.photos_count || store.photosWaiting(item.client_uuid)"><IonIcon :icon="imagesOutline" aria-hidden="true" /> {{ (item.photos_count ?? 0) + store.photosWaiting(item.client_uuid) }} photo(s)</span>
          </div>
          <div class="card-foot"><IonBadge color="medium">{{ item.type.label }}</IonBadge></div>
        </template>
      </CardList>
      <template v-else>
      <IonList v-for="m in months" :key="m.key" inset>
        <IonListHeader><IonLabel>{{ m.label }}</IonLabel><IonNote class="ion-padding-end">{{ m.items.length }}</IonNote></IonListHeader>
        <IonItem v-for="j in m.items" :key="j.id" :router-link="{ name: 'journal', params: { id: j.id } }" detail>
          <IonLabel class="ion-text-wrap">
            <h3>{{ j.title }}</h3>
            <p>{{ [date(j.date), j.project?.name ?? j.client?.name].filter(Boolean).join(' · ') }}</p>
          </IonLabel>
          <div slot="end" class="end">
            <IonBadge color="medium">{{ j.type.label }}</IonBadge>
            <IonNote v-if="j.photos_count || store.photosWaiting(j.client_uuid)"><IonIcon :icon="imagesOutline" aria-hidden="true" /> {{ (j.photos_count ?? 0) + store.photosWaiting(j.client_uuid) }}</IonNote>
          </div>
        </IonItem>
      </IonList>
      </template>
      <LoadMore :has-more="hasMore" @more="more" />
      <div v-if="!store.sorted.length && !store.pending.length && !journalDrafts.length" class="ion-padding ion-text-center">
        <IonText color="medium"><p>Aucun rapport. Touchez + après une intervention, même sans réseau.</p></IonText>
      </div>
      <div v-else-if="store.sorted.length && !shown.length" class="ion-padding ion-text-center">
        <IonText color="medium"><p>Aucun rapport ne correspond.</p></IonText>
        <IonButton fill="clear" @click="clearFilters">Retirer les filtres</IonButton>
      </div>
      <p v-else-if="filtered && shown.length" class="ion-text-center"><IonNote>{{ shown.length }} rapport{{ shown.length > 1 ? 's' : '' }}</IonNote></p>

    </IonContent>
  </IonPage>
</template>

<style scoped>
/* Toute la ligne ouvre le brouillon, sauf la corbeille */
.draft-link {
  color: inherit;
  font-weight: 600;
  text-decoration: none;
}
.draft-link::after {
  content: '';
  position: absolute;
  inset: 0;
}
.draft-remove {
  position: relative;
  z-index: 1;
  min-width: 2.75rem;
  min-height: 2.75rem;
}

.filters {
  --padding-start: 0.75rem;
  --padding-end: 0.75rem;
}

.filters ion-select.filter {
  display: inline-flex;
  max-width: 50%;
  font-size: 0.9rem;
}

.end {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.25rem;
}
</style>
