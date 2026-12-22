<script setup lang="ts">
import { IonButton, IonIcon, IonInput, IonItem, IonLabel, IonList, IonListHeader } from '@ionic/vue'
import { addCircleOutline, trashOutline } from 'ionicons/icons'
import type { ChannelRow } from '@/utils/forms'

/** Liste modifiable de téléphones ou d'e-mails : valeur et libellé facultatif (« Bureau », « WhatsApp »…). */
const props = defineProps<{ kind: 'phone' | 'email'; title: string }>()
const rows = defineModel<ChannelRow[]>({ required: true })

const isPhone = () => props.kind === 'phone'

function add(): void {
  rows.value = [...rows.value, { label: '', value: '' }]
}

function remove(index: number): void {
  rows.value = rows.value.filter((_, i) => i !== index)
}
</script>

<template>
  <IonList inset>
    <IonListHeader>
      <IonLabel>{{ title }}</IonLabel>
      <IonButton @click="add">
        <IonIcon slot="start" :icon="addCircleOutline" aria-hidden="true" />
        Ajouter
      </IonButton>
    </IonListHeader>
    <div v-for="(row, index) in rows" :key="index" class="row">
      <IonItem lines="none" class="value">
        <IonInput
          v-model="row.value"
          :label="isPhone() ? 'Numéro' : 'Adresse e-mail'"
          label-placement="stacked"
          :type="isPhone() ? 'tel' : 'email'"
          :inputmode="isPhone() ? 'tel' : 'email'"
        />
      </IonItem>
      <IonItem class="label">
        <IonInput v-model="row.label" label="Libellé" label-placement="stacked" placeholder="Bureau, WhatsApp…" />
        <IonButton slot="end" fill="clear" color="danger" :aria-label="`Retirer ${row.value || 'cette ligne'}`" @click="remove(index)">
          <IonIcon slot="icon-only" :icon="trashOutline" aria-hidden="true" />
        </IonButton>
      </IonItem>
    </div>
    <IonItem v-if="!rows.length">
      <IonLabel color="medium">{{ isPhone() ? 'Aucun numéro.' : 'Aucune adresse.' }}</IonLabel>
    </IonItem>
  </IonList>
</template>

<style scoped>
.row + .row {
  border-top: 1px solid var(--ion-color-light-shade, #d7d8da);
}
</style>
