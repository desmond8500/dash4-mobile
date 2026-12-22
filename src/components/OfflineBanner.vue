<script setup lang="ts">
import { IonIcon } from '@ionic/vue'
import { alertCircleOutline, cloudOfflineOutline } from 'ionicons/icons'
import { useSyncStore } from '@/stores/sync'

/** Hors ligne, ou envois à vérifier (même en ligne) : un toucher ouvre l'écran Synchronisation. */
const sync = useSyncStore()
</script>

<template>
  <RouterLink v-if="!sync.online || sync.problemCount" :to="{ name: 'sync' }" class="offline-banner" :class="{ problem: sync.problemCount }" role="status">
    <IonIcon :icon="sync.problemCount ? alertCircleOutline : cloudOfflineOutline" aria-hidden="true" />
    <span>
      <template v-if="!sync.online">Hors ligne</template>
      <template v-if="sync.problemCount">
        <template v-if="!sync.online"> · </template>{{ sync.problemCount }} envoi{{ sync.problemCount > 1 ? 's' : '' }} à vérifier
      </template>
      <template v-else-if="sync.unsentCount"> · {{ sync.unsentCount }} envoi{{ sync.unsentCount > 1 ? 's' : '' }} en attente</template>
    </span>
  </RouterLink>
</template>

<style scoped>
.offline-banner {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: calc(var(--ion-safe-area-top, 0px) + 0.375rem) 1rem 0.375rem;
  background: var(--ion-color-warning);
  color: var(--ion-color-warning-contrast);
  font-size: 0.875rem;
  font-weight: 500;
  text-decoration: none;
}
.offline-banner.problem {
  background: var(--ion-color-danger-shade);
  color: #fff;
}
</style>
