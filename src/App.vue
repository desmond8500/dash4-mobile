<script setup lang="ts">
import { IonApp, IonRouterOutlet } from '@ionic/vue'
import SlowLoadingBar from '@/components/SlowLoadingBar.vue'
</script>

<template>
  <IonApp>
    <IonRouterOutlet />
    <SlowLoadingBar />
  </IonApp>
</template>
