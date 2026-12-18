<script setup lang="ts">
import { IonProgressBar, IonSpinner } from '@ionic/vue'
import { slowLoading, verySlowLoading } from '@/services/loading'

/**
 * Indicateur de chargement global : barre animée en haut de l'écran quand une réponse
 * de l'API tarde, et petit message en bas quand le réseau est vraiment lent.
 */
</script>

<template>
  <div class="slow-loading" aria-live="polite">
    <Transition name="fade">
      <IonProgressBar v-if="slowLoading" class="bar" type="indeterminate" color="primary" aria-label="Chargement des données" />
    </Transition>
    <Transition name="slide">
      <div v-if="verySlowLoading" class="pill" role="status">
        <IonSpinner name="crescent" aria-hidden="true" />
        <span>Chargement des données…</span>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.bar {
  position: fixed;
  top: env(safe-area-inset-top, 0px);
  left: 0;
  right: 0;
  height: 3px;
  z-index: 30000;
  pointer-events: none;
}
.pill {
  position: fixed;
  left: 50%;
  bottom: calc(env(safe-area-inset-bottom, 0px) + 72px);
  transform: translateX(-50%);
  z-index: 30000;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-radius: 999px;
  background: var(--ion-color-step-850, rgba(0, 0, 0, 0.8));
  color: var(--ion-color-step-50, #fff);
  font-size: 0.85rem;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
  pointer-events: none;
}
.pill ion-spinner {
  width: 16px;
  height: 16px;
  color: inherit;
}
.fade-enter-active,
.fade-leave-active,
.slide-enter-active,
.slide-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
.slide-enter-from,
.slide-leave-to {
  opacity: 0;
  transform: translate(-50%, 8px);
}
</style>
