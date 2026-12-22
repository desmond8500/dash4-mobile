<script setup lang="ts">
import ViewModeButton from '@/components/ViewModeButton.vue'
import CardList from '@/components/CardList.vue'
import { useViewMode } from '@/composables/useViewMode'
import { computed, onMounted, ref } from 'vue'
import {
  IonButton,
  IonBadge,
  IonButtons,
  IonContent,
  IonHeader,
  IonListHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonPage,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  IonText,
  IonTitle,
  IonToolbar,
} from '@ionic/vue'
import { add, calendarOutline, cloudUploadOutline, gitNetworkOutline, personOutline, star } from 'ionicons/icons'
import { useAuthStore } from '@/stores/auth'
import { useProjectsStore } from '@/stores/projects'
import { matchesSearch } from '@/offline/collection'
import ClientLogo from '@/components/ClientLogo.vue'
import { nestProjects, projectStatusColor, withPendingParent } from '@/utils/projects'
import { useSyncStore } from '@/stores/sync'
import { useProgressive } from '@/composables/useProgressive'
import LoadMore from '@/components/LoadMore.vue'
import PullToRefresh from '@/components/PullToRefresh.vue'

const viewMode = useViewMode('projects')
const store = useProjectsStore()
const auth = useAuthStore()
const segment = ref<'active' | 'all'>('active')
const search = ref('')

const sync = useSyncStore()
const list = computed(() =>
  (segment.value === 'active' ? store.active : store.sorted)
    .map((p) => withPendingParent(p, sync.pending, store.items))
    .filter((p) => matchesSearch(search.value, [p.name, p.client?.name, p.address])),
)
// Sous-projets listés dans leur projet parent (à plat pendant une recherche)
const groups = computed(() => nestProjects(list.value, !search.value.trim()))
const tops = computed(() => groups.value.map((g) => g.project))
const childrenOf = computed(() => new Map(groups.value.map((g) => [g.project.id, g.children])))

const syncedLabel = computed(() =>
  store.syncedAt
    ? `Mis à jour le ${new Date(store.syncedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}`
    : 'Pas encore synchronisé',
)

onMounted(async () => {
  await store.load()
  void store.refresh()
})

async function refreshPage(): Promise<void> {
  await store.refresh()
}

// Longue liste : la suite s'affiche au défilement
const { visible, hasMore, more } = useProgressive(tops, () => [search.value, segment.value])
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonTitle>Projets</IonTitle>
        <IonButtons slot="end"><ViewModeButton v-model="viewMode" /><IonButton v-if="auth.can('projects.create')" :router-link="{ name: 'project-new' }" aria-label="Nouveau projet"><IonIcon slot="icon-only" :icon="add" aria-hidden="true" /></IonButton></IonButtons>
      </IonToolbar>
      <IonToolbar>
        <IonSegment v-model="segment">
          <IonSegmentButton value="active"><IonLabel>En cours</IonLabel></IonSegmentButton>
          <IonSegmentButton value="all"><IonLabel>Tous</IonLabel></IonSegmentButton>
        </IonSegment>
      </IonToolbar>
      <IonToolbar>
        <IonSearchbar v-model="search" placeholder="Projet, client, adresse" :debounce="150" />
      </IonToolbar>
    </IonHeader>

    <IonContent>
      <PullToRefresh :refresh="refreshPage" />

      <IonList v-if="store.pendingProjects.length">
        <IonListHeader><IonLabel>En attente d'envoi</IonLabel></IonListHeader>
        <IonItem v-for="item in store.pendingProjects" :key="item.id">
          <IonIcon slot="start" :icon="cloudUploadOutline" color="warning" aria-hidden="true" />
          <IonLabel>
            <h2>{{ item.payload.name }}</h2>
            <p v-if="item.lastError" class="error">{{ item.lastError }}</p>
            <p v-else>Sera envoyé dès que le réseau est disponible</p>
          </IonLabel>
        </IonItem>
      </IonList>

      <CardList v-if="viewMode === 'cards'" :items="visible" :to="(p) => ({ name: 'project', params: { id: p.id } })">
        <template #card="{ item }">
          <div class="card-head">
            <ClientLogo :name="item.name" :url="item.logo_url" :size="44" />
            <div>
              <RouterLink v-if="item.parent" :to="{ name: 'project', params: { id: item.parent.id } }" class="parent-chip" @click.stop>
                <IonIcon :icon="gitNetworkOutline" aria-hidden="true" /> {{ item.parent.name }}
              </RouterLink>
              <span class="card-title"><IonIcon v-if="item.is_favorite" :icon="star" color="warning" aria-label="Favori" /> {{ item.name }}</span>
              <span v-if="item.client" class="card-sub">{{ item.client.name }}</span>
            </div>
          </div>
          <div class="card-meta">
            <span><IonIcon :icon="personOutline" aria-hidden="true" /> {{ item.manager?.full_name ?? 'Pas de chef de projet' }}</span>
            <span v-if="item.start_date || item.end_date"><IonIcon :icon="calendarOutline" aria-hidden="true" /> {{ [item.start_date, item.end_date].filter(Boolean).map((d) => new Date(`${d}T00:00:00`).toLocaleDateString('fr-FR')).join(' → ') }}</span>
          </div>
          <div class="card-foot"><IonBadge :color="projectStatusColor(item.status.value)">{{ item.status.label }}</IonBadge></div>
          <ul v-if="childrenOf.get(item.id)?.length" class="children">
            <li v-for="c in childrenOf.get(item.id)" :key="c.id">
              <RouterLink :to="{ name: 'project', params: { id: c.id } }" @click.stop>
                <IonIcon :icon="gitNetworkOutline" aria-hidden="true" /> {{ c.name }}
              </RouterLink>
              <IonBadge :color="projectStatusColor(c.status.value)">{{ c.status.label }}</IonBadge>
            </li>
          </ul>
        </template>
      </CardList>
      <IonList v-else>
        <template v-for="p in visible" :key="p.id">
          <IonItem :router-link="{ name: 'project', params: { id: p.id } }" detail>
            <ClientLogo slot="start" :name="p.name" :url="p.logo_url" :size="40" />
            <IonLabel>
              <h2>
                <IonIcon v-if="p.is_favorite" :icon="star" color="warning" aria-label="Favori" />
                {{ p.name }}
              </h2>
              <p>{{ p.client?.name }}<template v-if="p.manager"> · {{ p.manager.full_name }}</template></p>
              <p v-if="p.parent" class="parent-line"><IonIcon :icon="gitNetworkOutline" aria-hidden="true" /> {{ p.parent.name }}</p>
            </IonLabel>
            <IonBadge slot="end" :color="projectStatusColor(p.status.value)">{{ p.status.label }}</IonBadge>
          </IonItem>
          <!-- Sous-projets listés sous leur parent -->
          <IonItem v-for="c in childrenOf.get(p.id)" :key="c.id" :router-link="{ name: 'project', params: { id: c.id } }" detail class="child-item">
            <IonIcon slot="start" :icon="gitNetworkOutline" color="medium" aria-hidden="true" />
            <IonLabel>
              <h3>{{ c.name }}</h3>
              <p>{{ c.client?.name }}<template v-if="c.manager"> · {{ c.manager.full_name }}</template></p>
            </IonLabel>
            <IonBadge slot="end" :color="projectStatusColor(c.status.value)">{{ c.status.label }}</IonBadge>
          </IonItem>
        </template>
      </IonList>
      <LoadMore :has-more="hasMore" @more="more" />

      <div v-if="!list.length" class="ion-padding ion-text-center">
        <IonText color="medium"><p>{{ search ? 'Aucun projet ne correspond.' : 'Aucun projet.' }}</p></IonText>
      </div>

      <div class="ion-padding ion-text-center">
        <IonNote>{{ syncedLabel }}</IonNote>
        <IonText v-if="store.error" color="danger"><p>{{ store.error }}</p></IonText>
      </div>

    </IonContent>
  </IonPage>
</template>

<style scoped>
.child-item {
  --padding-start: 2.25rem;
}

.children {
  list-style: none;
  margin: 0.5rem 0 0;
  padding: 0.4rem 0 0;
  border-top: 1px solid var(--ion-color-step-150, rgba(0, 0, 0, 0.1));
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  font-size: 0.85rem;
}

.children li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.children a {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: inherit;
  text-decoration: none;
}

h2 ion-icon {
  vertical-align: -2px;
}

.error {
  color: var(--ion-color-danger);
}
</style>
