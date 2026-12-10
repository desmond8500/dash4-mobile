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
  IonNote,
  IonPage,
  IonSelect,
  IonSelectOption,
  IonText,
  IonTextarea,
  IonTitle,
  IonToolbar,
  toastController,
  useIonRouter,
} from '@ionic/vue'
import { CIVILITY_LABELS } from '@dash4/shared'
import ChannelListEditor from '@/components/ChannelListEditor.vue'
import { useClientsStore } from '@/stores/clients'
import { useSyncStore } from '@/stores/sync'
import { buildContactUpdatePayload, contactEditError, contactEditForm, type ContactEditForm } from '@/utils/forms'

/** `id` : client du contact ; `contactId` : contact modifié. */
const props = defineProps<{ id: string; contactId: string }>()
const store = useClientsStore()
const sync = useSyncStore()
const ionRouter = useIonRouter()

const client = computed(() => store.findClient(Number(props.id)))
const contact = computed(() => store.findContact(Number(props.contactId)))
const form = ref<ContactEditForm | null>(null)
const error = ref<string | null>(null)
const saving = ref(false)

const civilities = Object.entries(CIVILITY_LABELS)

watch(contact, (c) => {
  if (c && !form.value) form.value = contactEditForm(c)
}, { immediate: true })

onMounted(() => void store.load())

async function save(): Promise<void> {
  if (!form.value || !contact.value) return
  error.value = contactEditError(form.value)
  if (error.value) return
  saving.value = true
  try {
    await store.updateContact(contact.value, buildContactUpdatePayload(form.value))
    const toast = await toastController.create({
      message: sync.online ? 'Contact modifié.' : 'Modification enregistrée sur le téléphone, envoyée dès le retour du réseau.',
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
          <IonBackButton :default-href="`/clients/${props.id}?onglet=contacts`" text="Annuler" />
        </IonButtons>
        <IonTitle>Modifier le contact</IonTitle>
        <IonButtons slot="end">
          <IonButton strong :disabled="saving || !form" @click="save">Enregistrer</IonButton>
        </IonButtons>
      </IonToolbar>
    </IonHeader>

    <IonContent>
      <div v-if="!form" class="ion-padding ion-text-center">
        <IonText color="medium"><p>Ce contact n'est pas disponible sur le téléphone.</p></IonText>
      </div>

      <form v-else @submit.prevent="save">
        <div v-if="client" class="ion-padding-horizontal ion-padding-top">
          <IonNote>Client : {{ client.name }}</IonNote>
        </div>
        <IonList inset>
          <IonItem>
            <IonSelect v-model="form.civility" label="Civilité" interface="action-sheet" cancel-text="Annuler">
              <IonSelectOption :value="null">—</IonSelectOption>
              <IonSelectOption v-for="[value, label] in civilities" :key="value" :value="value">{{ label }}</IonSelectOption>
            </IonSelect>
          </IonItem>
          <IonItem>
            <IonInput v-model="form.firstname" label="Prénom" label-placement="stacked" required autocapitalize="words" />
          </IonItem>
          <IonItem>
            <IonInput v-model="form.lastname" label="Nom" label-placement="stacked" autocapitalize="words" />
          </IonItem>
          <IonItem>
            <IonInput v-model="form.job_title" label="Fonction" label-placement="stacked" />
          </IonItem>
          <IonItem>
            <IonInput v-model="form.company" label="Société" label-placement="stacked" />
          </IonItem>
          <IonItem>
            <IonInput v-model="form.phone" label="Téléphone principal" label-placement="stacked" type="tel" inputmode="tel" />
          </IonItem>
          <IonItem>
            <IonInput v-model="form.email" label="E-mail principal" label-placement="stacked" type="email" inputmode="email" />
          </IonItem>
        </IonList>

        <ChannelListEditor v-model="form.phones" kind="phone" title="Autres téléphones" />
        <ChannelListEditor v-model="form.emails" kind="email" title="Autres e-mails" />

        <IonList inset>
          <IonItem>
            <IonTextarea v-model="form.notes" label="Notes" label-placement="stacked" :auto-grow="true" />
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
