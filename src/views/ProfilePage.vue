<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import {
  IonAvatar,
  IonButton,
  IonInput,
  IonInputPasswordToggle,
  IonSelect,
  IonSelectOption,
  IonToggle,
  IonChip,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonPage,
  IonTitle,
  IonToolbar,
  alertController,
  toastController,
  useIonRouter,
} from '@ionic/vue'
import { ApiError, FLATICON_URL, NOTIFICATION_CATEGORIES, planIconCredits } from '@dash4/shared'
import type { Cv, NotificationCategory } from '@dash4/shared'
import { applyLightStyle, resolveChoice, storedLightStyle, THEME_CHOICES, themeChoice, type ThemeChoice } from '@/utils/theme'
import { api } from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'
import { useSyncStore } from '@/stores/sync'
import { usePlanIconsStore } from '@/stores/planIcons'
import { useAppUpdateStore } from '@/stores/appUpdate'
import { profileChanges } from '@/utils/profile'
import ProximitySettings from '@/components/ProximitySettings.vue'
import OfflineSettings from '@/components/OfflineSettings.vue'
import PullToRefresh from '@/components/PullToRefresh.vue'

const auth = useAuthStore()
const sync = useSyncStore()
const profile = useProfileStore()
const appUpdate = useAppUpdateStore()
const ionRouter = useIonRouter()

const editing = ref(false)
const form = reactive({ firstname: '', lastname: '', phone: '' as string | null, job_title: '' as string | null })
const avatarInput = ref<HTMLInputElement | null>(null)
const pwd = reactive({ current_password: '', password: '', password_confirmation: '' })
const pwdOpen = ref(false)
const pwdSaving = ref(false)
const avatar = computed(() => profile.pendingAvatar ?? auth.user?.avatar_url ?? null)

/** « Tirer pour actualiser » : recharge les données de l'écran depuis le serveur. */
async function refreshPage(): Promise<void> {
  await profile.refresh()
}

/** Crédits des icônes sous licence (Flaticon) : lus sur la bibliothèque des icônes des plans gardée sur le téléphone. */
const planIcons = usePlanIconsStore()
const iconCredits = computed(() => planIconCredits(planIcons.icons))
const canSeePlanIcons = computed(() => auth.canAny(['sites.view', 'sites.view.own', 'stock.view']))

onMounted(async () => {
  if (canSeePlanIcons.value) void planIcons.load().catch(() => undefined)
  await profile.load()
  void profile.refresh()
})

async function toast(message: string, color = 'success'): Promise<void> {
  await (await toastController.create({ message, color, duration: 3000 })).present()
}

function startEdit(): void {
  const u = auth.user
  if (!u) return
  Object.assign(form, { firstname: u.firstname, lastname: u.lastname, phone: u.phone ?? '', job_title: u.job_title ?? '' })
  editing.value = true
}

async function saveProfile(): Promise<void> {
  if (!auth.user) return
  if (!form.firstname.trim() || !form.lastname.trim()) return void toast('Le prénom et le nom sont obligatoires.', 'warning')
  await profile.save(profileChanges(auth.user, form))
  editing.value = false
  await toast(sync.online ? 'Profil enregistré.' : 'Profil enregistré, il sera envoyé au retour du réseau.')
}

async function onAvatar(event: Event): Promise<void> {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  await profile.setAvatar(file)
  if (avatarInput.value) avatarInput.value.value = ''
}

async function changePassword(): Promise<void> {
  if (!sync.online) return void toast('Le changement de mot de passe demande le réseau.', 'warning')
  pwdSaving.value = true
  try {
    await toast(await api.profile.changePassword({ ...pwd }))
    Object.assign(pwd, { current_password: '', password: '', password_confirmation: '' })
    pwdOpen.value = false
  } catch (e) {
    await toast(e instanceof ApiError ? (Object.values(e.errors)[0]?.[0] ?? e.message) : (e as Error).message, 'danger')
  } finally {
    pwdSaving.value = false
  }
}

// Préférences : enregistrées sur le téléphone, envoyées par la file d'attente
// Thème : Mineral ou Paper (style clair gardé sur le téléphone), Sombre, ou comme l'appareil
const lightStyle = ref(storedLightStyle())
const currentTheme = computed(() => themeChoice(auth.user?.preferences?.theme ?? 'system', lightStyle.value))
async function setTheme(choice: ThemeChoice): Promise<void> {
  const { theme, style } = resolveChoice(choice, lightStyle.value)
  lightStyle.value = style
  applyLightStyle(style)
  await profile.save({ preferences: { theme } })
}
async function setNotification(category: NotificationCategory, on: boolean): Promise<void> {
  await profile.save({ preferences: { notifications: { [category]: on } } })
}

async function openCv(cv: Cv): Promise<void> {
  if (!sync.online) return void toast('Le PDF du CV demande le réseau.', 'warning')
  const url = URL.createObjectURL(await api.cvs.pdf(cv.id))
  window.open(url, '_blank')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

const lastSyncLabel = computed(() =>
  sync.lastSync
    ? new Date(sync.lastSync).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
    : 'Pas encore',
)

async function logout(): Promise<void> {
  if (sync.pendingCount > 0) {
    const alert = await alertController.create({
      header: 'Actions non envoyées',
      message: `${sync.pendingCount} action(s) n'ont pas encore été envoyées et seront perdues si vous vous déconnectez.`,
      buttons: [
        { text: 'Annuler', role: 'cancel' },
        { text: 'Se déconnecter quand même', role: 'destructive' },
      ],
    })
    await alert.present()
    if ((await alert.onDidDismiss()).role !== 'destructive') return
  }

  await auth.logout()
  ionRouter.replace({ name: 'login' })
}
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonTitle>Profil</IonTitle>
      </IonToolbar>
    </IonHeader>

    <IonContent>
      <PullToRefresh :refresh="refreshPage" />
      <IonList v-if="auth.user && !editing" inset>
        <IonItem>
          <IonAvatar slot="start" @click="avatarInput?.click()">
            <img v-if="avatar" :src="avatar" alt="" />
            <div v-else class="initials">{{ auth.user.firstname.charAt(0) }}{{ auth.user.lastname.charAt(0) }}</div>
          </IonAvatar>
          <input ref="avatarInput" type="file" accept="image/*" hidden @change="onAvatar" />
          <IonLabel>
            <h2>{{ auth.user.full_name }}</h2>
            <p>{{ auth.user.email }}</p>
            <p v-if="auth.user.phone">{{ auth.user.phone }}</p>
            <p v-if="auth.user.job_title">{{ auth.user.job_title }}</p>
            <p v-if="profile.pendingAvatar"><IonNote color="warning">Photo en attente d'envoi</IonNote></p>
          </IonLabel>
          <IonButton slot="end" fill="clear" @click="startEdit">Modifier</IonButton>
        </IonItem>
        <IonItem>
          <IonLabel>Type de compte</IonLabel>
          <IonNote slot="end">{{ auth.user.account_type.label }}</IonNote>
        </IonItem>
        <IonItem>
          <IonLabel>Profils</IonLabel>
          <div slot="end">
            <IonChip v-for="role in auth.user.roles" :key="role.name">{{ role.label }}</IonChip>
          </div>
        </IonItem>
      </IonList>

      <IonList v-if="editing" inset>
        <IonListHeader><IonLabel>Mon profil</IonLabel></IonListHeader>
        <IonItem><IonInput v-model="form.firstname" label="Prénom" label-placement="stacked" /></IonItem>
        <IonItem><IonInput v-model="form.lastname" label="Nom" label-placement="stacked" /></IonItem>
        <IonItem><IonInput v-model="form.phone" label="Téléphone" label-placement="stacked" type="tel" /></IonItem>
        <IonItem><IonInput v-model="form.job_title" label="Fonction" label-placement="stacked" /></IonItem>
        <div class="ion-padding row">
          <IonButton fill="clear" @click="editing = false">Annuler</IonButton>
          <IonButton @click="saveProfile">Enregistrer</IonButton>
        </div>
      </IonList>

      <IonList inset>
        <IonListHeader><IonLabel>Mes CV</IonLabel></IonListHeader>
        <IonItem v-for="cv in profile.cvs" :key="cv.id" button :detail="false" @click="openCv(cv)">
          <IonLabel>
            <h3>{{ cv.name }}</h3>
            <p>{{ cv.title || cv.fullname }}</p>
          </IonLabel>
          <IonNote slot="end">PDF</IonNote>
        </IonItem>
        <IonItem v-if="!profile.cvs.length">
          <IonLabel class="ion-text-wrap"><p>Aucun CV. Créez et modifiez vos CV depuis l'application web (Mon profil).</p></IonLabel>
        </IonItem>
      </IonList>

      <IonList v-if="auth.user?.preferences" inset>
        <IonListHeader><IonLabel>Préférences</IonLabel></IonListHeader>
        <IonItem>
          <IonSelect :value="currentTheme" label="Thème" interface="popover" @ion-change="setTheme($event.detail.value)">
            <IonSelectOption v-for="t in THEME_CHOICES" :key="t.value" :value="t.value">{{ t.label }}</IonSelectOption>
          </IonSelect>
        </IonItem>
        <IonItem v-for="c in NOTIFICATION_CATEGORIES" :key="c.value">
          <IonToggle :checked="auth.user.preferences.notifications[c.value]" @ion-change="setNotification(c.value, $event.detail.checked)">
            <span class="ion-text-wrap">{{ c.label }}</span>
          </IonToggle>
        </IonItem>
        <IonItem lines="none"><IonNote>Les alertes de sécurité restent toujours actives.</IonNote></IonItem>
      </IonList>

      <OfflineSettings />

      <ProximitySettings />

      <IonList inset>
        <IonItem button :detail="!pwdOpen" @click="pwdOpen = !pwdOpen">
          <IonLabel>Changer le mot de passe</IonLabel>
        </IonItem>
        <template v-if="pwdOpen">
          <IonItem>
            <IonInput v-model="pwd.current_password" type="password" label="Mot de passe actuel" label-placement="stacked" autocomplete="current-password">
              <IonInputPasswordToggle slot="end" />
            </IonInput>
          </IonItem>
          <IonItem>
            <IonInput v-model="pwd.password" type="password" label="Nouveau mot de passe" label-placement="stacked" autocomplete="new-password" helper-text="10 caractères, lettres et chiffres">
              <IonInputPasswordToggle slot="end" />
            </IonInput>
          </IonItem>
          <IonItem>
            <IonInput v-model="pwd.password_confirmation" type="password" label="Confirmation" label-placement="stacked" autocomplete="new-password" />
          </IonItem>
          <div class="ion-padding">
            <IonButton expand="block" :disabled="pwdSaving || !sync.online" @click="changePassword">Changer le mot de passe</IonButton>
            <IonNote v-if="!sync.online" color="warning">Réseau nécessaire.</IonNote>
          </div>
        </template>

<style scoped>
.initials {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  background: var(--ion-color-light);
  font-weight: 600;
}
.row {
  display: flex;
  justify-content: flex-end;
}
</style>
      </IonList>

      <IonList inset>
        <IonListHeader><IonLabel>Application</IonLabel></IonListHeader>
        <IonItem>
          <IonLabel>Version</IonLabel>
          <IonNote slot="end">{{ appUpdate.version }}<template v-if="appUpdate.build"> (build {{ appUpdate.build }})</template></IonNote>
        </IonItem>
        <template v-if="appUpdate.android">
          <IonItem v-if="appUpdate.available && appUpdate.latest" :href="appUpdate.latest.url" target="_blank" detail>
            <IonLabel color="primary">Télécharger la version {{ appUpdate.latest.version }}</IonLabel>
          </IonItem>
          <IonItem button :detail="false" :disabled="appUpdate.checking || !sync.online" @click="appUpdate.check(true)">
            <IonLabel color="primary">{{ appUpdate.checking ? 'Recherche…' : 'Rechercher une mise à jour' }}</IonLabel>
          </IonItem>
          <IonItem v-if="!sync.online || appUpdate.error || (appUpdate.lastCheckedAt && !appUpdate.available)" lines="none">
            <IonNote>
              {{ !sync.online ? 'Réseau nécessaire pour rechercher une mise à jour.' : appUpdate.error ? 'Vérification impossible pour le moment.' : 'Vous avez la dernière version.' }}
            </IonNote>
          </IonItem>
        </template>
        <IonItem v-else lines="none"><IonNote>La version web se met à jour toute seule.</IonNote></IonItem>
      </IonList>

      <IonList inset>
        <IonListHeader>
          <IonLabel>Synchronisation</IonLabel>
        </IonListHeader>
        <IonItem>
          <IonLabel>Réseau</IonLabel>
          <IonNote slot="end" :color="sync.online ? 'success' : 'warning'">
            {{ sync.online ? 'Connecté' : 'Hors ligne' }}
          </IonNote>
        </IonItem>
        <IonItem>
          <IonLabel>Actions en attente</IonLabel>
          <IonNote slot="end">{{ sync.pendingCount }}</IonNote>
        </IonItem>
        <IonItem>
          <IonLabel>Dernier envoi</IonLabel>
          <IonNote slot="end">{{ lastSyncLabel }}</IonNote>
        </IonItem>
        <IonItem v-for="item in sync.failedItems" :key="item.id">
          <IonLabel color="danger">
            <h3>{{ item.label }}</h3>
            <p>{{ item.lastError }}</p>
          </IonLabel>
          <IonButton slot="end" fill="clear" color="danger" @click="sync.discard(item.id)">Supprimer</IonButton>
        </IonItem>
      </IonList>

      <IonList inset>
        <IonListHeader><IonLabel>Crédits</IonLabel></IonListHeader>
        <IonItem :href="FLATICON_URL" target="_blank" rel="noopener noreferrer" detail>
          <IonLabel class="ion-text-wrap">
            <p>Certaines icônes des plans viennent de Flaticon (www.flaticon.com), utilisées avec l'autorisation de leurs auteurs.</p>
          </IonLabel>
        </IonItem>
        <IonItem v-for="c in iconCredits" :key="c.credit">
          <IonLabel class="ion-text-wrap">
            <h3>Icônes conçues par {{ c.credit }} pour Flaticon</h3>
            <p>{{ c.icons.join(', ') }}</p>
          </IonLabel>
        </IonItem>
      </IonList>

      <div class="ion-padding">
        <IonButton expand="block" fill="outline" :disabled="!sync.online || sync.syncing" @click="sync.flush()">
          Envoyer maintenant
        </IonButton>
        <IonButton expand="block" color="danger" fill="clear" @click="logout">Se déconnecter</IonButton>
      </div>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.initials {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  background: var(--ion-color-light);
  font-weight: 600;
}
.row {
  display: flex;
  justify-content: flex-end;
}
</style>
