<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonInput,
  IonItem,
  IonList,
  IonPage,
  IonSelect,
  IonSelectOption,
  IonText,
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
  toastController,
  useIonRouter,
} from '@ionic/vue'
import { CLIENT_STATUS_LABELS, CLIENT_TYPE_LABELS } from '@dash4/shared'
import ChannelListEditor from '@/components/ChannelListEditor.vue'
import { useClientsStore } from '@/stores/clients'
import { useSyncStore } from '@/stores/sync'
import { buildClientUpdatePayload, clientEditError, clientEditForm, type ClientEditForm } from '@/utils/forms'

const props = defineProps<{ id: string }>()
const store = useClientsStore()
const sync = useSyncStore()
const ionRouter = useIonRouter()

const client = computed(() => store.findClient(Number(props.id)))
const form = ref<ClientEditForm | null>(null)
const error = ref<string | null>(null)
const saving = ref(false)

const types = Object.entries(CLIENT_TYPE_LABELS)
const statuses = Object.entries(CLIENT_STATUS_LABELS)

// Formulaire rempli une seule fois, dès que la fiche est lue depuis le téléphone
watch(client, (c) => {
  if (c && !form.value) form.value = clientEditForm(c)
}, { immediate: true })

onMounted(() => void store.load())

async function save(): Promise<void> {
  if (!form.value || !client.value) return
  error.value = clientEditError(form.value)
  if (error.value) return
  saving.value = true
  try {
    await store.updateClient(client.value, buildClientUpdatePayload(form.value))
    const toast = await toastController.create({
      message: sync.online ? 'Client modifié.' : 'Modification enregistrée sur le téléphone, envoyée dès le retour du réseau.',
      duration: 2500,
      position: 'top',
    })
    await toast.present()
    ionRouter.back()
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonButtons slot="start">
          <IonBackButton :default-href="`/clients/${props.id}`" text="Annuler" />
        </IonButtons>
        <IonTitle>Modifier le client</IonTitle>
        <IonButtons slot="end">
          <IonButton strong :disabled="saving || !form" @click="save">Enregistrer</IonButton>
        </IonButtons>
      </IonToolbar>
    </IonHeader>

    <IonContent>
      <div v-if="!form" class="ion-padding ion-text-center">
        <IonText color="medium"><p>Ce client n'est pas disponible sur le téléphone.</p></IonText>
      </div>

      <form v-else @submit.prevent="save">
        <IonList inset>
          <IonItem>
            <IonInput v-model="form.name" label="Nom" label-placement="stacked" required autocapitalize="words" />
          </IonItem>
          <IonItem>
            <IonSelect v-model="form.type" label="Type" interface="action-sheet" cancel-text="Annuler">
              <IonSelectOption v-for="[value, label] in types" :key="value" :value="value">{{ label }}</IonSelectOption>
            </IonSelect>
          </IonItem>
          <IonItem>
            <IonSelect v-model="form.status" label="Statut" interface="action-sheet" cancel-text="Annuler">
              <IonSelectOption v-for="[value, label] in statuses" :key="value" :value="value">{{ label }}</IonSelectOption>
            </IonSelect>
          </IonItem>
          <IonItem>
            <IonToggle v-model="form.is_favorite">Favori</IonToggle>
          </IonItem>
          <IonItem>
            <IonInput v-model="form.address" label="Adresse" label-placement="stacked" />
          </IonItem>
        </IonList>

        <ChannelListEditor v-model="form.phones" kind="phone" title="Téléphones" />
        <ChannelListEditor v-model="form.emails" kind="email" title="E-mails" />

        <IonList inset>
          <IonItem>
            <IonTextarea v-model="form.description" label="Notes" label-placement="stacked" :auto-grow="true" />
          </IonItem>
        </IonList>

        <div class="ion-padding">
          <IonText v-if="error" color="danger"><p>{{ error }}</p></IonText>
          <IonButton expand="block" type="submit" :disabled="saving">Enregistrer</IonButton>
        </div>
      </form>
    </IonContent>
  </IonPage>
</template>
