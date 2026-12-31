<script setup lang="ts">
import {
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonItem,
  IonLabel,
  IonNote,
  IonContent,
  IonHeader,
  IonPage,
  IonTitle,
  IonToolbar,
  IonSearchbar,
  IonIcon,
  IonThumbnail,
  IonSegment,
  IonSegmentButton,
  IonText,
  toastController,
  useIonRouter,
} from '@ionic/vue'
import { computed, onMounted, ref } from 'vue'
import {
  briefcaseOutline,
  chatbubblesOutline,
  checkboxOutline,
  chevronForward,
  cubeOutline,
  documentTextOutline,
  locationOutline,
  notificationsOutline,
  play,
  statsChartOutline,
  timeOutline,
  todayOutline,
} from 'ionicons/icons'
import teamArt from '@/assets/team.webp'
import siteArt from '@/assets/site.webp'
import { useClientsStore } from '@/stores/clients'
import { useProjectsStore } from '@/stores/projects'
import { useQuotesStore } from '@/stores/quotes'
import { useStockStore } from '@/stores/stock'
import { homeSearch, quickActions, todayIntervention, trendPercent, upcomingTasks, whenLabel, type QuickAction } from '@/utils/home'
import { hours, nextDays, sortForDay, taskColor } from '@/utils/tasks'
import { scannerSupported } from '@/utils/stock'
import BarcodeScanner from '@/components/BarcodeScanner.vue'
import { formatMoney, imagePaddingStyle } from '@dash4/shared'
import { useAuthStore } from '@/stores/auth'
import { useSyncStore } from '@/stores/sync'
import { useInvoicesStore } from '@/stores/invoices'
import { useFleetStore } from '@/stores/fleet'
import { useToolsStore } from '@/stores/tools'
import { useTasksStore } from '@/stores/tasks'
import { useNotificationsStore } from '@/stores/notifications'
import { useDashboardStore } from '@/stores/dashboard'
import { homeTiles } from '@/utils/dashboard'
import { notificationRoute } from '@/utils/notifications'
import type { AppNotification } from '@dash4/shared'
import { isOnDay, isoDay } from '@/utils/tasks'
import { vMasonry } from '@/directives/masonry'
import PullToRefresh from '@/components/PullToRefresh.vue'


const auth = useAuthStore()
const sync = useSyncStore()
const invoices = useInvoicesStore()
const fleet = useFleetStore()
const tools = useToolsStore()
const tasks = useTasksStore()
const notifications = useNotificationsStore()
const dashboard = useDashboardStore()
const tiles = computed(() => homeTiles(dashboard.widgets))
const ionRouter = useIonRouter()

async function openNotification(n: AppNotification): Promise<void> {
  await notifications.markRead(n.id)
  const target = notificationRoute(n)
  if (target) ionRouter.push(target)
}
const isTech = computed(() => auth.user?.account_type.value === 'technician')
const todayIso = isoDay(new Date())

// --- Chiffres clés : CA, projets, devis, demandes (gestionnaire) ; mes tâches (technicien) -------
interface Stat {
  key: string
  label: string
  value: string | number
  icon: string
  route: { name: string; query?: Record<string, string> }
  hint?: string
  hintTone?: 'up' | 'down' | 'late'
  badge?: number
}
const stats = computed<Stat[]>(() => {
  const w = dashboard.widgets
  const list: Stat[] = []
  const mineTasks: Stat | null = tasks.allowed() ? { key: 'tasks', label: 'Mes tâches', value: tasks.openMineCount, icon: checkboxOutline, route: { name: 'tasks' }, hint: 'en cours' } : null
  if (isTech.value) {
    if (mineTasks) list.push(mineTasks, { key: 'today', label: 'À réaliser', value: todayCount.value, icon: todayOutline, route: { name: 'tasks' }, hint: "aujourd'hui" })
    return list
  }
  if (w.revenue && auth.can('prices.view')) {
    const trend = trendPercent(w.revenue.this_month, w.revenue.last_month)
    list.push({
      key: 'revenue',
      label: 'CA (mois)',
      value: formatMoney(w.revenue.this_month),
      icon: statsChartOutline,
      route: { name: 'invoices' },
      hint: trend === null ? undefined : `${trend > 0 ? '+' : ''}${trend} %`,
      hintTone: trend !== null && trend < 0 ? 'down' : 'up',
    })
  }
  if (projects.allowed()) list.push({ key: 'projects', label: 'Projets actifs', value: projects.active.length, icon: briefcaseOutline, route: { name: 'projects' } })
  if (w.quotes) list.push({ key: 'quotes', label: 'Devis en cours', value: w.quotes.sent, icon: documentTextOutline, route: { name: 'projects' }, hint: w.quotes.drafts ? `${w.quotes.drafts} brouillon(s)` : undefined })
  if (w.client_requests) list.push({ key: 'requests', label: 'Demandes', value: w.client_requests.open, icon: chatbubblesOutline, route: { name: 'client-requests' }, badge: w.client_requests.late || undefined })
  if (list.length < 4 && mineTasks) list.push(mineTasks)
  return list.slice(0, 4)
})
const intervention = computed(() => (tasks.allowed() ? todayIntervention(tasks.mine, todayIso) : null))
const upcoming = computed(() => upcomingTasks(tasks.mine, intervention.value?.id ?? null, 3))
const runningSites = computed(() => (dashboard.widgets.sites?.items ?? []).filter((p) => p.progress < 100).slice(0, 3))

const todayCount = computed(() => tasks.mine.filter((t) => isOnDay(t, isoDay(new Date()))).length)

// --- Recherche dans tout ce qui est sur le téléphone (marche hors ligne) ------------------------
const clients = useClientsStore()
const projects = useProjectsStore()
const quotes = useQuotesStore()
const stock = useStockStore()

const query = ref('')
const results = computed(() =>
  homeSearch(query.value, {
    clients: clients.clients,
    contacts: clients.contacts,
    projects: projects.items,
    quotes: quotes.items,
    articles: stock.items,
    tasks: tasks.all,
  }),
)
const searching = computed(() => query.value.trim().length >= 2)
const greeting = new Date().getHours() < 18 ? 'Bonjour' : 'Bonsoir'
const today = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })

// --- Actions rapides de terrain ----------------------------------------------------------------
const actions = computed(() =>
  auth.user ? quickActions(auth.user.account_type.value, auth.canAny).filter((a) => a.route !== 'scan' || scannerSupported()) : [],
)
const scanOpen = ref(false)
function runAction(a: QuickAction): void {
  if (a.route === 'scan') scanOpen.value = true
  else ionRouter.push(a.route)
}
async function onCode(code: string): Promise<void> {
  // Étiquette QR d'un outil
  const tool = tools.allowed() ? tools.byScan(code) : null
  if (tool) {
    ionRouter.push({ name: 'tool', params: { id: tool.id } })
    return
  }
  const article = stock.byCode(code)
  if (article) {
    ionRouter.push({ name: 'stock-article', params: { id: article.id } })
    return
  }
  query.value = code
  const toast = await toastController.create({ message: `Aucun article avec le code ${code}.`, duration: 2500, position: 'top' })
  await toast.present()
}

// --- Planning : mes tâches (ou toute l'équipe) sur les 7 prochains jours --------------------
const days = computed(() => nextDays(new Date(), 7))
const day = ref(isoDay(new Date()))
const scope = ref<'mine' | 'all'>('mine')
const canSeeAll = computed(() => auth.can('tasks.view'))
const planned = computed(() => sortForDay((scope.value === 'all' ? tasks.all : tasks.mine).filter((t) => isOnDay(t, day.value))))
const countOn = (d: string) => (scope.value === 'all' ? tasks.all : tasks.mine).filter((t) => isOnDay(t, d)).length
function dayLabel(d: string): { name: string; num: string } {
  const date = new Date(`${d}T00:00:00`)
  const name = d === isoDay(new Date()) ? 'Auj.' : date.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')
  return { name, num: String(date.getDate()) }
}

onMounted(() => {
  for (const store of [clients, projects, quotes, stock]) void store.load().then(() => store.refresh()).catch(() => undefined)
  void invoices.load().then(() => invoices.refresh()).catch(() => undefined)
  void fleet.load().then(() => fleet.refresh()).catch(() => undefined)
  void tools.load().then(() => tools.refresh()).catch(() => undefined)
  void tasks.load().then(() => tasks.refresh()).catch(() => undefined)
  void notifications.refresh()
  void dashboard.load().then(() => dashboard.refresh())
})

async function refreshPage(): Promise<void> {
  await Promise.all([auth.refresh(), sync.flush(), clients.refresh().catch(() => undefined), projects.refresh().catch(() => undefined), quotes.refresh().catch(() => undefined), stock.refresh().catch(() => undefined), invoices.refresh().catch(() => undefined), fleet.refresh().catch(() => undefined), tools.refresh().catch(() => undefined), tasks.refresh().catch(() => undefined), notifications.refresh(), dashboard.refresh()])
}
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonTitle>Accueil</IonTitle>
        <IonButtons slot="end">
          <IonButton :router-link="{ name: 'notifications' }" :aria-label="`Notifications${notifications.unread.length ? ` : ${notifications.unread.length} non lue(s)` : ''}`" class="bell">
            <IonIcon slot="icon-only" :icon="notificationsOutline" aria-hidden="true" />
            <span v-if="notifications.unread.length" class="bell-count">{{ notifications.unread.length }}</span>
          </IonButton>
        </IonButtons>
      </IonToolbar>
      <IonToolbar>
        <IonSearchbar
          v-model="query"
          placeholder="Client, projet, devis, article…"
          :debounce="150"
          show-clear-button="focus"
          aria-label="Rechercher dans Dash4"
        />
      </IonToolbar>
    </IonHeader>

    <IonContent class="ion-padding">
      <PullToRefresh :refresh="refreshPage" />

      <!-- Résultats de recherche (données gardées sur le téléphone) -->
      <template v-if="searching">
        <IonCard v-for="g in results" :key="g.key">
          <IonCardHeader><IonCardTitle class="small-title">{{ g.label }}<IonNote v-if="g.total > g.hits.length"> · {{ g.total }} résultats</IonNote></IonCardTitle></IonCardHeader>
          <IonCardContent class="flush">
            <IonItem v-for="h in g.hits" :key="h.key" button lines="full" @click="ionRouter.push(h.route)">
              <IonThumbnail v-if="h.image !== undefined" slot="start" class="hit-thumb">
                <img v-if="h.image" :src="h.image" :style="imagePaddingStyle(h.imagePadding)" alt="" loading="lazy" />
                <IonIcon v-else :icon="cubeOutline" aria-hidden="true" />
              </IonThumbnail>
              <IonLabel class="ion-text-wrap"><h3>{{ h.title }}</h3><p v-if="h.subtitle">{{ h.subtitle }}</p></IonLabel>
            </IonItem>
            <IonItem v-if="g.total > g.hits.length && g.key !== 'contacts'" button lines="none" detail @click="ionRouter.push({ name: g.key === 'articles' ? 'stock' : g.key === 'quotes' ? 'projects' : g.key })">
              <IonLabel color="primary">Voir la liste</IonLabel>
            </IonItem>
          </IonCardContent>
        </IonCard>
        <p v-if="!results.length" class="ion-text-center ion-padding">
          <IonText color="medium">Rien trouvé sur le téléphone pour « {{ query.trim() }} ». Tirez vers le bas pour mettre les données à jour.</IonText>
        </p>
      </template>

      <template v-else>
      <!-- Bandeau d'accueil TYTO : salutation et illustration selon le profil -->
      <section class="hero" :class="{ tech: isTech }">
        <div class="hero-text">
          <h2>{{ greeting }} {{ auth.user?.firstname }} <span aria-hidden="true">👋</span></h2>
          <p>{{ isTech ? 'Espace technicien' : 'Espace gestionnaire' }} · {{ today }}</p>
        </div>
        <img :src="isTech ? siteArt : teamArt" alt="" class="hero-art" loading="lazy" />
      </section>

      <!-- Chiffres clés du profil -->
      <div v-if="stats.length" class="stats">
        <button v-for="(st, i) in stats" :key="st.key" type="button" class="stat" :class="{ main: isTech && i === 0 }" @click="ionRouter.push(st.route)">
          <IonIcon :icon="st.icon" aria-hidden="true" />
          <span class="stat-label">{{ st.label }}</span>
          <b class="stat-value" :class="{ long: String(st.value).length > 8 }">{{ st.value }}</b>
          <small v-if="st.hint" class="stat-hint" :class="st.hintTone">{{ st.hint }}</small>
          <span v-if="st.badge" class="stat-badge">{{ st.badge }}</span>
        </button>
      </div>

      <!-- Intervention du jour -->
      <button v-if="intervention" type="button" class="today" @click="ionRouter.push({ name: 'task', params: { id: intervention.id } })">
        <div class="today-text">
          <span class="today-kicker">Intervention du jour</span>
          <b>{{ intervention.title }}</b>
          <span v-if="intervention.project || intervention.client"><IonIcon :icon="locationOutline" aria-hidden="true" /> {{ [intervention.project?.name, intervention.project?.address ?? intervention.client?.address].filter(Boolean).join(' – ') || intervention.client?.name }}</span>
          <span v-if="hours(intervention, todayIso)"><IonIcon :icon="timeOutline" aria-hidden="true" /> {{ hours(intervention, todayIso) }}</span>
        </div>
        <span class="today-go" aria-hidden="true"><IonIcon :icon="play" aria-hidden="true" /></span>
      </button>

      <!-- Actions rapides de terrain -->
      <div v-if="actions.length" class="actions">
        <button v-for="a in actions" :key="a.key" type="button" class="action" @click="runAction(a)">
          <IonIcon :icon="a.icon" aria-hidden="true" />
          <span>{{ a.label }}</span>
        </button>
      </div>

      <!-- Cartes en masonry : une colonne sur téléphone, plusieurs sur tablette ou écran large -->
      <div v-masonry class="cards">
      <!-- Projets en cours (avancement des chantiers) -->
      <section v-if="!isTech && runningSites.length" class="block">
        <div class="block-head">
          <h3>Projets en cours</h3>
          <IonButton fill="clear" size="small" :router-link="{ name: 'projects' }">Tout voir</IonButton>
        </div>
        <button v-for="p in runningSites" :key="p.id" type="button" class="row" @click="ionRouter.push({ name: 'project', params: { id: p.id } })">
          <IonIcon :icon="briefcaseOutline" class="row-icon" aria-hidden="true" />
          <span class="row-main">
            <span class="row-title">{{ p.name }}</span>
            <span v-if="projects.find(p.id)?.parent" class="row-sub">sous-projet de {{ projects.find(p.id)!.parent!.name }}</span>
            <span class="bar"><span :style="{ width: `${p.progress}%` }" /></span>
          </span>
          <b class="row-pct">{{ p.progress }} %</b>
          <IonIcon :icon="chevronForward" class="row-chev" aria-hidden="true" />
        </button>
      </section>

      <!-- Tâches à venir -->
      <section v-if="tasks.allowed() && upcoming.length" class="block">
        <div class="block-head">
          <h3>Tâches à venir</h3>
          <IonButton fill="clear" size="small" :router-link="{ name: 'tasks' }">Tout voir</IonButton>
        </div>
        <button v-for="t in upcoming" :key="t.id" type="button" class="row" @click="ionRouter.push({ name: 'task', params: { id: t.id } })">
          <span class="row-dot" :class="{ late: whenLabel(t, todayIso) === 'En retard', high: t.priority.value === 'high' }" aria-hidden="true" />
          <span class="row-main">
            <span class="row-title">{{ t.title }}</span>
            <span class="row-sub">
              {{ whenLabel(t, todayIso) }}<template v-if="t.priority.value === 'high'"> · <span class="high-text">Priorité haute</span></template><template v-if="t.project"> · {{ t.project.name }}</template>
            </span>
          </span>
          <IonIcon :icon="chevronForward" class="row-chev" aria-hidden="true" />
        </button>
      </section>

      <!-- Planning de la semaine -->
      <IonCard v-if="tasks.allowed()">
        <IonCardHeader class="planning-head">
          <IonCardTitle>Planning</IonCardTitle>
          <IonSegment v-if="canSeeAll" :value="scope" class="scope" @ion-change="(e) => (scope = e.detail.value as 'mine' | 'all')">
            <IonSegmentButton value="mine"><IonLabel>Moi</IonLabel></IonSegmentButton>
            <IonSegmentButton value="all"><IonLabel>Équipe</IonLabel></IonSegmentButton>
          </IonSegment>
        </IonCardHeader>
        <IonCardContent class="flush">
          <div class="days">
            <button v-for="d in days" :key="d" type="button" class="day" :class="{ active: d === day }" @click="day = d">
              <span class="day-name">{{ dayLabel(d).name }}</span>
              <span class="day-num">{{ dayLabel(d).num }}</span>
              <span class="day-dot" :class="{ on: countOn(d) > 0 }">{{ countOn(d) || '' }}</span>
            </button>
          </div>
          <IonItem v-for="t in planned" :key="t.id" button lines="full" :router-link="{ name: 'task', params: { id: t.id } }">
            <span slot="start" class="status-bar" :style="{ background: `var(--ion-color-${taskColor(t.status.value)})` }" />
            <IonLabel class="ion-text-wrap">
              <h3>{{ t.title }}</h3>
              <p>{{ [hours(t, day), t.project?.name].filter(Boolean).join(' · ') }}</p>
              <p v-if="scope === 'all' && t.assignees?.length">{{ t.assignees.map((a) => a.full_name).join(', ') }}</p>
            </IonLabel>
            <IonNote slot="end">{{ t.status.label }}</IonNote>
          </IonItem>
          <p v-if="!planned.length" class="ion-padding-horizontal ion-padding-bottom">
            <IonText color="medium">Rien de prévu ce jour-là.</IonText>
          </p>
          <IonItem button lines="none" detail :router-link="{ name: 'tasks' }">
            <IonLabel color="primary">Toutes mes tâches · {{ tasks.openMineCount }} à faire</IonLabel>
          </IonItem>
        </IonCardContent>
      </IonCard>

      <IonCard v-if="notifications.unread.length">
        <IonCardHeader class="notif-head">
          <IonCardTitle>Notifications ({{ notifications.unread.length }})</IonCardTitle>
          <IonButton fill="clear" size="small" :router-link="{ name: 'notifications' }">Tout voir</IonButton>
        </IonCardHeader>
        <IonCardContent class="notifications">
          <IonItem v-for="n in notifications.unread.slice(0, 8)" :key="n.id" button lines="full" @click="openNotification(n)">
            <IonLabel class="ion-text-wrap"><h3>{{ n.title }}</h3><p>{{ n.body }}</p></IonLabel>
          </IonItem>
        </IonCardContent>
      </IonCard>

      <IonCard v-if="tiles.length">
        <IonCardHeader><IonCardTitle>En bref</IonCardTitle></IonCardHeader>
        <IonCardContent>
          <IonItem v-for="t in tiles" :key="t.label" button lines="none" :detail="true" @click="ionRouter.push(t.route)">
            <IonLabel>{{ t.label }}</IonLabel>
            <IonNote slot="end" :color="t.tone">{{ t.value }}</IonNote>
          </IonItem>
        </IonCardContent>
      </IonCard>

      <IonCard v-if="fleet.allowed() && fleet.visible.length" button :router-link="{ name: 'vehicles' }">
        <IonCardHeader>
          <IonCardTitle>{{ fleet.visible.length === 1 ? 'Mon véhicule' : 'Véhicules' }}</IonCardTitle>
        </IonCardHeader>
        <IonCardContent>
          <IonItem lines="none">
            <IonLabel>{{ fleet.visible.length === 1 ? fleet.visible[0]!.name : `${fleet.visible.length} véhicules` }}</IonLabel>
            <IonNote slot="end" :color="fleet.alertsCount ? 'warning' : undefined">{{ fleet.alertsCount ? `${fleet.alertsCount} à surveiller` : 'Rien à signaler' }}</IonNote>
          </IonItem>
        </IonCardContent>
      </IonCard>

      <IonCard v-if="tools.allowed() && (auth.can('tools.view') ? tools.visible.length : tools.mine.length)" button :router-link="{ name: 'tools' }">
        <IonCardHeader>
          <IonCardTitle>Outillage</IonCardTitle>
        </IonCardHeader>
        <IonCardContent>
          <IonItem lines="none">
            <IonLabel>{{ auth.can('tools.view') ? `${tools.visible.filter((t) => t.current_loan).length} outil(s) prêté(s)` : `${tools.mine.length} outil(s) chez moi` }}</IonLabel>
            <IonNote slot="end" :color="tools.lateCount ? 'danger' : undefined">{{ tools.lateCount ? `${tools.lateCount} en retard` : 'Rien à signaler' }}</IonNote>
          </IonItem>
        </IonCardContent>
      </IonCard>

      <IonCard v-if="invoices.allowed()" button :router-link="{ name: 'invoices' }">
        <IonCardHeader>
          <IonCardTitle>Factures</IonCardTitle>
        </IonCardHeader>
        <IonCardContent>
          <IonItem lines="none">
            <IonLabel>À encaisser</IonLabel>
            <IonNote slot="end">{{ formatMoney(invoices.summary.toCollect) }}</IonNote>
          </IonItem>
          <IonItem lines="none">
            <IonLabel>En retard</IonLabel>
            <IonNote slot="end" :color="invoices.summary.overdueCount ? 'danger' : undefined">
              {{ formatMoney(invoices.summary.overdueAmount) }} ({{ invoices.summary.overdueCount }})
            </IonNote>
          </IonItem>
        </IonCardContent>
      </IonCard>

      </div>

      </template>

      <BarcodeScanner v-model:open="scanOpen" @code="onCode" />

      <p v-if="!searching && dashboard.updatedAt && !sync.online" class="ion-text-center">
        <IonNote>Chiffres du {{ new Date(dashboard.updatedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) }} (hors ligne)</IonNote>
      </p>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.hit-thumb {
  --size: 40px;
  --border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #fff;
  color: var(--ion-color-medium);
}
.hit-thumb img {
  object-fit: contain;
}
.notif-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.bell {
  position: relative;
}
.bell-count {
  position: absolute;
  top: 2px;
  right: 0;
  min-width: 1.1rem;
  padding: 0 0.3rem;
  border-radius: 999px;
  background: var(--tyto-gold);
  color: var(--tyto-gold-contrast);
  font-size: 0.75rem;
  font-weight: 800;
  line-height: 1.1rem;
}
.hero {
  display: flex;
  align-items: stretch;
  min-height: 140px;
  margin: 0 0 0.75rem;
  border-radius: 20px;
  overflow: hidden;
  background: var(--ion-card-background, #fff);
  border: 1px solid var(--tyto-border, rgba(0, 0, 0, 0.06));
}
.hero-text {
  flex: 1;
  min-width: 0;
  padding: 1rem 0 1rem 1rem;
}
.hero h2 {
  margin: 0;
  font-size: 1.3rem;
  line-height: 1.2;
  font-weight: 800;
}
.hero p {
  margin: 0.3rem 0 0;
  font-size: 0.78rem;
  color: var(--ion-color-medium);
}
.hero p::first-letter {
  text-transform: uppercase;
}
.hero-art {
  width: 55%;
  object-fit: cover;
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 30%);
  mask-image: linear-gradient(90deg, transparent, #000 30%);
}
:root.ion-palette-dark .hero-art {
  filter: brightness(0.85);
}
.stats {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}
.stat {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.15rem;
  padding: 0.75rem 0.85rem;
  border: 1px solid var(--tyto-border, rgba(0, 0, 0, 0.06));
  border-radius: 16px;
  background: var(--ion-card-background, #fff);
  color: var(--ion-text-color);
  font-family: inherit;
  text-align: left;
}
.stat ion-icon {
  font-size: 22px;
  color: var(--ion-color-primary);
}
.stat-label {
  font-size: 0.78rem;
  color: var(--ion-color-medium);
}
.stat-value {
  font-size: 1.35rem;
  font-weight: 800;
  line-height: 1.1;
}
.stat-value.long {
  font-size: 1.05rem;
  padding-top: 0.2rem;
}
.stat-hint {
  font-size: 0.75rem;
  color: var(--ion-color-medium);
}
.stat-hint.up {
  color: var(--ion-color-success);
  font-weight: 700;
}
.stat-hint.down {
  color: var(--ion-color-danger);
  font-weight: 700;
}
.stat-badge {
  position: absolute;
  top: 0.55rem;
  right: 0.6rem;
  min-width: 1.3rem;
  padding: 0 0.35rem;
  border-radius: 999px;
  background: var(--ion-color-danger);
  color: #fff;
  font-size: 0.75rem;
  font-weight: 800;
  line-height: 1.3rem;
  text-align: center;
}
.stat.main {
  background: var(--stat-main-bg, #146a3f);
  border-color: var(--stat-main-bg, #146a3f);
  color: #ffffff;
}
.stat.main ion-icon,
.stat.main .stat-label,
.stat.main .stat-hint {
  color: #ffffff;
}
.stat:active,
.row:active,
.today:active {
  filter: brightness(0.95);
}
.today {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  margin-bottom: 0.75rem;
  padding: 0.85rem 1rem;
  border: 1px solid var(--tyto-border, rgba(0, 0, 0, 0.06));
  border-radius: 16px;
  background: var(--ion-card-background, #fff);
  color: var(--ion-text-color);
  font-family: inherit;
  text-align: left;
}
.today-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  font-size: 0.82rem;
}
.today-text b {
  font-size: 0.98rem;
}
.today-text ion-icon {
  color: var(--ion-color-primary);
  vertical-align: -2px;
}
.today-kicker {
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ion-color-primary);
}
.today-go {
  display: grid;
  place-items: center;
  width: 2.6rem;
  height: 2.6rem;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--ion-color-primary);
  color: var(--ion-color-primary-contrast);
  font-size: 1.2rem;
}
.actions {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.5rem;
  margin: 0 0 0.75rem;
}
.action {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-height: 72px;
  padding: 0.6rem 0.25rem;
  border: 1px solid var(--tyto-border, rgba(0, 0, 0, 0.06));
  border-radius: 14px;
  background: var(--ion-card-background, #fff);
  color: var(--ion-text-color);
  font-family: inherit;
  font-size: 0.76rem;
  font-weight: 600;
  line-height: 1.15;
}
.action ion-icon {
  font-size: 24px;
  color: var(--ion-color-primary);
}
.action:active {
  filter: brightness(0.94);
}
.block {
  margin: 0 0 0.75rem;
  padding: 0.35rem 0.85rem 0.4rem;
  border: 1px solid var(--tyto-border, rgba(0, 0, 0, 0.06));
  border-radius: 16px;
  background: var(--ion-card-background, #fff);
}
.block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.block-head h3 {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
}
.row {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  width: 100%;
  padding: 0.6rem 0;
  border: none;
  border-top: 1px solid var(--tyto-border, rgba(0, 0, 0, 0.06));
  background: none;
  color: var(--ion-text-color);
  font-family: inherit;
  text-align: left;
}
.row-icon {
  font-size: 20px;
  color: var(--ion-color-primary);
}
.row-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}
.row-title {
  font-size: 0.88rem;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.row-sub {
  font-size: 0.76rem;
  color: var(--ion-color-medium);
}
.high-text {
  color: var(--ion-color-danger);
  font-weight: 600;
}
.bar {
  display: block;
  height: 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ion-color-primary) 14%, transparent);
  overflow: hidden;
}
.bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--ion-color-primary);
}
.row-pct {
  font-size: 0.82rem;
  color: var(--ion-color-primary);
}
.row-chev {
  color: var(--ion-color-medium);
}
.row-dot {
  width: 0.9rem;
  height: 0.9rem;
  flex-shrink: 0;
  border: 2px solid var(--ion-color-primary);
  border-radius: 50%;
}
.row-dot.late,
.row-dot.high {
  border-color: var(--ion-color-danger);
}
.small-title {
  font-size: 1rem;
}
.flush {
  padding: 0 !important;
}
.planning-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.scope {
  width: 10.5rem;
}
.days {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 0.25rem;
  padding: 0 0.5rem 0.5rem;
}
.day {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.125rem;
  padding: 0.375rem 0;
  border: none;
  border-radius: 10px;
  background: transparent;
  color: var(--ion-text-color);
  font-family: inherit;
}
.day.active {
  background: var(--ion-color-primary);
  color: var(--ion-color-primary-contrast);
}
.day-name {
  font-size: 0.75rem;
  text-transform: capitalize;
  opacity: 0.8;
}
.day-num {
  font-size: 1rem;
  font-weight: 700;
}
.day-dot {
  min-width: 1.1rem;
  height: 1.1rem;
  font-size: 0.75rem;
  line-height: 1.1rem;
  border-radius: 999px;
}
.day-dot.on {
  background: var(--ion-color-warning);
  color: #111;
}
.day.active .day-dot.on {
  background: var(--ion-color-primary-contrast);
  color: var(--ion-color-primary);
}
.status-bar {
  width: 4px;
  align-self: stretch;
  border-radius: 2px;
  margin-right: 0.5rem;
}
/* Cartes plus bas (planning, notifications, en bref…) alignées sur le style des blocs */
ion-card {
  margin: 0 0 0.75rem;
  border: 1px solid var(--tyto-border, rgba(0, 0, 0, 0.06));
  border-radius: 16px;
  box-shadow: none;
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
  gap: 0.75rem;
  grid-auto-rows: 4px;
  align-items: start;
}
.cards > * {
  align-self: start;
  margin: 0;
}
ion-card-title {
  font-size: 1rem;
  font-weight: 700;
}
</style>
