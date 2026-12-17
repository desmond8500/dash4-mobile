<script setup lang="ts">
import { computed, ref } from 'vue'
import { IonContent, IonHeader, IonItem, IonLabel, IonList, IonPage, IonSearchbar, IonTitle, IonToolbar } from '@ionic/vue'
import { DOCS } from '@/docs'
import { searchDocs } from '@/utils/docs'

/** Documentation (guide utilisateur) : sommaire et recherche. Réservée aux administrateurs, lisible hors ligne. */
const search = ref('')
const hits = computed(() => searchDocs(DOCS, search.value))
const searching = computed(() => search.value.trim().length > 0)
</script>

<template>
  <IonPage>
    <IonHeader class="ion-no-border">
      <IonToolbar><IonTitle>Documentation</IonTitle></IonToolbar>
      <IonToolbar>
        <IonSearchbar v-model="search" placeholder="Rechercher dans la documentation" :debounce="150" />
      </IonToolbar>
    </IonHeader>

    <IonContent>
      <template v-if="searching">
        <p class="intro">{{ hits.length ? `${hits.length} résultat${hits.length > 1 ? 's' : ''}` : 'Aucun résultat.' }}</p>
        <IonList inset>
          <IonItem
            v-for="h in hits"
            :key="h.section?.id ?? h.page.slug"
            button
            :router-link="{ name: 'documentation-page', params: { slug: h.page.slug }, query: h.section ? { section: h.section.id } : {} }"
          >
            <IonLabel class="ion-text-wrap">
              <p class="path">{{ h.page.title }}<template v-if="h.section"> › <strong>{{ h.section.title }}</strong></template></p>
              <p class="snippet">
                <template v-for="(part, i) in h.snippet" :key="i"><mark v-if="part.hit">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template>
              </p>
            </IonLabel>
          </IonItem>
        </IonList>
      </template>

      <template v-else>
        <p class="intro">Guide d'utilisation de Dash4, disponible même sans réseau.</p>
        <IonList inset>
          <IonItem v-for="p in DOCS" :key="p.slug" button :router-link="{ name: 'documentation-page', params: { slug: p.slug } }">
            <IonLabel class="ion-text-wrap">
              <h2>{{ p.title }}</h2>
              <p>{{ p.sections.map((s) => s.title).join(' · ') }}</p>
            </IonLabel>
          </IonItem>
        </IonList>
      </template>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.intro {
  margin: 0.75rem 1rem 0;
  color: var(--ion-color-medium);
  font-size: 0.9rem;
}
.path {
  font-size: 0.8rem;
}
.path strong {
  color: var(--ion-text-color);
}
.snippet {
  color: var(--ion-text-color) !important;
  margin-top: 0.2rem;
}
mark {
  background: rgba(var(--ion-color-primary-rgb), 0.18);
  color: inherit;
  border-radius: 3px;
  padding: 0 1px;
}
</style>
