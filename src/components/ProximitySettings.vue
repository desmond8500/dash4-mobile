<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { IonButton, IonItem, IonLabel, IonList, IonListHeader, IonNote, IonSelect, IonSelectOption, IonToggle, toastController } from '@ionic/vue'
import { PROXIMITY_RADII, formatDistance } from '@dash4/shared'
import { useAuthStore } from '@/stores/auth'
import { useProximityStore } from '@/stores/proximity'
import { isNative, openLocationSettings } from '@/services/geo'
import { placeRoute } from '@/utils/proximity'

/** Profil : réglage des rappels de proximité (chantiers avec des tâches, fournisseurs avec des achats). */
const store = useProximityStore()
const auth = useAuthStore()
const access = computed(() => ({ accountType: auth.user?.account_type.value ?? 'technician', canAny: auth.canAny }))
const nearest = computed(() => store.nearest.slice(0, 5))
const native = isNative()

onMounted(() => {
  void store.load().then(() => store.refresh()).catch(() => undefined)
})

async function toggle(enabled: boolean): Promise<void> {
  const ok = await store.setEnabled(enabled)
  if (enabled && !ok) {
    const toast = await toastController.create({ message: 'Notifications refusées : autorisez-les dans les réglages du téléphone.', duration: 4000, color: 'warning' })
    await toast.present()
  }
}

/** Projets sans position : le technicien ne peut pas les modifier ; un gestionnaire si. */
function missingRoute(type: 'project' | 'provider', id: number): string | null {
  if (type === 'provider') return `/fournisseurs/${id}`
  return access.value.accountType === 'manager' && auth.canAny(['projects.update', 'projects.update.own']) ? `/projets/${id}` : null
}
</script>

<template>
  <IonList inset>
    <IonListHeader><IonLabel>Rappels de proximité</IonLabel></IonListHeader>
    <IonItem>
      <IonToggle :checked="store.settings.enabled" @ion-change="toggle($event.detail.checked)">
        <span class="ion-text-wrap">Me prévenir près de mes chantiers et fournisseurs</span>
      </IonToggle>
    </IonItem>
    <IonItem v-if="store.settings.enabled">
      <IonSelect :value="store.settings.radius" label="Distance" interface="popover" @ion-change="store.setRadius(Number($event.detail.value))">
        <IonSelectOption v-for="r in PROXIMITY_RADII" :key="r" :value="r">{{ formatDistance(r) }}</IonSelectOption>
      </IonSelect>
    </IonItem>
    <IonItem v-if="store.settings.enabled && store.error === 'denied'" lines="none">
      <IonLabel color="warning" class="ion-text-wrap">
        <p>Localisation refusée : autorisez-la pour Dash4 (« Toujours » pour être prévenu application fermée).</p>
      </IonLabel>
      <IonButton v-if="native" slot="end" fill="clear" @click="openLocationSettings()">Réglages</IonButton>
    </IonItem>
    <IonItem lines="none">
      <IonNote class="ion-text-wrap">
        Une notification quand vous passez près d'un chantier où vous avez des tâches en cours, ou d'un fournisseur chez qui il y a du
        matériel à acheter. Une seule par passage.
        {{ native ? "Pendant le suivi, une notification permanente l'indique." : "Sur la version web, seulement quand l'application est ouverte." }}
      </IonNote>
    </IonItem>

    <template v-if="store.settings.enabled">
      <IonItem v-for="n in nearest" :key="n.place.key" :router-link="placeRoute(n.place, access)" detail>
        <IonLabel class="ion-text-wrap">
          <h3>{{ n.place.name }}</h3>
          <p>{{ n.place.type === 'project' ? 'Chantier' : 'Fournisseur' }} · {{ n.place.count }} {{ n.place.type === 'project' ? (n.place.count > 1 ? 'tâches' : 'tâche') : 'à acheter' }}</p>
        </IonLabel>
        <IonNote v-if="n.distance !== null" slot="end">{{ formatDistance(n.distance) }}</IonNote>
      </IonItem>
      <IonItem v-if="!store.located.length" lines="none">
        <IonNote class="ion-text-wrap">Aucun lieu suivi pour l'instant.</IonNote>
      </IonItem>
      <IonItem v-for="p in store.missing" :key="p.key" :router-link="missingRoute(p.type, p.id) ?? undefined" :detail="!!missingRoute(p.type, p.id)">
        <IonLabel class="ion-text-wrap">
          <h3>{{ p.name }}</h3>
          <p>Sans position : pas de rappel. {{ missingRoute(p.type, p.id) ? 'Toucher pour l\'enregistrer.' : '' }}</p>
        </IonLabel>
      </IonItem>
    </template>
  </IonList>
</template>
