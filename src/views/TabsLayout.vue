<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { IonActionSheet, IonBadge, IonContent, IonIcon, IonLabel, IonModal, IonPage, IonRouterOutlet, IonTabBar, IonTabButton, IonTabs, useIonRouter } from '@ionic/vue'
import { add, appsOutline } from 'ionicons/icons'
import type { RouteLocationRaw } from 'vue-router'
import { createActions } from '@/utils/home'
import { useAuthStore } from '@/stores/auth'
import { useSyncStore } from '@/stores/sync'
import { splitTabs } from '@/tabs'
import { useClientRequestsStore } from '@/stores/clientRequests'
import { useTechSpaceStore } from '@/stores/techSpace'
import { useNotificationsStore } from '@/stores/notifications'
import { useMessagingStore } from '@/stores/messaging'
import OfflineBanner from '@/components/OfflineBanner.vue'
import UpdateBanner from '@/components/UpdateBanner.vue'

const auth = useAuthStore()
const sync = useSyncStore()
const router = useRouter()
const requests = useClientRequestsStore()
const techSpace = useTechSpaceStore()
const notifications = useNotificationsStore()
const messaging = useMessagingStore()

// Compteur de l'onglet Demandes, lu dans la copie locale (fonctionne hors ligne)
onMounted(async () => {
  await Promise.all([requests.load(), techSpace.load(), messaging.load()])
  void messaging.refresh()
  document.addEventListener('visibilitychange', onVisibility)
  messagesTimer = setInterval(refreshMessages, 60_000)
  void requests.refresh()
  void techSpace.refresh()
  void notifications.refresh()
})

// Pas de temps réel côté serveur : compteur des messages relevé chaque minute, seulement quand
// l'application est affichée et en ligne ; tout de suite quand on y revient.
let messagesTimer: ReturnType<typeof setInterval> | null = null
function refreshMessages(): void {
  if (sync.online && document.visibilityState === 'visible') void messaging.refresh()
}
function onVisibility(): void {
  refreshMessages()
}
onUnmounted(() => {
  if (messagesTimer) clearInterval(messagesTimer)
  document.removeEventListener('visibilitychange', onVisibility)
})

// Barre du bas : 4 entrées principales + « Plus » (le reste dans une feuille qui monte du bas)
const split = computed(() => (auth.user ? splitTabs(auth.user.account_type.value, auth.canAny, auth.isAdmin) : { bar: [], more: [] }))
const route = useRoute()
const moreOpen = ref(false)

// Bouton « + » doré au centre de la barre : coupe la barre en deux moitiés
const ionRouter = useIonRouter()
const createOpen = ref(false)
const creations = computed(() => (auth.user ? createActions(auth.user.account_type.value, auth.canAny) : []))
const barStart = computed(() => (creations.value.length ? split.value.bar.slice(0, Math.ceil(split.value.bar.length / 2)) : split.value.bar))
const barEnd = computed(() => (creations.value.length ? split.value.bar.slice(Math.ceil(split.value.bar.length / 2)) : []))

function hrefFor(name: string): string {
  return router.resolve({ name }).href
}

/** Pastille d'une entrée : nombre et couleur, ou null. */
function badgeFor(name: string): { count: number; color: string } | null {
  const count =
    name === 'messages' ? messaging.unread
    : name === 'profile' ? sync.unsentCount
    : name === 'client-requests' ? requests.openCount
    : name === 'home' ? notifications.unread.length
    : name === 'tech-space' ? techSpace.unread + techSpace.toDecide.length
    : 0
  if (!count) return null
  return { count, color: name === 'home' ? 'danger' : name === 'profile' ? 'warning' : 'primary' }
}

const moreBadge = computed(() => split.value.more.reduce((n, t) => n + (badgeFor(t.name)?.count ?? 0), 0))
/** « Plus » est actif quand l'écran affiché vient d'une de ses entrées. */
const moreActive = computed(() => split.value.more.some((t) => route.path === hrefFor(t.name) || route.path.startsWith(`${hrefFor(t.name)}/`)))

function go(name: string): void {
  moreOpen.value = false
  void router.push({ name })
}
</script>

<template>
  <IonPage>
    <OfflineBanner />
    <UpdateBanner />
    <IonTabs>
      <IonRouterOutlet />
      <IonTabBar slot="bottom">
        <IonTabButton v-for="tab in barStart" :key="tab.name" :tab="tab.name" :href="hrefFor(tab.name)">
          <IonIcon :icon="tab.icon" aria-hidden="true" />
          <IonLabel>{{ tab.label }}</IonLabel>
          <IonBadge v-if="badgeFor(tab.name)" :color="badgeFor(tab.name)!.color">{{ badgeFor(tab.name)!.count }}</IonBadge>
        </IonTabButton>
        <!-- Bouton doré TYTO au centre : les créations rapides du compte -->
        <button v-if="creations.length" type="button" class="create-button" role="tab" aria-selected="false" aria-label="Créer" @click="createOpen = true">
          <span class="create-circle"><IonIcon :icon="add" aria-hidden="true" /></span>
        </button>
        <IonTabButton v-for="tab in barEnd" :key="tab.name" :tab="tab.name" :href="hrefFor(tab.name)">
          <IonIcon :icon="tab.icon" aria-hidden="true" />
          <IonLabel>{{ tab.label }}</IonLabel>
          <IonBadge v-if="badgeFor(tab.name)" :color="badgeFor(tab.name)!.color">{{ badgeFor(tab.name)!.count }}</IonBadge>
        </IonTabButton>
        <button v-if="split.more.length" type="button" class="more-button" :class="{ active: moreActive || moreOpen }" role="tab" :aria-selected="moreActive" aria-label="Plus de rubriques" @click="moreOpen = true">
          <span class="more-icon">
            <IonIcon :icon="appsOutline" aria-hidden="true" />
            <IonBadge v-if="moreBadge" color="primary" class="more-badge">{{ moreBadge }}</IonBadge>
          </span>
          <span class="more-label">Plus</span>
        </button>
      </IonTabBar>
    </IonTabs>


    <IonActionSheet
      :is-open="createOpen"
      header="Créer"
      :buttons="[
        ...creations.map((a) => ({ text: a.label, handler: () => ionRouter.push(a.route as RouteLocationRaw) })),
        { text: 'Annuler', role: 'cancel' },
      ]"
      @did-dismiss="createOpen = false"
    />

    <IonModal :is-open="moreOpen" :initial-breakpoint="0.6" :breakpoints="[0, 0.6, 1]" handle-behavior="cycle" @did-dismiss="moreOpen = false">
      <IonContent class="ion-padding">
        <h2 class="more-title">Toutes les rubriques</h2>
        <div class="more-grid">
          <button v-for="tab in split.more" :key="tab.name" type="button" class="more-item" @click="go(tab.name)">
            <span class="more-item-icon">
              <IonIcon :icon="tab.icon" aria-hidden="true" />
              <IonBadge v-if="badgeFor(tab.name)" :color="badgeFor(tab.name)!.color" class="more-badge">{{ badgeFor(tab.name)!.count }}</IonBadge>
            </span>
            <span>{{ tab.label }}</span>
          </button>
        </div>
      </IonContent>
    </IonModal>
  </IonPage>
</template>

<style scoped>
.create-button {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  height: 100%;
  border: none;
  background: transparent;
  padding: 0;
}
.create-circle {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  margin-top: -18px;
  border-radius: 50%;
  background: var(--tyto-gold);
  color: var(--tyto-gold-contrast);
  box-shadow: 0 4px 12px rgba(13, 63, 42, 0.3);
  font-size: 28px;
}
.create-button:active .create-circle {
  filter: brightness(0.92);
}
.create-button:focus-visible .create-circle {
  outline: 2px solid var(--ion-color-primary);
  outline-offset: 2px;
}
.more-button {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  height: 100%;
  min-width: 0;
  border: none;
  background: transparent;
  color: var(--ion-text-color-step-600);
  font-size: 12px;
  font-family: inherit;
  padding: 0;
}
.more-button.active {
  color: var(--ion-tab-bar-color-selected, var(--ion-color-primary));
}
.more-icon,
.more-item-icon {
  position: relative;
  display: inline-flex;
}
.more-icon ion-icon {
  font-size: 24px;
}
.more-badge {
  position: absolute;
  top: -4px;
  right: -12px;
  font-size: 12px;
}
.more-title {
  font-size: 1rem;
  margin: 0.25rem 0 1rem;
  color: var(--ion-color-medium);
}
.more-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.75rem;
}
.more-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.375rem;
  padding: 0.875rem 0.25rem;
  border: none;
  border-radius: 12px;
  background: var(--ion-color-light);
  color: var(--ion-text-color);
  font-size: 0.8rem;
  font-family: inherit;
}
.more-item:active {
  background: var(--ion-color-light-shade);
}
.more-item-icon ion-icon {
  font-size: 26px;
  color: var(--ion-color-primary);
}
</style>
