<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import {
  IonButton,
  IonContent,
  IonInput,
  IonInputPasswordToggle,
  IonList,
  IonNote,
  IonPage,
  IonSpinner,
  alertController,
  toastController,
  useIonRouter,
} from '@ionic/vue'
import logoFull from '@/assets/logo/tyto-full-light.png'
import { ApiError } from '@dash4/shared'
import { api } from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import { useSyncStore } from '@/stores/sync'

const auth = useAuthStore()
const sync = useSyncStore()
const ionRouter = useIonRouter()

const form = reactive({ email: '', password: '' })
const loading = ref(false)
const error = ref<string | null>(null)
/** Actions et photos gardées sur ce téléphone après une session expirée. */
const unsent = ref(0)

onMounted(async () => {
  if (!auth.locked) return
  form.email = auth.locked.email
  unsent.value = await auth.unsent()
})

async function confirmReplace(previous: string, count: number): Promise<boolean> {
  const alert = await alertController.create({
    header: 'Données non envoyées',
    message: `${count} action(s), photo(s) ou brouillon(s) de ${previous} attendent sur ce téléphone. Elles seront perdues si vous continuez avec un autre compte.`,
    buttons: [
      { text: 'Annuler', role: 'cancel' },
      { text: 'Continuer et les effacer', role: 'destructive' },
    ],
  })
  await alert.present()
  return (await alert.onDidDismiss()).role === 'destructive'
}

/** Mot de passe oublié : le lien reçu par e-mail ouvre la page web, valable aussi pour les techniciens. */
async function forgot(): Promise<void> {
  const alert = await alertController.create({
    header: 'Mot de passe oublié',
    message: 'Vous recevrez par e-mail un lien pour choisir un nouveau mot de passe.',
    inputs: [{ name: 'email', type: 'email', placeholder: 'Adresse e-mail', value: form.email }],
    buttons: [{ text: 'Annuler', role: 'cancel' }, { text: 'Recevoir le lien', role: 'confirm' }],
  })
  await alert.present()
  const { role, data } = await alert.onDidDismiss()
  const email = (data?.values?.email as string | undefined)?.trim()
  if (role !== 'confirm' || !email) return
  let message: string
  try {
    message = await api.auth.forgotPassword(email)
  } catch (e) {
    message = e instanceof ApiError ? (Object.values(e.errors)[0]?.[0] ?? e.message) : 'Impossible pour le moment. Réessayez.'
  }
  await (await toastController.create({ message, duration: 5000 })).present()
}

async function submit(): Promise<void> {
  error.value = null
  loading.value = true
  try {
    await auth.login(form, confirmReplace)
    void sync.flush()
    ionRouter.replace({ name: 'home' })
  } catch (e) {
    error.value = e instanceof ApiError ? (e.fieldError('email') ?? e.message) : e instanceof Error && e.message.startsWith('Connexion annulée') ? e.message : 'Connexion impossible. Réessayez.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <IonPage>
    <IonContent>
      <!-- Bandeau de marque TYTO : logo doré sur le vert foncé de la charte -->
      <div class="brand">
        <img :src="logoFull" alt="TYTO Services" class="brand-logo" />
        <p class="motto">Proximité · Qualité · Confiance</p>
      </div>
      <form class="login ion-padding" @submit.prevent="submit">
        <h1>Connexion à Dash4</h1>
        <p class="muted">L'ERP opérationnel de TYTO Services.</p>

        <IonNote v-if="auth.locked" role="status">
          Votre session a expiré. Reconnectez-vous avec le compte de {{ auth.locked.name }}<template v-if="unsent"> : {{ unsent }} envoi{{ unsent > 1 ? 's' : '' }} en attente sur ce téléphone partiront ensuite</template>.
        </IonNote>
        <IonNote v-if="!sync.online" color="warning">
          Pas de réseau : la première connexion demande une connexion internet.
        </IonNote>
        <IonNote v-if="error" color="danger" role="alert">{{ error }}</IonNote>

        <IonList lines="none">
          <IonInput
            v-model="form.email"
            label="Adresse e-mail"
            label-placement="floating"
            fill="outline"
            type="email"
            inputmode="email"
            autocomplete="username"
            required
          />
          <IonInput
            v-model="form.password"
            class="password"
            label="Mot de passe"
            label-placement="floating"
            fill="outline"
            type="password"
            autocomplete="current-password"
            required
          >
            <IonInputPasswordToggle slot="end" />
          </IonInput>
        </IonList>

        <IonButton type="submit" expand="block" :disabled="loading || !sync.online">
          <IonSpinner v-if="loading" name="crescent" />
          <span v-else>Se connecter</span>
        </IonButton>
        <IonButton fill="clear" expand="block" size="small" :disabled="!sync.online" @click="forgot">Mot de passe oublié ?</IonButton>

      </form>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.brand {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  padding: calc(2rem + env(safe-area-inset-top)) 1rem 1.75rem;
  background:
    radial-gradient(circle at 20% 15%, rgba(201, 162, 39, 0.18), transparent 45%),
    linear-gradient(160deg, #0d3f2a, #0a3222);
  border-radius: 0 0 28px 28px;
}

.brand-logo {
  width: 8.5rem;
  height: 8.5rem;
}

.motto {
  margin: 0;
  color: #e8f3ed;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.2em;
  text-transform: uppercase;
}

.login {
  max-width: 400px;
  margin: 1.5rem auto 0;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

h1 {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 800;
}

p {
  margin: 0;
}

.password {
  margin-top: 1rem;
}
</style>
