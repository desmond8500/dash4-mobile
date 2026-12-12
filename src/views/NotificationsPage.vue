<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonPage,
  IonRefresher,
  IonRefresherContent,
  IonText,
  IonTitle,
  IonToolbar,
  useIonRouter,
} from '@ionic/vue'
import { atOutline, checkboxOutline, checkmarkDoneOutline, chatbubblesOutline, notificationsOutline } from 'ionicons/icons'
import type { AppNotification } from '@dash4/shared'
import { useNotificationsStore } from '@/stores/notifications'
import { matchesNotificationFilter, NOTIFICATION_FILTERS, notificationFamily, notificationRoute, type NotificationFilter } from '@/utils/notifications'

/** Centre de notifications : les 30 dernières (gardées sur le téléphone), filtrées par famille ou par lecture. */
const store = useNotificationsStore()
const ionRouter = useIonRouter()
const filter = ref<NotificationFilter>('all')

onMounted(() => void store.refresh())

const shown = computed(() => store.items.filter((n) => matchesNotificationFilter(n, filter.value)))
const countFor = (f: NotificationFilter) => store.items.filter((n) => matchesNotificationFilter(n, f)).length

const ICONS = { mentions: atOutline, tasks: checkboxOutline, requests: chatbubblesOutline, other: notificationsOutline }
const iconOf = (n: AppNotification) => ICONS[notificationFamily(n)]

function when(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const today = new Date()
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

async function open(n: AppNotification): Promise<void> {
  await store.markRead(n.id)
  const target = notificationRoute(n)
  if (target) ionRouter.push(target)
}

async function markAllRead(): Promise<void> {
  for (const n of store.unread) await store.markRead(n.id)
}

async function onRefresh(e: CustomEvent): Promise<void> {
  await store.refresh()
  ;(e.target as HTMLIonRefresherElement).complete()
}
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonButtons slot="start"><IonBackButton default-href="/accueil" text="" /></IonButtons>
        <IonTitle>Notifications</IonTitle>
        <IonButtons slot="end">
          <IonButton :disabled="!store.unread.length" aria-label="Tout marquer comme lu" @click="markAllRead">
            <IonIcon slot="icon-only" :icon="checkmarkDoneOutline" />
          </IonButton>
        </IonButtons>
      </IonToolbar>
      <IonToolbar>
        <div class="chips" role="tablist" aria-label="Filtrer les notifications">
          <button
            v-for="f in NOTIFICATION_FILTERS"
            :key="f.value"
            type="button"
            role="tab"
            class="chip"
            :class="{ active: filter === f.value }"
            :aria-selected="filter === f.value"
            @click="filter = f.value"
          >
            {{ f.label }} <span class="chip-count">{{ countFor(f.value) }}</span>
          </button>
        </div>
      </IonToolbar>
    </IonHeader>

    <IonContent class="ion-padding">
      <IonRefresher slot="fixed" @ion-refresh="onRefresh">
        <IonRefresherContent pulling-text="Tirer pour actualiser" refreshing-spinner="crescent" />
      </IonRefresher>

      <button v-for="n in shown" :key="n.id" type="button" class="notif" :class="[`notif--${notificationFamily(n)}`, { unread: !n.read_at }]" @click="open(n)">
        <span class="notif-icon" aria-hidden="true"><IonIcon :icon="iconOf(n)" /></span>
        <span class="notif-text">
          <span class="notif-title">{{ n.title }}</span>
          <span class="notif-body">{{ n.body }}</span>
        </span>
        <span class="notif-side">
          <span class="notif-when">{{ when(n.created_at) }}</span>
          <span v-if="!n.read_at" class="dot" aria-label="Non lue" />
        </span>
      </button>

      <p v-if="!shown.length" class="ion-text-center ion-padding">
        <IonText color="medium">{{ filter === 'unread' ? 'Tout est lu.' : 'Aucune notification.' }}</IonText>
      </p>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.chips {
  display: flex;
  gap: 0.4rem;
  overflow-x: auto;
  padding: 0.25rem 1rem 0.6rem;
  scrollbar-width: none;
}
.chip {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 0.8rem;
  border: 1px solid var(--ion-color-step-200, #d8dfdb);
  border-radius: 999px;
  background: var(--ion-card-background, #fff);
  color: var(--ion-text-color);
  font-family: inherit;
  font-size: 0.85rem;
  font-weight: 600;
}
.chip.active {
  border-color: var(--ion-color-primary);
  background: var(--ion-color-primary);
  color: var(--ion-color-primary-contrast);
}
.chip-count {
  font-size: 0.75rem;
  opacity: 0.8;
}
.notif {
  --accent: var(--ion-color-medium);
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  width: 100%;
  margin-bottom: 0.6rem;
  padding: 0.8rem 0.85rem;
  border: 1px solid var(--ion-color-step-150, #e5e7eb);
  border-radius: 14px;
  background: var(--ion-card-background, #fff);
  color: var(--ion-text-color);
  font-family: inherit;
  text-align: left;
}
.notif--mentions {
  --accent: #7c3aed;
}
.notif--tasks {
  --accent: var(--ion-color-primary);
}
.notif--requests {
  --accent: #c2410c;
}
.notif.unread {
  border-left: 4px solid var(--accent);
}
.notif-icon {
  display: grid;
  place-items: center;
  width: 2.4rem;
  height: 2.4rem;
  flex-shrink: 0;
  border-radius: 12px;
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  color: var(--accent);
  font-size: 1.2rem;
}
.notif-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}
.notif-title {
  font-weight: 700;
}
.notif:not(.unread) .notif-title {
  font-weight: 600;
  color: var(--ion-color-medium-shade);
}
.notif-body {
  font-size: 0.85rem;
  color: var(--ion-color-medium);
}
.notif-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.35rem;
}
.notif-when {
  font-size: 0.75rem;
  color: var(--ion-color-medium);
  white-space: nowrap;
}
.dot {
  width: 0.6rem;
  height: 0.6rem;
  border-radius: 50%;
  background: var(--tyto-gold);
}
</style>
