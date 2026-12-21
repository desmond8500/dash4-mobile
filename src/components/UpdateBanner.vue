<script setup lang="ts">
import { onMounted } from 'vue'
import { IonButton, IonIcon } from '@ionic/vue'
import { cloudDownloadOutline } from 'ionicons/icons'
import { useAppUpdateStore } from '@/stores/appUpdate'

/** Bandeau « Nouvelle version disponible » (application Android). */
const update = useAppUpdateStore()
onMounted(() => void update.start().catch(() => undefined))
</script>

<template>
  <div v-if="update.banner && update.latest" class="update-banner" role="status">
    <IonIcon :icon="cloudDownloadOutline" aria-hidden="true" />
    <span class="text">Nouvelle version {{ update.latest.version }} disponible</span>
    <IonButton size="small" fill="solid" color="light" :href="update.latest.url" target="_blank">Télécharger</IonButton>
    <IonButton size="small" fill="clear" color="light" @click="update.dismiss()">Plus tard</IonButton>
  </div>
</template>

<style scoped>
.update-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.25rem 0.5rem;
  padding: calc(var(--ion-safe-area-top, 0px) + 0.25rem) 1rem 0.25rem;
  background: var(--ion-color-primary);
  color: var(--ion-color-primary-contrast);
  font-size: 0.875rem;
  font-weight: 500;
}

.text {
  flex: 1 1 auto;
  text-align: center;
}
</style>
