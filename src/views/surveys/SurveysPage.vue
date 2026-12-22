<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  IonButtons,
  IonButton,
  IonBadge,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonPage,
  IonSearchbar,
  IonText,
  IonTitle,
  IonToolbar,
} from '@ionic/vue'
import { add, cloudUploadOutline, documentTextOutline } from 'ionicons/icons'
import { newSiteSurveyDraft, surveyItemCount } from '@dash4/shared'
import { useAuthStore } from '@/stores/auth'
import { useSiteSurveysStore } from '@/stores/siteSurveys'
import { useSyncStore } from '@/stores/sync'
import { matchesSearch } from '@/offline/collection'
import { pendingForSurvey, surveyClientLabel } from '@/utils/siteSurveys'
import PullToRefresh from '@/components/PullToRefresh.vue'

/** Visites de chantier : cartes des besoins, consultables et modifiables sans réseau. */
const router = useRouter()
const auth = useAuthStore()
const store = useSiteSurveysStore()
const sync = useSyncStore()
const search = ref('')

const list = computed(() => store.list.filter((s) => matchesSearch(search.value, [s.title, surveyClientLabel(s), s.address])))
const waiting = (uuid: string) => pendingForSurvey(sync.pending, uuid).length > 0

function shortDate(iso: string | null): string {
  return iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : ''
}

onMounted(async () => {
  await store.load()
  void store.refresh()
})

async function refreshPage(): Promise<void> {
  await sync.flush()
  await store.refresh()
}

async function create(): Promise<void> {
  const draft = newSiteSurveyDraft()
  await store.keep(draft)
  void router.push({ name: 'site-survey', params: { uuid: draft.uuid } })
}
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonTitle>Visites de chantier</IonTitle>
      <IonButtons slot="end"><IonButton v-if="auth.can('site_surveys.create')" aria-label="Nouvelle visite" @click="create"><IonIcon slot="icon-only" :icon="add" aria-hidden="true" /></IonButton></IonButtons></IonToolbar>
      <IonToolbar>
        <IonSearchbar v-model="search" placeholder="Titre, client, adresse" :debounce="150" />
      </IonToolbar>
    </IonHeader>
    <IonContent>
      <PullToRefresh :refresh="refreshPage" />
      <IonList>
        <IonItem v-for="s in list" :key="s.uuid" button :router-link="`/visites/${s.uuid}`">
          <IonLabel class="ion-text-wrap">
            <h2>{{ s.title }}</h2>
            <p>{{ surveyClientLabel(s) }}<template v-if="s.address"> · {{ s.address }}</template></p>
            <p>
              <IonText color="medium">{{ shortDate(s.visited_at) }} · {{ surveyItemCount(s.nodes) }} ligne(s)</IonText>
              <template v-if="s.quote"> · <IonIcon :icon="documentTextOutline" aria-hidden="true" /> {{ s.quote.number }}</template>
            </p>
          </IonLabel>
          <IonBadge v-if="waiting(s.uuid)" slot="end" color="warning"><IonIcon :icon="cloudUploadOutline" aria-hidden="true" /> À envoyer</IonBadge>
        </IonItem>
      </IonList>
      <div v-if="!list.length" class="ion-padding ion-text-center">
        <IonNote>Aucune visite. Créez-en une pendant la visite du chantier pour noter les besoins du client, même sans réseau.</IonNote>
      </div>
    </IonContent>
  </IonPage>
</template>
